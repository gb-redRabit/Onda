import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaFile } from '../../../../shared/types/media';
import type { LibraryScannedData } from '../library-store';

const state = vi.hoisted(() => ({
  scanFilePaths: vi.fn()
}));

vi.mock('../library-scan', () => ({ scanFilePaths: state.scanFilePaths }));
vi.mock('../../../path-policy', () => ({
  isWithinRoot: (target: string, root: string) => {
    const t = target.replace(/\\/g, '/').replace(/\/+$/, '');
    const r = root.replace(/\\/g, '/').replace(/\/+$/, '');
    return t === r || t.startsWith(`${r}/`);
  }
}));

import { planIncrementalScan } from '../library-incremental-scan';

function media(path: string, type: MediaFile['type'] = 'audio'): MediaFile {
  return {
    id: path,
    name: path.split('/').pop() ?? path,
    path,
    extension: path.split('.').pop() ?? 'mp3',
    mimeType: type === 'audio' ? 'audio/mpeg' : `image/${type}`,
    size: 1,
    type,
    addedAt: 0,
    playCount: 0,
    mtime: 1
  };
}

const roots = ['C:/music', 'D:/photos'];
const audioRoot: LibraryScannedData = {
  files: [media('C:/music/a.mp3')],
  folderTypes: { 'C:/music': 'audio' }
};

beforeEach(() => {
  state.scanFilePaths.mockReset();
  state.scanFilePaths.mockResolvedValue([]);
});

describe('planIncrementalScan', () => {
  it('returns an empty plan when there are no changes', async () => {
    const plan = await planIncrementalScan(new Map(), roots, audioRoot, false);

    expect(plan).toEqual({ added: [], updated: [], removed: [], folderTypes: {} });
    expect(state.scanFilePaths).not.toHaveBeenCalled();
  });

  it('adds a new file without touching the rest of the library', async () => {
    const added = media('C:/music/new.mp3');
    state.scanFilePaths.mockResolvedValueOnce([added]);

    const plan = await planIncrementalScan(
      new Map([['C:/music/new.mp3', 'upsert']]),
      roots,
      audioRoot,
      false
    );

    expect(plan).toEqual({
      added: [added],
      updated: [],
      removed: [],
      folderTypes: { 'C:/music': 'audio' }
    });
    expect(state.scanFilePaths).toHaveBeenCalledWith(
      ['C:/music/new.mp3'],
      new Map([['C:/music/a.mp3', audioRoot.files[0]]]),
      false
    );
  });

  it('updates an existing file whose scan produced a new object', async () => {
    const changed = { ...media('C:/music/a.mp3'), size: 2 };
    state.scanFilePaths.mockResolvedValueOnce([changed]);

    const plan = await planIncrementalScan(
      new Map([['C:/music/a.mp3', 'upsert']]),
      roots,
      audioRoot,
      false
    );

    expect(plan?.updated).toEqual([changed]);
    expect(plan?.added).toEqual([]);
    expect(plan?.removed).toEqual([]);
  });

  it('skips an upsert unchanged by the scanner', async () => {
    const same = audioRoot.files[0];
    state.scanFilePaths.mockResolvedValueOnce([same]);

    const plan = await planIncrementalScan(
      new Map([['C:/music/a.mp3', 'upsert']]),
      roots,
      audioRoot,
      false
    );

    expect(plan).toEqual({
      added: [],
      updated: [],
      removed: [],
      folderTypes: { 'C:/music': 'audio' }
    });
  });

  it('removes a missing file and falls back when an audio folder empties', async () => {
    const plan = await planIncrementalScan(
      new Map([['C:/music/a.mp3', 'remove']]),
      roots,
      audioRoot,
      false
    );

    expect(plan).toBeNull();
    expect(state.scanFilePaths).not.toHaveBeenCalled();
  });

  it('removes a file while the folder keeps its type', async () => {
    const data: LibraryScannedData = {
      files: [media('C:/music/a.mp3'), media('C:/music/b.mp3')],
      folderTypes: { 'C:/music': 'audio' }
    };

    const plan = await planIncrementalScan(
      new Map([['C:/music/b.mp3', 'remove']]),
      roots,
      data,
      false
    );

    expect(plan).toMatchObject({
      added: [],
      updated: [],
      removed: ['C:/music/b.mp3'],
      folderTypes: { 'C:/music': 'audio' }
    });
  });

  it('removes an existing entry when an upsert file disappeared before scanning', async () => {
    const plan = await planIncrementalScan(
      new Map([['C:/music/a.mp3', 'upsert']]),
      roots,
      {
        files: [media('C:/music/a.mp3'), media('C:/music/b.mp3')],
        folderTypes: { 'C:/music': 'audio' }
      },
      false
    );
    expect(plan?.removed).toEqual(['C:/music/a.mp3']);
  });

  it('ignores changes outside the library roots', async () => {
    const plan = await planIncrementalScan(
      new Map([['E:/other/a.mp3', 'upsert']]),
      roots,
      audioRoot,
      false
    );

    expect(plan).toEqual({ added: [], updated: [], removed: [], folderTypes: {} });
    expect(state.scanFilePaths).not.toHaveBeenCalled();
  });

  it('marks an existing audio file as having a sibling video cover', async () => {
    const existingAudio = media('C:/music/Song.mp3');
    const data: LibraryScannedData = {
      files: [existingAudio],
      folderTypes: { 'C:/music': 'audio' }
    };
    const video = media('C:/music/Song.mp4', 'video');
    state.scanFilePaths.mockResolvedValueOnce([video]);

    const plan = await planIncrementalScan(
      new Map([['C:/music/Song.mp4', 'upsert']]),
      roots,
      data,
      false
    );

    expect(existingAudio.hasCover).toBe(true);
    expect(plan).toMatchObject({
      added: [],
      updated: [existingAudio],
      removed: []
    });
  });

  it('drops a new cover video without adding it to the library', async () => {
    const existingAudio = media('C:/music/Song.mp3');
    const data: LibraryScannedData = {
      files: [existingAudio],
      folderTypes: { 'C:/music': 'audio' }
    };
    const coverVideo = media('C:/music/Song.mp4', 'video');
    state.scanFilePaths.mockResolvedValueOnce([coverVideo]);

    const plan = await planIncrementalScan(
      new Map([['C:/music/Song.mp4', 'upsert']]),
      roots,
      data,
      false
    );

    expect(plan).toMatchObject({
      added: [],
      updated: [existingAudio],
      removed: []
    });
  });

  it('drops fresh non-audio files inside an audio folder', async () => {
    const image = media('C:/music/cover.jpg', 'image');
    state.scanFilePaths.mockResolvedValueOnce([image]);

    const plan = await planIncrementalScan(
      new Map([['C:/music/cover.jpg', 'upsert']]),
      roots,
      audioRoot,
      false
    );

    expect(plan).toMatchObject({
      added: [],
      updated: [],
      removed: [],
      folderTypes: { 'C:/music': 'audio' }
    });
  });

  it('falls back to a full scan when the folder type is unknown or changes', async () => {
    state.scanFilePaths.mockResolvedValue([media('C:/music/new.mp3')]);

    await expect(
      planIncrementalScan(
        new Map([['C:/music/new.mp3', 'upsert']]),
        roots,
        { files: [], folderTypes: {} },
        false
      )
    ).resolves.toBeNull();

    const videoRoot: LibraryScannedData = {
      files: [media('D:/clips/a.mp4', 'video')],
      folderTypes: { 'D:/clips': 'video' }
    };
    await expect(
      planIncrementalScan(new Map([['D:/clips/a.mp4', 'remove']]), ['D:/clips'], videoRoot, false)
    ).resolves.toBeNull();
  });

  it('returns no-updates plan when all changes are already gone', async () => {
    const plan = await planIncrementalScan(
      new Map([['C:/music/ghost.mp3', 'remove']]),
      roots,
      audioRoot,
      false
    );
    expect(plan).toEqual({ added: [], updated: [], removed: [], folderTypes: {} });
  });

  it('handles multiple scanned files in the same directory', async () => {
    const a = media('C:/music/a.mp3');
    const b = media('C:/music/b.mp3');
    const c = media('C:/music/c.mp3');
    const other = media('D:/photos/keep.jpg', 'image');
    const data: LibraryScannedData = {
      files: [a, b, other],
      folderTypes: { 'C:/music': 'audio', 'D:/photos': 'image' }
    };
    const freshA = { ...a, size: 2 };
    const freshC = c;
    state.scanFilePaths.mockResolvedValueOnce([freshA, freshC]);

    const plan = await planIncrementalScan(
      new Map([
        ['C:/music/a.mp3', 'upsert'],
        ['C:/music/c.mp3', 'upsert']
      ]),
      roots,
      data,
      false
    );

    expect(plan?.updated).toEqual([freshA]);
    expect(plan?.added).toEqual([freshC]);
    expect(plan?.folderTypes).toEqual({ 'C:/music': 'audio' });
  });

  it('picks the most specific nested root', async () => {
    const nested = ['C:/music', 'C:/music/rock'];
    const data: LibraryScannedData = {
      files: [media('C:/music/rock/a.mp3')],
      folderTypes: { 'C:/music': 'audio', 'C:/music/rock': 'audio' }
    };
    const fresh = { ...media('C:/music/rock/a.mp3'), size: 3 };
    state.scanFilePaths.mockResolvedValueOnce([fresh]);

    const plan = await planIncrementalScan(
      new Map([['C:/music/rock/a.mp3', 'upsert']]),
      nested,
      data,
      false
    );

    expect(plan?.updated).toEqual([fresh]);
    expect(plan?.folderTypes).toEqual({ 'C:/music/rock': 'audio' });
  });

  it('handles video folders and drops an indexed cover video', async () => {
    const audio = media('C:/clips/Song.mp3');
    const cover = media('C:/clips/Song.mp4', 'video');
    const v2 = media('C:/clips/v2.mp4', 'video');
    const v3 = media('C:/clips/v3.mp4', 'video');
    const v4 = media('C:/clips/v4.mp4', 'video');
    const data: LibraryScannedData = {
      files: [audio, cover, v2, v3, v4],
      folderTypes: { 'C:/clips': 'video' }
    };
    const fresh = media('C:/clips/v5.mp4', 'video');
    state.scanFilePaths.mockResolvedValueOnce([fresh]);

    const plan = await planIncrementalScan(
      new Map([['C:/clips/v5.mp4', 'upsert']]),
      ['C:/clips'],
      data,
      false
    );

    expect(plan?.added).toEqual([fresh]);
    expect(plan?.updated).toEqual([audio]);
    expect(plan?.removed).toEqual(['C:/clips/Song.mp4']);
    expect(plan?.folderTypes).toEqual({ 'C:/clips': 'video' });
  });

  it('ignores empty paths and dropped audio-root non-audio entries', async () => {
    const data: LibraryScannedData = {
      files: [media('C:/music/a.mp3'), media('C:/music/old.jpg', 'image')],
      folderTypes: { 'C:/music': 'audio' }
    };
    state.scanFilePaths.mockResolvedValueOnce([media('C:/music/b.mp3')]);

    const plan = await planIncrementalScan(
      new Map([
        ['', 'upsert'],
        ['C:/music/b.mp3', 'upsert']
      ]),
      roots,
      data,
      false
    );

    expect(plan?.added.map((f) => f.path)).toEqual(['C:/music/b.mp3']);
    expect(plan?.removed).toEqual(['C:/music/old.jpg']);
    expect(plan?.folderTypes).toEqual({ 'C:/music': 'audio' });
  });

  it('handles upserts for several files in a video root', async () => {
    const data: LibraryScannedData = {
      files: [media('D:/v/a.mp4', 'video')],
      folderTypes: { 'D:/v': 'video' }
    };
    const b = media('D:/v/b.mp4', 'video');
    const c = media('D:/v/c.mp4', 'video');
    state.scanFilePaths.mockResolvedValueOnce([b, c]);

    const plan = await planIncrementalScan(
      new Map([
        ['D:/v/b.mp4', 'upsert'],
        ['D:/v/c.mp4', 'upsert']
      ]),
      ['D:/v'],
      data,
      false
    );

    expect(plan?.added).toEqual([b, c]);
    expect(plan?.folderTypes).toEqual({ 'D:/v': 'video' });
  });

  it('returns null when there are no library roots', async () => {
    await expect(
      planIncrementalScan(new Map([['C:/music/a.mp3', 'upsert']]), [], audioRoot, false)
    ).resolves.toBeNull();
  });

  it('handles a 50k-file library by scanning only the changed path', async () => {
    const files = Array.from({ length: 50_000 }, (_, index) =>
      media(`C:/music/track-${index}.mp3`)
    );
    const data: LibraryScannedData = {
      files,
      folderTypes: { 'C:/music': 'audio' }
    };
    const changed = { ...files[12_345], size: 2 };
    state.scanFilePaths.mockResolvedValueOnce([changed]);

    const startedAt = performance.now();
    const plan = await planIncrementalScan(
      new Map([[changed.path, 'upsert']]),
      ['C:/music'],
      data,
      false
    );
    const elapsed = performance.now() - startedAt;

    expect(plan?.updated).toEqual([changed]);
    expect(plan?.added).toEqual([]);
    expect(plan?.removed).toEqual([]);
    expect(state.scanFilePaths).toHaveBeenCalledTimes(1);
    expect(state.scanFilePaths).toHaveBeenCalledWith([changed.path], expect.any(Map), false);
    // Regresja wydajności: 50k wpisów nie może wymagać pełnego skanu ani kwadratowego merge'a.
    expect(elapsed).toBeLessThan(5000);
  });
});
