import type { FileItem } from '@renderer/types/explorer';

export interface ExplorerFilters {
  extension: string;
  minSizeMb: number;
  onlyFolders: boolean;
}

export function emptyExplorerFilters(): ExplorerFilters {
  return { extension: '', minSizeMb: 0, onlyFolders: false };
}

export function hasActiveExplorerFilters(filters: ExplorerFilters): boolean {
  return filters.extension.trim().length > 0 || filters.minSizeMb > 0 || filters.onlyFolders;
}

export function applyExplorerFilters<T extends FileItem>(
  files: readonly T[],
  filters: ExplorerFilters
): T[] {
  if (!hasActiveExplorerFilters(filters)) return files as T[];
  const ext = filters.extension.trim().toLowerCase().replace(/^\./, '');
  const minBytes = filters.minSizeMb > 0 ? filters.minSizeMb * 1024 * 1024 : 0;
  return files.filter((file) => {
    if (filters.onlyFolders) return file.isDirectory;
    if (ext) {
      if (file.isDirectory) return false;
      if ((file.extension ?? '').toLowerCase().replace(/^\./, '') !== ext) return false;
    }
    if (minBytes > 0) {
      if (file.isDirectory) return false;
      if (file.size < minBytes) return false;
    }
    return true;
  });
}
