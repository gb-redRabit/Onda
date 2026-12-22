import { readFile, writeFile, mkdir, stat } from 'fs/promises';
import { join } from 'path';
import os from 'os';
import { hashPath } from './cover-cache-helpers';
import { logger } from '../../../shared/logger';
import { readCoverMap, scheduleCoverMapWrite, writeCoverMap } from './cover-map';

export function getTempDir(): string {
  return join(os.tmpdir(), 'onda-covers');
}

export const PERSISTENT_COVER_DIR = join(getTempDir(), 'persistent');

export async function getPersistentEntry(
  mapKey: string,
  sourcePath: string
): Promise<{ type: 'video' | 'image' | null; data: string | null } | null> {
  try {
    const cacheMap = await readCoverMap();
    const entry = cacheMap[mapKey];
    if (!entry) return null;

    const s = await stat(sourcePath).catch(() => null);
    if (!s || s.mtimeMs > entry.mtime) {
      delete cacheMap[mapKey];
      await writeCoverMap(cacheMap);
      return null;
    }

    const cachePath = join(PERSISTENT_COVER_DIR, entry.cacheFile);
    const buf = await readFile(cachePath).catch(() => null);
    if (!buf) return null;

    const isJpeg = entry.cacheFile.endsWith('.jpg');
    const dataUrl = isJpeg
      ? `data:image/jpeg;base64,${buf.toString('base64')}`
      : `data:image/png;base64,${buf.toString('base64')}`;
    return { type: 'image', data: dataUrl };
  } catch (e) {
    logger.warn('cover', `getPersistentCover failed for ${mapKey}`, e);
    return null;
  }
}

export async function getPersistentCover(
  filePath: string
): Promise<{ type: 'video' | 'image' | null; data: string | null } | null> {
  return getPersistentEntry(filePath, filePath);
}

export async function savePersistentEntry(
  mapKey: string,
  binary: Buffer,
  ext: string,
  sourcePath: string
): Promise<void> {
  try {
    await mkdir(PERSISTENT_COVER_DIR, { recursive: true });
    const hash = hashPath(mapKey);
    const cacheFile = `${hash}.${ext}`;
    const cachePath = join(PERSISTENT_COVER_DIR, cacheFile);
    await writeFile(cachePath, binary);

    const cacheMap = await readCoverMap();
    const s = await stat(sourcePath).catch(() => null);
    cacheMap[mapKey] = { cacheFile, mtime: s?.mtimeMs ?? Date.now() };
    // Debounce: mapa rośnie z biblioteką, więc pełna serializacja po każdej
    // okładce była O(n²) przy pierwszym przeglądaniu dużej kolekcji.
    scheduleCoverMapWrite(cacheMap);
  } catch (e) {
    logger.warn('cover', `savePersistentCover failed for ${mapKey}`, e);
  }
}

export async function savePersistentCover(
  filePath: string,
  binary: Buffer,
  ext: string
): Promise<void> {
  return savePersistentEntry(filePath, binary, ext, filePath);
}

// Wersja trwałego cache. v3: okładki audio są kadrowane do kwadratu
// (`fit: cover`), bo stare wpisy 500×281 z 16:9 rozciągały się na kwadratowych
// kafelkach. v2 czyściło wpisy sprzed zwracania ścieżki towarzyszącego wideo.
// Cache jest wyłącznie optymalizacją — po wyczyszczeniu odbuduje się sam.
const COVER_CACHE_VERSION_KEY = '__v3_square_cover__';

/**
 * Jednorazowa migracja trwałego cache okładek. Musi być wywołana jawnie przy
 * starcie aplikacji (po gotowości store) — nigdy jako efekt uboczny importu,
 * który kiedyś usuwał pliki tylko dlatego, że moduł został zaimportowany.
 */
export async function initCoverCache(): Promise<void> {
  try {
    const cacheMap = await readCoverMap();
    if (cacheMap[COVER_CACHE_VERSION_KEY]) return; // already cleaned
    const { readdir, rm } = await import('fs/promises');
    const entries = await readdir(PERSISTENT_COVER_DIR).catch(() => [] as string[]);
    for (const entry of entries) {
      if (entry === '.' || entry === '..') continue;
      await rm(join(PERSISTENT_COVER_DIR, entry), { force: true }).catch(() => {
        /* best-effort */
      });
    }
    await writeCoverMap({
      [COVER_CACHE_VERSION_KEY]: { cacheFile: '', mtime: Date.now() }
    });
    logger.info('cover', 'persistent cover cache cleared for square cover migration');
  } catch (e) {
    logger.warn('cover', 'stale cache cleanup failed', e);
  }
}
