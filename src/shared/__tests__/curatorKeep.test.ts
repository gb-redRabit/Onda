import { describe, expect, it } from 'vitest';
import { filterKeptFiles, matchesCuratorKeepRule, parentFolderOf } from '../curatorKeep';
import type { CuratorKeepRule } from '../types/curator';
import type { MediaFile } from '../types/media';

function file(path: string, metadata: Record<string, string> = {}): MediaFile {
  return {
    id: path,
    name: path.split('/').pop() ?? path,
    path,
    extension: 'mp3',
    mimeType: 'audio/mpeg',
    size: 1,
    type: 'audio',
    addedAt: 0,
    playCount: 0,
    metadata
  } as MediaFile;
}

const rule = (kind: CuratorKeepRule['kind'], value: string): CuratorKeepRule => ({
  kind,
  value,
  addedAt: 1
});

describe('curator keep matching', () => {
  it('matches files, folders, albums and artists', () => {
    const track = file('D:/Music/Rock/song.mp3', { album: 'Famous', artist: 'Band' });
    expect(matchesCuratorKeepRule(rule('path', 'd:\\music\\rock\\song.mp3'), track)).toBe(true);
    expect(matchesCuratorKeepRule(rule('folder', 'D:/Music/Rock'), track)).toBe(true);
    expect(matchesCuratorKeepRule(rule('album', 'famous'), track)).toBe(true);
    expect(matchesCuratorKeepRule(rule('artist', 'BAND'), track)).toBe(true);
    expect(matchesCuratorKeepRule(rule('folder', 'D:/Music'), track)).toBe(true);
    expect(matchesCuratorKeepRule(rule('folder', 'D:/Music/Rock/'), track)).toBe(true);
    expect(matchesCuratorKeepRule(rule('path', 'D:/other.mp3'), track)).toBe(false);
    expect(matchesCuratorKeepRule(rule('folder', 'D:/Music/Rocks'), track)).toBe(false);
    expect(matchesCuratorKeepRule(rule('album', 'other'), track)).toBe(false);
    expect(matchesCuratorKeepRule(rule('artist', ''), track)).toBe(false);
  });

  it('filters protected files and copies when no rules exist', () => {
    const a = file('D:/a.mp3');
    const b = file('D:/b.mp3', { album: 'Keep' });
    expect(filterKeptFiles([a, b], [])).toEqual([a, b]);
    expect(filterKeptFiles([a, b], [rule('path', 'D:/a.mp3')])).toEqual([b]);
    expect(filterKeptFiles([a, b], [rule('album', 'keep')])).toEqual([a]);
  });

  it('extracts parent folders for both separators', () => {
    expect(parentFolderOf('C:/music/rock/a.mp3')).toBe('C:/music/rock');
    expect(parentFolderOf('C:\\music\\a.mp3')).toBe('C:\\music');
    expect(parentFolderOf('a.mp3')).toBe('');
  });
});
