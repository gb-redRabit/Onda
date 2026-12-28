import { describe, expect, it } from 'vitest';
import {
  applyExplorerFilters,
  emptyExplorerFilters,
  hasActiveExplorerFilters
} from '../explorerFilters';
import type { FileItem } from '@renderer/types/explorer';

function file(name: string, overrides: Partial<FileItem> = {}): FileItem {
  return {
    name,
    path: `C:/dir/${name}`,
    isDirectory: false,
    size: 1024 * 1024,
    modifiedAt: 0,
    createdAt: 0,
    extension: `.${name.split('.').pop()}`,
    ...overrides
  };
}

describe('explorer filters', () => {
  it('detects active filters and preserves identity when inactive', () => {
    expect(hasActiveExplorerFilters(emptyExplorerFilters())).toBe(false);
    expect(hasActiveExplorerFilters({ ...emptyExplorerFilters(), extension: 'mp3' })).toBe(true);
    expect(hasActiveExplorerFilters({ ...emptyExplorerFilters(), minSizeMb: 1 })).toBe(true);
    expect(hasActiveExplorerFilters({ ...emptyExplorerFilters(), onlyFolders: true })).toBe(true);
    const files = [file('a.mp3')];
    expect(applyExplorerFilters(files, emptyExplorerFilters())).toBe(files);
  });

  it('filters by extension, size and folders', () => {
    const files = [
      file('a.mp3', { size: 1024 * 1024 }),
      file('b.flac', { size: 8 * 1024 * 1024 }),
      file('notes.txt', { extension: undefined, size: 10 }),
      file('folder', { isDirectory: true, extension: undefined, size: 0 })
    ];
    expect(
      applyExplorerFilters(files, { ...emptyExplorerFilters(), extension: '.MP3' }).map(
        (item) => item.name
      )
    ).toEqual(['a.mp3']);
    expect(
      applyExplorerFilters(files, { ...emptyExplorerFilters(), minSizeMb: 2 }).map(
        (item) => item.name
      )
    ).toEqual(['b.flac']);
    expect(
      applyExplorerFilters(files, { ...emptyExplorerFilters(), onlyFolders: true }).map(
        (item) => item.name
      )
    ).toEqual(['folder']);
    expect(
      applyExplorerFilters(files, {
        ...emptyExplorerFilters(),
        extension: 'txt',
        minSizeMb: 1
      })
    ).toEqual([]);
  });
});
