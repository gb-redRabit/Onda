import { describe, expect, it } from 'vitest';
import {
  applyLibraryFilters,
  emptyLibraryFilters,
  hasActiveLibraryFilters
} from '../libraryFilters';
import type { MediaFile } from '@renderer/types/media';

function track(overrides: Record<string, unknown> = {}): MediaFile {
  return {
    id: 'a',
    name: 'a.mp3',
    path: 'D:/a.mp3',
    extension: 'mp3',
    mimeType: 'audio/mpeg',
    size: 1,
    type: 'audio',
    addedAt: 0,
    playCount: 0,
    duration: 200,
    hasCover: false,
    metadata: { title: 'Song', artist: 'Artist', album: 'Album', genre: 'Rock' },
    ...overrides
  } as MediaFile;
}

describe('library filters', () => {
  it('detects active filters', () => {
    expect(hasActiveLibraryFilters(emptyLibraryFilters())).toBe(false);
    expect(hasActiveLibraryFilters({ ...emptyLibraryFilters(), extension: 'mp3' })).toBe(true);
    expect(hasActiveLibraryFilters({ ...emptyLibraryFilters(), genre: 'rock' })).toBe(true);
    expect(hasActiveLibraryFilters({ ...emptyLibraryFilters(), minDuration: 10 })).toBe(true);
    expect(hasActiveLibraryFilters({ ...emptyLibraryFilters(), onlyMissingCover: true })).toBe(
      true
    );
    expect(hasActiveLibraryFilters({ ...emptyLibraryFilters(), onlyMissingTags: true })).toBe(true);
  });

  it('returns the same collection when no filter is active', () => {
    const list = [track()];
    expect(applyLibraryFilters(list, emptyLibraryFilters())).toBe(list);
  });

  it('filters by extension, genre, duration, cover and tags', () => {
    const files = [
      track(),
      track({ id: 'b', path: 'D:/b.flac', extension: 'flac', duration: 20, hasCover: true }),
      track({
        id: 'c',
        path: 'D:/c.mp3',
        metadata: { title: '', artist: '', album: '', genre: '' },
        duration: 100
      })
    ];
    expect(
      applyLibraryFilters(files, { ...emptyLibraryFilters(), extension: '.MP3' })
    ).toHaveLength(2);
    expect(applyLibraryFilters(files, { ...emptyLibraryFilters(), genre: 'ro' })).toHaveLength(2);
    expect(applyLibraryFilters(files, { ...emptyLibraryFilters(), minDuration: 150 })).toHaveLength(
      1
    );
    expect(
      applyLibraryFilters(files, { ...emptyLibraryFilters(), onlyMissingCover: true }).map(
        (item) => item.id
      )
    ).toEqual(['a', 'c']);
    expect(
      applyLibraryFilters(files, { ...emptyLibraryFilters(), onlyMissingTags: true }).map(
        (item) => item.id
      )
    ).toEqual(['c']);
  });

  it('handles missing metadata and duration', () => {
    const noMeta = track({ id: 'none', metadata: undefined, duration: undefined });
    const withMeta = track({ id: 'with', metadata: { genre: 'Rock' } });
    expect(
      applyLibraryFilters([noMeta, withMeta], { ...emptyLibraryFilters(), genre: 'rock' }).map(
        (item) => item.id
      )
    ).toEqual(['with']);
    expect(
      applyLibraryFilters([noMeta, withMeta], { ...emptyLibraryFilters(), minDuration: 1 }).map(
        (item) => item.id
      )
    ).toEqual(['with']);
  });
});
