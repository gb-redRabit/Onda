import { app, shell } from 'electron';
import { lstat, readFile, readdir, stat, unlink } from 'fs/promises';
import { basename, dirname, extname, join } from 'path';
import { handleIpc } from '../typed-handle';
import { logger } from '../../../shared/logger';
import { IMAGE_EXTS, VIDEO_EXTS } from '../../../shared/constants';
import { isSafeAbsolutePath } from '../../utils/validate';
import { isReadableMediaPath } from '../../media/read-access';
import { isWithinRoot } from '../../path-policy';
import { isProtectedAppDataPath } from '../../utils/app-data';
import { isDangerousPathDeep, type PathGuardOptions } from '../../utils/path-guard';
import { createScanBudget, scanDir } from '../library/library-scan';
import { sha256Buffer } from '../../utils/hash';
import { mapLimit } from '../../utils/map-limit';
import { loadSharp } from '../../utils/lazy-sharp';
import { quarantineFile } from '../../fs/quarantine';
import type {
  CuratorCategory,
  CuratorDeleteRequest,
  CuratorDeleteResult,
  CuratorImageAnalysis
} from '../../../shared/types/curator';

const IMAGE_EXT_SET = new Set(IMAGE_EXTS);
const VIDEO_EXT_SET = new Set(VIDEO_EXTS);
const MAX_ANALYZE_PATHS = 5000;
const MAX_SUBFOLDERS = 500;
const MAX_HASH_BYTES = 64 * 1024 * 1024;
const MAX_ANALYSIS_CACHE = 10000;

interface AnalysisCacheEntry {
  mtimeMs: number;
  size: number;
  result: CuratorImageAnalysis;
}

// Wyniki analizy per ścieżka+mtime+rozmiar: kolejna sesja Kuratora na tych
// samych plikach nie dekoduje obrazów ponownie. Cache jest ograniczony, żeby
// długo działająca aplikacja nie trzymała wpisów dla milionów zdjęć.
const analysisCache = new Map<string, AnalysisCacheEntry>();
let activeAnalyzeController: AbortController | null = null;

function cacheAnalysis(filePath: string, entry: AnalysisCacheEntry): void {
  analysisCache.delete(filePath);
  analysisCache.set(filePath, entry);
  if (analysisCache.size > MAX_ANALYSIS_CACHE) {
    const oldest = analysisCache.keys().next().value;
    if (oldest !== undefined) analysisCache.delete(oldest);
  }
}

function isAllowedCategory(value: unknown): value is CuratorCategory {
  return value === 'music' || value === 'image';
}

function isWithinSelectedRoots(filePath: string, roots: readonly string[]): boolean {
  return roots.some((root) => isWithinRoot(filePath, root));
}

function curatorGuardOptions(): PathGuardOptions {
  return {
    extraRoots: [app.getPath('home'), app.getPath('appData'), app.getPath('userData')],
    appDataRoot: app.getPath('userData')
  };
}

async function isBlockedDestructive(filePath: string): Promise<boolean> {
  if (isProtectedAppDataPath(filePath)) return true;
  return isDangerousPathDeep(filePath, curatorGuardOptions());
}

async function findCompanionVideo(audioPath: string): Promise<string | null> {
  const dir = dirname(audioPath);
  const stem = basename(audioPath, extname(audioPath)).toLowerCase();
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = extname(entry.name).toLowerCase();
    if (!VIDEO_EXT_SET.has(ext)) continue;
    const candidateStem = basename(entry.name, extname(entry.name)).toLowerCase();
    if (candidateStem === stem || candidateStem === `${stem}_rev`) {
      return join(dir, entry.name);
    }
  }
  return null;
}

async function deleteOne(
  filePath: string,
  permanent: boolean,
  quarantineRoot?: string,
  quarantineIds?: string[]
): Promise<void> {
  const info = await lstat(filePath);
  if (info.isDirectory()) throw new Error('not a file');
  if (permanent) {
    await unlink(filePath);
  } else if (quarantineRoot) {
    const item = await quarantineFile(quarantineRoot, filePath);
    quarantineIds?.push(item.id);
  } else {
    await shell.trashItem(filePath);
  }
}

function dhash(data: Buffer, width: number, height: number): string {
  let bits = '';
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width - 1; x++) {
      bits += data[y * width + x] < data[y * width + x + 1] ? '1' : '0';
    }
  }
  return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
}

function laplacianVariance(data: Buffer, width: number, height: number): number {
  if (width < 3 || height < 3) return 0;
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const center = data[y * width + x];
      const value =
        -4 * center +
        data[(y - 1) * width + x] +
        data[(y + 1) * width + x] +
        data[y * width + x - 1] +
        data[y * width + x + 1];
      sum += value;
      sumSq += value * value;
      count++;
    }
  }
  const mean = sum / count;
  return sumSq / count - mean * mean;
}

async function analyzeImage(
  filePath: string,
  signal?: AbortSignal
): Promise<CuratorImageAnalysis | null> {
  if (!isSafeAbsolutePath(filePath) || !isReadableMediaPath(filePath)) return null;
  if (!IMAGE_EXT_SET.has(extname(filePath).toLowerCase())) return null;
  try {
    const fileStat = await stat(filePath).catch(() => null);
    if (!fileStat || !fileStat.isFile()) return null;
    const cached = analysisCache.get(filePath);
    if (cached && cached.mtimeMs === fileStat.mtimeMs && cached.size === fileStat.size) {
      return cached.result;
    }
    const sharp = await loadSharp();
    // Jeden odczyt pliku: hash liczony z tego samego bufora, a oba warianty
    // (dHash i blur) powstają z jednego pipeline'u sharp na pamięci.
    const buffer = await readFile(filePath);
    let hash = '';
    if (buffer.length <= MAX_HASH_BYTES) {
      try {
        hash = sha256Buffer(buffer);
      } catch {
        hash = '';
      }
    }
    const meta = await sharp(buffer).metadata();
    const base = sharp(buffer).rotate();
    const [hashData, blurData] = await Promise.all([
      base
        .clone()
        .resize(9, 8, { fit: 'fill' })
        .grayscale()
        .raw()
        .toBuffer({ resolveWithObject: true }),
      base
        .clone()
        .resize(256, 256, { fit: 'inside' })
        .grayscale()
        .raw()
        .toBuffer({ resolveWithObject: true })
    ]);
    if (signal?.aborted) return null;
    const result: CuratorImageAnalysis = {
      path: filePath,
      sha256: hash,
      dhash: dhash(hashData.data, hashData.info.width, hashData.info.height),
      blur: laplacianVariance(blurData.data, blurData.info.width, blurData.info.height),
      width: meta.width ?? 0,
      height: meta.height ?? 0
    };
    cacheAnalysis(filePath, { mtimeMs: fileStat.mtimeMs, size: fileStat.size, result });
    return result;
  } catch (e) {
    if (!signal?.aborted) {
      logger.warn('curator', `image analysis failed for ${filePath}`, e);
    }
    return null;
  }
}

export function registerCuratorHandlers(): void {
  handleIpc('curator:scanFolder', async (_event, folder: string, category: CuratorCategory) => {
    if (!isAllowedCategory(category) || !isSafeAbsolutePath(folder)) return [];
    if (!isReadableMediaPath(folder)) return [];
    const result = await scanDir(folder, 8, 0, undefined, undefined, createScanBudget(50000), true);
    return result.files.filter((file) =>
      category === 'music' ? file.type === 'audio' : file.type === 'image'
    );
  });

  handleIpc('curator:listFolders', async (_event, folder: string): Promise<string[]> => {
    if (!isSafeAbsolutePath(folder) || !isReadableMediaPath(folder)) return [];
    try {
      const entries = await readdir(folder, { withFileTypes: true });
      return entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(folder, entry.name))
        .filter((path) => isReadableMediaPath(path))
        .sort((a, b) => a.localeCompare(b))
        .slice(0, MAX_SUBFOLDERS);
    } catch {
      return [];
    }
  });

  handleIpc(
    'curator:delete',
    async (_event, request: CuratorDeleteRequest): Promise<CuratorDeleteResult> => {
      const deleted: string[] = [];
      const failed: Array<{ path: string; error: string }> = [];
      if (!request || !isAllowedCategory(request.category)) return { deleted, failed };
      const paths = Array.isArray(request.paths) ? request.paths : [];
      const roots = Array.isArray(request.roots) ? request.roots : [];
      const permanent = request.permanent === true;
      if (paths.length === 0 || roots.length === 0) return { deleted, failed };

      const targets = new Set<string>();
      for (const path of paths) {
        if (!isSafeAbsolutePath(path) || !isReadableMediaPath(path)) {
          failed.push({ path: String(path), error: 'not-readable' });
          continue;
        }
        if (!isWithinSelectedRoots(path, roots)) {
          failed.push({ path, error: 'outside-selected-roots' });
          continue;
        }
        if (await isBlockedDestructive(path)) {
          failed.push({ path, error: 'protected' });
          continue;
        }
        targets.add(path);
        if (request.category === 'music') {
          const companion = await findCompanionVideo(path);
          if (
            companion &&
            isWithinSelectedRoots(companion, roots) &&
            !(await isBlockedDestructive(companion))
          ) {
            targets.add(companion);
          }
        }
      }

      const quarantineRoot =
        !permanent && request.quarantine === true
          ? join(app.getPath('userData'), 'quarantine')
          : undefined;
      const quarantineIds: string[] = [];
      for (const path of targets) {
        try {
          await deleteOne(path, permanent, quarantineRoot, quarantineIds);
          deleted.push(path);
        } catch (e) {
          failed.push({ path, error: e instanceof Error ? e.message : String(e) });
        }
      }
      return quarantineIds.length > 0 ? { deleted, failed, quarantineIds } : { deleted, failed };
    }
  );

  handleIpc('curator:cancelAnalyze', (): boolean => {
    activeAnalyzeController?.abort();
    return true;
  });

  handleIpc(
    'curator:analyze',
    async (event, paths: string[]): Promise<CuratorImageAnalysis[] | null> => {
      if (!Array.isArray(paths) || paths.length === 0) return [];
      const unique = [...new Set(paths)].slice(0, MAX_ANALYZE_PATHS);
      const controller = new AbortController();
      activeAnalyzeController?.abort();
      activeAnalyzeController = controller;
      const total = unique.length;
      let done = 0;
      const PROGRESS_STEP = 25;
      const report = (): void => {
        done += 1;
        if (done !== total && done % PROGRESS_STEP !== 0) return;
        const sender = event?.sender;
        if (sender?.isDestroyed?.() !== true && typeof sender?.send === 'function') {
          sender.send('curator:analyzeProgress', { done, total });
        }
      };
      try {
        const results = await mapLimit(unique, 4, async (path) => {
          if (controller.signal.aborted) return null;
          const result = await analyzeImage(path, controller.signal);
          report();
          return result;
        });
        if (controller.signal.aborted) return null;
        return results.filter((result): result is CuratorImageAnalysis => result !== null);
      } finally {
        if (activeAnalyzeController === controller) activeAnalyzeController = null;
      }
    }
  );
}
