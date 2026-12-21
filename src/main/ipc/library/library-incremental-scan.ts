import { dirname } from 'path';
import type { MediaFile } from '../../../shared/types/media';
import { isWithinRoot } from '../../path-policy';
import { scanFilePaths } from './library-scan';
import {
  classifyFolderType,
  filterCoverSiblingVideos,
  markSiblingVideoCovers
} from './library-scan-filters';
import type { LibraryScannedData } from './library-store';
import type { LibraryWatcherChanges } from './library-watcher';

// Skan przyrostowy dla zdarzeń watchera. Zamiast przechodzić całe drzewo
// biblioteki po każdej zmianie pliku, skanujemy tylko ścieżki z eventów i
// aktualizujemy wpisy w miejscu. Jeśli zmiana mogłaby zmienić typ folderu
// (np. audio → mixed), zwracamy `null` — handler robi wtedy pełny skan, żeby
// zachować dokładnie te same reguły filtrowania co dotychczas.

export type LibraryFolderType = 'audio' | 'video' | 'image' | 'mixed';

/** Powyżej tylu zmian w jednej serii pełny skan jest prostszy i przewidywalny. */
export const MAX_INCREMENTAL_CHANGES = 1000;

export interface IncrementalScanPlan {
  added: MediaFile[];
  updated: MediaFile[];
  removed: string[];
  folderTypes: Record<string, LibraryFolderType>;
}

function rootForPath(path: string, roots: readonly string[]): string | null {
  let best: string | null = null;
  for (const root of roots) {
    if (!root || !isWithinRoot(path, root)) continue;
    if (!best || root.length > best.length) best = root;
  }
  return best;
}

function countTypes(files: readonly MediaFile[]): {
  audioCount: number;
  videoCount: number;
  imageCount: number;
} {
  let audioCount = 0;
  let videoCount = 0;
  let imageCount = 0;
  for (const file of files) {
    if (file.type === 'audio') audioCount += 1;
    else if (file.type === 'video') videoCount += 1;
    else if (file.type === 'image') imageCount += 1;
  }
  return { audioCount, videoCount, imageCount };
}

/**
 * Planuje przyrostową aktualizację biblioteki na podstawie zmian z watchera.
 * Zwraca `null`, gdy potrzebny jest pełny skan (nieznany root, zmiana typu
 * folderu, brak plików w dotychczasowym folderze audio).
 */
export async function planIncrementalScan(
  changes: LibraryWatcherChanges,
  roots: readonly string[],
  data: LibraryScannedData,
  fastScan: boolean
): Promise<IncrementalScanPlan | null> {
  if (changes.size === 0) {
    return { added: [], updated: [], removed: [], folderTypes: {} };
  }
  const cleanRoots = roots.filter((root): root is string => typeof root === 'string' && !!root);
  if (cleanRoots.length === 0) return null;

  const byPath = new Map(data.files.map((file) => [file.path, file]));
  const upsertPaths: string[] = [];
  const removeFinal = new Set<string>();
  const affectedRoots = new Set<string>();
  const changedPaths = new Set<string>();

  for (const [path, kind] of changes) {
    if (typeof path !== 'string' || !path) continue;
    const root = rootForPath(path, cleanRoots);
    if (!root) continue;
    if (kind === 'remove') {
      if (!byPath.has(path)) continue;
      removeFinal.add(path);
    } else {
      upsertPaths.push(path);
    }
    changedPaths.add(path);
    affectedRoots.add(root);
  }
  if (affectedRoots.size === 0 && upsertPaths.length === 0 && removeFinal.size === 0) {
    return { added: [], updated: [], removed: [], folderTypes: {} };
  }

  const scanned = upsertPaths.length > 0 ? await scanFilePaths(upsertPaths, byPath, fastScan) : [];
  const scannedByPath = new Map(scanned.map((file) => [file.path, file]));
  for (const path of upsertPaths) {
    if (!scannedByPath.has(path) && byPath.has(path)) removeFinal.add(path);
  }

  const scannedDirs = new Map<string, MediaFile[]>();
  for (const file of scanned) {
    const dir = dirname(file.path);
    const list = scannedDirs.get(dir);
    if (list) list.push(file);
    else scannedDirs.set(dir, [file]);
  }
  const existingByDir = new Map<string, MediaFile[]>();
  if (scannedDirs.size > 0) {
    for (const file of data.files) {
      if (changedPaths.has(file.path)) continue;
      const dir = dirname(file.path);
      if (!scannedDirs.has(dir)) continue;
      const list = existingByDir.get(dir);
      if (list) list.push(file);
      else existingByDir.set(dir, [file]);
    }
  }

  const updateMap = new Map<string, MediaFile>();
  for (const [dir, fresh] of scannedDirs) {
    const existing = existingByDir.get(dir) ?? [];
    const previousCover = new Map(
      existing
        .filter((file) => file.type === 'audio')
        .map((file) => [file.path, file.hasCover === true])
    );
    const local = [...existing, ...fresh];
    markSiblingVideoCovers(local);
    const keptPaths = new Set(filterCoverSiblingVideos(local).map((file) => file.path));

    for (const file of existing) {
      if (!keptPaths.has(file.path)) {
        if (byPath.has(file.path)) removeFinal.add(file.path);
        continue;
      }
      if (file.type === 'audio') {
        const before = previousCover.get(file.path) === true;
        if ((file.hasCover === true) !== before) updateMap.set(file.path, file);
      }
    }
    for (const file of fresh) {
      if (!keptPaths.has(file.path)) {
        if (byPath.has(file.path)) removeFinal.add(file.path);
        continue;
      }
      const previous = byPath.get(file.path);
      if (previous === file) continue;
      updateMap.set(file.path, file);
    }
  }
  for (const path of removeFinal) updateMap.delete(path);

  const finalByRoot = new Map<string, Map<string, MediaFile>>();
  for (const root of affectedRoots) finalByRoot.set(root, new Map());
  for (const file of data.files) {
    const root = rootForPath(file.path, cleanRoots);
    if (!root || !affectedRoots.has(root) || removeFinal.has(file.path)) continue;
    finalByRoot.get(root)!.set(file.path, updateMap.get(file.path) ?? file);
  }
  for (const [path, file] of updateMap) {
    if (byPath.has(path)) continue;
    const root = rootForPath(path, cleanRoots);
    if (!root || !affectedRoots.has(root) || removeFinal.has(path)) continue;
    finalByRoot.get(root)!.set(path, file);
  }

  const folderTypes: Record<string, LibraryFolderType> = {};
  for (const root of affectedRoots) {
    const proposed = [...finalByRoot.get(root)!.values()];
    const nextType = classifyFolderType(countTypes(proposed));
    const previousType = data.folderTypes[root];
    if (!previousType || nextType !== previousType) return null;
    if (nextType === 'audio') {
      // Folder audio trzyma w bibliotece tylko audio — reszta (okładki, wideo)
      // jest pomijana także przez pełny skan.
      for (const file of proposed) {
        if (file.type === 'audio') continue;
        finalByRoot.get(root)!.delete(file.path);
        updateMap.delete(file.path);
        if (byPath.has(file.path)) removeFinal.add(file.path);
      }
    }
    folderTypes[root] = nextType;
  }

  const removed = [...removeFinal].filter((path) => byPath.has(path));
  const added: MediaFile[] = [];
  const updated: MediaFile[] = [];
  for (const file of updateMap.values()) {
    if (removeFinal.has(file.path)) continue;
    if (byPath.has(file.path)) updated.push(file);
    else added.push(file);
  }
  return { added, updated, removed, folderTypes };
}
