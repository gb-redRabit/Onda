import type { MediaFile } from '@renderer/types/media';

export interface LibraryTrackFilters {
  extension: string;
  genre: string;
  minDuration: number;
  onlyMissingCover: boolean;
  onlyMissingTags: boolean;
}

export function emptyLibraryFilters(): LibraryTrackFilters {
  return {
    extension: '',
    genre: '',
    minDuration: 0,
    onlyMissingCover: false,
    onlyMissingTags: false
  };
}

export function hasActiveLibraryFilters(filters: LibraryTrackFilters): boolean {
  return (
    filters.extension.trim().length > 0 ||
    filters.genre.trim().length > 0 ||
    filters.minDuration > 0 ||
    filters.onlyMissingCover ||
    filters.onlyMissingTags
  );
}

export function applyLibraryFilters<T extends MediaFile>(
  tracks: readonly T[],
  filters: LibraryTrackFilters
): T[] {
  if (!hasActiveLibraryFilters(filters)) return tracks as T[];
  const ext = filters.extension.trim().toLowerCase().replace(/^\./, '');
  const genre = filters.genre.trim().toLowerCase();
  return tracks.filter((track) => {
    if (ext && (track.extension ?? '').toLowerCase() !== ext) return false;
    if (genre && !(track.metadata?.genre ?? '').toLowerCase().includes(genre)) return false;
    if (filters.minDuration > 0 && (track.duration ?? 0) < filters.minDuration) return false;
    if (filters.onlyMissingCover && track.hasCover === true) return false;
    if (filters.onlyMissingTags) {
      const m = track.metadata;
      const hasTags = Boolean(m?.title || m?.artist || m?.album || m?.genre);
      if (hasTags) return false;
    }
    return true;
  });
}
