import type { MediaFile } from '../../../shared/types/media';
import { logger } from '../../../shared/logger';

export interface LibraryScannedData {
  files: MediaFile[];
  folderTypes: Record<string, 'audio' | 'video' | 'image' | 'mixed'>;
}

/** Zmiana punktowa zamiast pełnego snapshotu — renderer nie nadpisuje całej listy. */
export interface LibraryScannedPatch {
  upsertFiles?: MediaFile[];
  removePaths?: string[];
  folderTypes?: LibraryScannedData['folderTypes'];
}

export type StatsMap = Record<string, { playCount: number; lastPlayed: number }>;

export const EMPTY: LibraryScannedData = { files: [], folderTypes: {} };

/** Sidecar wygrywa: jest nowszy niż to, co uchwycił ostatni pełny zapis. */
export function applyStatsToLibrary(data: LibraryScannedData, stats: StatsMap): LibraryScannedData {
  for (const file of data.files) {
    const s = stats[file.path];
    if (!s) continue;
    if (typeof s.playCount === 'number') file.playCount = s.playCount;
    if (typeof s.lastPlayed === 'number') file.lastPlayed = s.lastPlayed;
  }
  return data;
}

export function isUsablePatch(value: unknown): value is LibraryScannedPatch {
  if (!value || typeof value !== 'object') return false;
  const patch = value as LibraryScannedPatch;
  if (
    patch.removePaths !== undefined &&
    (!Array.isArray(patch.removePaths) ||
      !patch.removePaths.every((path) => typeof path === 'string'))
  ) {
    return false;
  }
  if (
    patch.upsertFiles !== undefined &&
    (!Array.isArray(patch.upsertFiles) ||
      !patch.upsertFiles.every(
        (file) => !!file && typeof file === 'object' && typeof file.path === 'string'
      ))
  ) {
    return false;
  }
  if (
    patch.folderTypes !== undefined &&
    (!patch.folderTypes ||
      typeof patch.folderTypes !== 'object' ||
      Array.isArray(patch.folderTypes))
  ) {
    return false;
  }
  return true;
}

export function mergePatch(
  current: LibraryScannedData,
  patch: LibraryScannedPatch
): LibraryScannedData {
  const remove = new Set(patch.removePaths ?? []);
  const upserts = patch.upsertFiles ?? [];
  const updates = new Map(upserts.map((file) => [file.path, file]));
  const files: MediaFile[] = [];
  const seen = new Set<string>();
  for (const file of current.files) {
    if (remove.has(file.path)) continue;
    files.push(updates.get(file.path) ?? file);
    seen.add(file.path);
  }
  for (const file of upserts) {
    if (remove.has(file.path) || seen.has(file.path)) continue;
    files.push(file);
    seen.add(file.path);
  }
  return {
    files,
    folderTypes: patch.folderTypes
      ? { ...current.folderTypes, ...patch.folderTypes }
      : current.folderTypes
  };
}

export function replayJournal(
  base: LibraryScannedData,
  raw: string,
  expectedSeq: number
): { data: LibraryScannedData; entries: number } {
  let data = base;
  let entries = 0;
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line) as { v?: unknown; seq?: unknown; patch?: unknown };
      if (!entry || entry.v !== 1 || entry.seq !== expectedSeq || !isUsablePatch(entry.patch)) {
        continue;
      }
      data = mergePatch(data, entry.patch);
      entries++;
    } catch (e) {
      logger.warn('library', 'ignoring corrupt library-patches.ndjson line', e);
    }
  }
  return { data, entries };
}

/** Odbudowuje sidecar statystyk z nowego zbioru plików, zachowując historię. */
export function rebuildStatsMap(previousStats: StatsMap, files: readonly MediaFile[]): StatsMap {
  const next: StatsMap = {};
  for (const file of files) {
    const previous = previousStats[file.path];
    const playCount =
      typeof file.playCount === 'number' && file.playCount > 0
        ? file.playCount
        : previous?.playCount;
    if (typeof playCount !== 'number' || playCount <= 0) continue;
    next[file.path] = {
      playCount,
      lastPlayed:
        typeof file.lastPlayed === 'number' ? file.lastPlayed : (previous?.lastPlayed ?? 0)
    };
  }
  return next;
}

/**
 * Aktualizuje sidecar statystyk dla pojedynczego patcha. Zwraca, czy cokolwiek
 * się zmieniło (wtedy wołający planuje zapis sidecara).
 */
export function updateStatsForPatch(
  stats: StatsMap,
  remove: ReadonlySet<string>,
  upserts: readonly MediaFile[]
): boolean {
  let changed = false;
  for (const path of remove) {
    if (!Object.prototype.hasOwnProperty.call(stats, path)) continue;
    delete stats[path];
    changed = true;
  }
  for (const file of upserts) {
    if (remove.has(file.path)) continue;
    const previous = stats[file.path];
    const playCount =
      typeof file.playCount === 'number' && file.playCount > 0
        ? file.playCount
        : previous?.playCount;
    if (typeof playCount !== 'number' || playCount <= 0) {
      if (previous) {
        delete stats[file.path];
        changed = true;
      }
      continue;
    }
    const lastPlayed =
      typeof file.lastPlayed === 'number' ? file.lastPlayed : (previous?.lastPlayed ?? 0);
    if (!previous || previous.playCount !== playCount || previous.lastPlayed !== lastPlayed) {
      stats[file.path] = { playCount, lastPlayed };
      changed = true;
    }
  }
  return changed;
}
