import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { MediaFile } from '@renderer/types/media';

const state = vi.hoisted(() => ({
  library: null as any,
  player: null as any,
  invoke: vi.fn(),
  send: vi.fn()
}));

vi.mock('../library', () => ({ useLibraryStore: () => state.library }));
vi.mock('../player', () => ({ usePlayerStore: () => state.player }));

import { useCuratorStore } from '../curator';

function file(path: string, overrides: Partial<MediaFile> = {}): MediaFile {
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
    ...overrides
  };
}

function image(path: string): MediaFile {
  return file(path, { extension: 'jpg', mimeType: 'image/jpeg', type: 'image' });
}

beforeEach(() => {
  setActivePinia(createPinia());
  state.invoke.mockReset().mockResolvedValue(undefined);
  state.send.mockReset();
  (window as unknown as { api: unknown }).api = { invoke: state.invoke, send: state.send };
  state.library = {
    folders: ['C:/music', 'D:/photos'],
    audioTracks: [
      file('C:/music/a.mp3'),
      file('C:/music/b.mp3', { hasCover: true }),
      file('C:/other/c.mp3')
    ],
    imageTracks: [image('D:/photos/a.jpg'), image('D:/photos/b.jpg')],
    playlists: [{ id: 'p1' }, { id: 'p2' }],
    removeTrack: vi.fn(),
    removeFromPlaylist: vi.fn()
  };
  state.player = {
    currentTrack: null,
    pause: vi.fn(),
    clearTrack: vi.fn()
  };
});

describe('curator setup', () => {
  it('selects all library roots and can toggle folders', () => {
    const store = useCuratorStore();
    store.init();

    expect(store.selectedFolders).toEqual(['C:/music', 'D:/photos']);
    store.toggleFolder('C:/music');
    expect(store.selectedFolders).toEqual(['D:/photos']);
    store.toggleFolder('C:/music');
    expect(store.selectedFolders).toEqual(['D:/photos', 'C:/music']);
    store.selectAllFolders();
    expect(store.selectedFolders).toEqual(['C:/music', 'D:/photos']);
  });

  it('adds and removes extra folders through the dialog', async () => {
    state.invoke.mockResolvedValueOnce(['E:/extra']);
    const store = useCuratorStore();

    await store.addFolder();
    expect(state.invoke).toHaveBeenCalledWith('dialog:openFolder');
    expect(store.extraRoots).toEqual(['E:/extra']);
    expect(store.selectedFolders).toContain('E:/extra');

    store.removeExtraRoot('E:/extra');
    expect(store.extraRoots).toEqual([]);
    expect(store.selectedFolders).not.toContain('E:/extra');
  });

  it('ignores an empty dialog response', async () => {
    state.invoke.mockResolvedValueOnce(undefined);
    const store = useCuratorStore();

    await store.addFolder();

    expect(store.extraRoots).toEqual([]);
  });

  it('expands folders and loads subfolders once', async () => {
    state.invoke.mockResolvedValueOnce(['C:/music/rock']);
    const store = useCuratorStore();

    store.toggleExpand('C:/music');
    await vi.waitFor(() => expect(store.subfolders['C:/music']).toEqual(['C:/music/rock']));
    expect(state.invoke).toHaveBeenCalledWith('curator:listFolders', 'C:/music');

    store.toggleExpand('C:/music');
    store.toggleExpand('C:/music');
    expect(state.invoke).toHaveBeenCalledTimes(1);
  });

  it('falls back to no subfolders when listing fails', async () => {
    state.invoke.mockRejectedValueOnce(new Error('offline'));
    const store = useCuratorStore();

    await store.loadSubfolders('C:/music');

    expect(store.subfolders['C:/music']).toEqual([]);
    expect(store.loadingFolders['C:/music']).toBe(false);
  });

  it('handles an empty folder listing response', async () => {
    state.invoke.mockResolvedValueOnce(undefined);
    const store = useCuratorStore();

    await store.loadSubfolders('C:/music');

    expect(store.subfolders['C:/music']).toEqual([]);
  });

  it('does not list a folder that is already loading', async () => {
    const store = useCuratorStore();
    store.loadingFolders = { 'C:/music': true };

    await store.loadSubfolders('C:/music');

    expect(state.invoke).not.toHaveBeenCalled();
  });

  it('selects a library root added through the dialog', async () => {
    state.invoke.mockResolvedValueOnce(['C:/music']);
    const store = useCuratorStore();
    store.selectedFolders = [];

    await store.addFolder();

    expect(store.extraRoots).toEqual([]);
    expect(store.selectedFolders).toEqual(['C:/music']);
  });

  it('removes an extra root together with its selected descendants', async () => {
    state.invoke.mockResolvedValueOnce(['E:/extra']);
    const store = useCuratorStore();
    await store.addFolder();
    store.selectedFolders = ['C:/music', 'E:/extra', 'E:/extra/sub'];
    store.expandedFolders = { 'E:/extra': true, 'E:/extra/sub': true };
    store.subfolders = { 'E:/extra': ['E:/extra/sub'] };
    store.loadingFolders = { 'E:/extra': true };

    store.removeExtraRoot('E:/extra');

    expect(store.extraRoots).toEqual([]);
    expect(store.selectedFolders).toEqual(['C:/music']);
    expect(store.expandedFolders).toEqual({});
    expect(store.subfolders).toEqual({});
    expect(store.loadingFolders).toEqual({});
  });

  it('selects library roots and extra roots together', () => {
    const store = useCuratorStore();
    store.extraRoots = ['E:/extra'];

    store.selectAllFolders();

    expect(store.selectedFolders).toEqual(['C:/music', 'D:/photos', 'E:/extra']);
  });
});

describe('curator review', () => {
  it('builds a queue from selected roots and deduplicates paths', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music', 'E:/extra'];
    state.invoke.mockResolvedValueOnce([file('E:/extra/new.mp3')]);

    await store.start();

    expect(state.invoke).toHaveBeenCalledWith('curator:scanFolder', 'E:/extra', 'music');
    expect(store.files.map((item) => item.path)).toEqual([
      'C:/music/a.mp3',
      'C:/music/b.mp3',
      'E:/extra/new.mp3'
    ]);
    expect(store.phase).toBe('review');
  });

  it('keeps and advances', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();

    store.keep();
    expect(store.keptCount).toBe(1);
    expect(store.index).toBe(1);
  });

  it('defers cards and reviews them in a second pass', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    const first = store.current!;

    store.defer();
    expect(store.later).toEqual([first]);
    expect(store.index).toBe(1);

    store.defer();
    expect(store.later).toHaveLength(2);
    expect(store.phase).toBe('summary');

    store.reviewLater();

    expect(store.phase).toBe('review');
    expect(store.index).toBe(0);
    expect(store.files.map((file) => file.path)).toEqual([first.path, 'C:/music/b.mp3']);
    expect(store.later).toEqual([]);
  });

  it('ignores defer outside review, without a card, and for an already deferred path', async () => {
    const store = useCuratorStore();

    store.defer();
    store.reviewLater();
    expect(store.later).toEqual([]);

    store.phase = 'review';
    store.defer();
    expect(store.later).toEqual([]);

    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    const first = store.current!;
    store.later = [first];

    store.defer();

    expect(store.later).toEqual([first]);
    expect(store.index).toBe(1);
  });

  it('deletes the current file, cleans library and playlists, and advances', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    const current = store.current!;
    state.invoke.mockResolvedValueOnce({ deleted: [current.path], failed: [] });

    await store.remove();

    expect(state.invoke).toHaveBeenCalledWith('curator:delete', {
      paths: [current.path],
      roots: ['C:/music'],
      category: 'music',
      permanent: false,
      quarantine: true
    });
    expect(state.library.removeTrack).toHaveBeenCalledWith(current.path);
    expect(state.send).toHaveBeenCalledWith('explorer:changed', {
      removed: [current.path],
      upserted: []
    });
    expect(state.library.removeFromPlaylist).toHaveBeenCalledWith('p1', current.path);
    expect(state.library.removeFromPlaylist).toHaveBeenCalledWith('p2', current.path);
    expect(store.deleted).toEqual([current.path]);
    expect(store.index).toBe(1);
  });

  it('does not advance when deletion fails', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    state.invoke.mockResolvedValueOnce({
      deleted: [],
      failed: [{ path: store.current!.path, error: 'locked' }]
    });

    await store.remove();

    expect(store.index).toBe(0);
    expect(store.error).toBe('locked');
  });

  it('filters blurred and duplicate images with classic analysis', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['D:/photos'];
    store.onlyBlurred = true;
    store.onlyDuplicates = true;
    state.invoke.mockResolvedValueOnce([
      { path: 'D:/photos/a.jpg', sha256: 'a', dhash: 'same', blur: 10, width: 1, height: 1 },
      { path: 'D:/photos/b.jpg', sha256: 'b', dhash: 'same', blur: 100, width: 1, height: 1 }
    ]);

    await store.start();

    expect(store.files.map((item) => item.path)).toEqual(['D:/photos/a.jpg']);
    expect(store.phase).toBe('review');
    expect(store.error).toBeNull();
  });

  it('reports an empty selection before starting', async () => {
    const store = useCuratorStore();
    store.selectedFolders = [];

    await store.start();

    expect(store.error).toBe('no-folders');
    expect(store.phase).toBe('setup');
  });

  it('shuffles, reports progress and finishes the queue', async () => {
    const store = useCuratorStore();
    expect(store.progress).toBe(0);
    expect(store.current).toBeNull();
    expect(store.finished).toBe(false);

    store.init();
    store.selectedFolders = ['C:/music'];
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await store.start();

    expect(store.files).toHaveLength(2);
    expect(store.progress).toBe(0);
    store.keep();
    expect(store.progress).toBe(50);
    store.keep();
    expect(store.phase).toBe('summary');
    expect(store.finished).toBe(true);
    random.mockRestore();
  });

  it('ignores decisions outside the review phase', async () => {
    const store = useCuratorStore();

    store.keep();
    await store.remove();

    expect(store.keptCount).toBe(0);
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it('returns no current file when the queue is empty during review', async () => {
    const store = useCuratorStore();
    store.phase = 'review';

    await store.remove();

    expect(state.invoke).not.toHaveBeenCalled();
  });

  it('keeps only tracks without a cover', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    store.onlyMissingCover = true;

    await store.start();

    expect(store.files.map((item) => item.path)).toEqual(['C:/music/a.mp3']);
  });

  it('scans extra folders even without selected library roots', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['E:/extra'];
    state.invoke.mockResolvedValueOnce([
      file('E:/extra/a.mp3'),
      file('C:/music/a.mp3'),
      file('E:/extra/a.mp3')
    ]);

    await store.start();

    expect(store.files.map((item) => item.path)).toEqual(['E:/extra/a.mp3', 'C:/music/a.mp3']);
  });

  it('scans only the top-level selected extra folder', async () => {
    const store = useCuratorStore();
    store.init();
    store.selectedFolders = ['E:/extra', 'E:/extra/sub', 'C:/music'];
    state.invoke.mockResolvedValue([]);

    await store.start();

    expect(state.invoke).toHaveBeenCalledTimes(1);
    expect(state.invoke).toHaveBeenCalledWith('curator:scanFolder', 'E:/extra', 'music');
  });

  it('continues when an extra folder cannot be scanned', async () => {
    const store = useCuratorStore();
    store.init();
    store.selectedFolders = ['E:/gone'];
    state.invoke.mockRejectedValueOnce(new Error('offline'));

    await store.start();

    expect(store.phase).toBe('summary');
    expect(store.error).toBe('empty');
  });

  it('reports an empty pool', async () => {
    const store = useCuratorStore();
    store.init();
    store.selectedFolders = ['C:/empty'];

    await store.start();

    expect(store.phase).toBe('summary');
    expect(store.error).toBe('empty');
  });

  it('returns to setup when starting fails', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.selectedFolders = ['D:/photos'];
    store.onlyBlurred = true;
    state.invoke.mockRejectedValueOnce(new Error('analysis failed'));

    await store.start();

    expect(store.phase).toBe('setup');
    expect(store.error).toBe('analysis failed');

    state.invoke.mockRejectedValueOnce('string failure');
    await store.start();

    expect(store.phase).toBe('setup');
    expect(store.error).toBe('string failure');
  });

  it('keeps duplicate images when only the duplicate filter is active', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['D:/photos'];
    store.onlyDuplicates = true;
    state.invoke.mockResolvedValueOnce([
      { path: 'D:/photos/a.jpg', sha256: 'a', dhash: 'same', blur: 100, width: 1, height: 1 },
      { path: 'D:/photos/b.jpg', sha256: 'b', dhash: 'same', blur: 100, width: 1, height: 1 }
    ]);

    await store.start();

    expect(store.files.map((item) => item.path)).toEqual(['D:/photos/a.jpg', 'D:/photos/b.jpg']);
    expect(store.isDuplicate('D:/photos/a.jpg')).toBe(true);
  });

  it('drops unique images when only the duplicate filter is active', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['D:/photos'];
    store.onlyDuplicates = true;
    state.invoke.mockResolvedValueOnce([
      { path: 'D:/photos/a.jpg', sha256: 'a', dhash: 'one', blur: 100, width: 1, height: 1 },
      { path: 'D:/photos/b.jpg', sha256: 'b', dhash: 'two', blur: 100, width: 1, height: 1 }
    ]);

    await store.start();

    expect(store.files).toEqual([]);
    expect(store.phase).toBe('summary');
    expect(store.error).toBe('empty');
  });

  it('keeps only blurred images when that filter is active', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['D:/photos'];
    store.onlyBlurred = true;
    state.invoke.mockResolvedValueOnce([
      { path: 'D:/photos/a.jpg', sha256: 'a', dhash: 'one', blur: 10, width: 1, height: 1 },
      { path: 'D:/photos/b.jpg', sha256: 'b', dhash: 'two', blur: 200, width: 1, height: 1 }
    ]);

    await store.start();

    expect(store.files.map((item) => item.path)).toEqual(['D:/photos/a.jpg']);
    expect(store.isBlurred('D:/photos/a.jpg')).toBe(true);
    expect(store.isBlurred('D:/photos/b.jpg')).toBe(false);
  });

  it('handles an empty analysis response', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.selectedFolders = ['D:/photos'];
    store.onlyBlurred = true;
    state.invoke.mockResolvedValueOnce(undefined);

    await store.start();

    expect(store.files).toEqual([]);
    expect(store.error).toBe('empty');
  });

  it('exposes analysis helpers for missing paths', () => {
    const store = useCuratorStore();

    expect(store.analysisFor(undefined)).toBeUndefined();
    expect(store.isDuplicate(undefined)).toBe(false);
    expect(store.isDuplicate('missing')).toBe(false);
    expect(store.isBlurred(undefined)).toBe(false);
  });

  it('reports missing and empty delete responses', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    state.invoke.mockResolvedValueOnce(undefined);

    await store.remove();
    expect(store.error).toBe('delete-failed');
    expect(store.index).toBe(0);

    state.invoke.mockResolvedValueOnce({ deleted: [], failed: [] });
    await store.remove();
    expect(store.error).toBe('delete-failed');
    expect(store.index).toBe(0);

    state.invoke.mockResolvedValueOnce({ deleted: [], failed: [{}] });
    await store.remove();
    expect(store.error).toBe('delete-failed');
    expect(store.index).toBe(0);
  });

  it('reports rejected delete calls', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    state.invoke.mockRejectedValueOnce(new Error('ipc down'));

    await store.remove();

    expect(store.error).toBe('ipc down');
    expect(store.index).toBe(0);
    expect(store.deleted).toEqual([]);

    state.invoke.mockRejectedValueOnce('boom');
    await store.remove();
    expect(store.error).toBe('boom');
  });

  it('stops playback when the deleted track is playing', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    state.player.currentTrack = { path: store.current!.path };
    state.invoke.mockResolvedValueOnce({ deleted: [store.current!.path], failed: [] });

    await store.remove();

    expect(state.player.pause).toHaveBeenCalled();
    expect(state.player.clearTrack).toHaveBeenCalled();
  });

  it('resets the session state', async () => {
    const store = useCuratorStore();
    store.init();
    store.shuffle = false;
    store.selectedFolders = ['C:/music'];
    await store.start();
    store.analysis = {
      'C:/music/a.mp3': { path: 'x', sha256: '', dhash: '', blur: 0, width: 0, height: 0 }
    };
    store.later = [store.current!];

    store.reset();

    expect(store.phase).toBe('setup');
    expect(store.files).toEqual([]);
    expect(store.index).toBe(0);
    expect(store.keptCount).toBe(0);
    expect(store.deleted).toEqual([]);
    expect(store.later).toEqual([]);
    expect(store.analysis).toEqual({});
    expect(store.error).toBeNull();
  });
  it('returns to setup when image analysis is cancelled', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['D:/photos'];
    store.onlyBlurred = true;
    state.invoke.mockImplementationOnce(async (channel: string) =>
      channel === 'curator:analyze' ? null : undefined
    );

    await store.start();

    expect(store.phase).toBe('setup');
    expect(store.error).toBeNull();
    expect(store.loadingMessage).toBe('');
  });

  it('tracks analysis progress and clears it afterwards', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['D:/photos'];
    store.onlyBlurred = true;
    let progressCb: ((...args: unknown[]) => void) | undefined;
    const stop = vi.fn();
    const on = vi.fn((_channel: string, cb: (...args: unknown[]) => void) => {
      progressCb = cb;
      return stop;
    });
    (window as unknown as { api: unknown }).api = { invoke: state.invoke, on };
    let resolveAnalyze!: (value: unknown) => void;
    state.invoke.mockImplementation((channel: string) => {
      if (channel === 'curator:analyze') {
        return new Promise((resolve) => {
          resolveAnalyze = resolve;
        });
      }
      return Promise.resolve(undefined);
    });

    const starting = store.start();
    await vi.waitFor(() => expect(progressCb).toBeDefined());
    expect(store.analysisProgress).toEqual({ done: 0, total: 2 });
    progressCb!(undefined);
    progressCb!({});
    expect(store.analysisProgress).toEqual({ done: 0, total: 2 });
    progressCb!({ done: 1, total: 2 });
    expect(store.analysisProgress).toEqual({ done: 1, total: 2 });
    resolveAnalyze([]);
    await starting;

    expect(store.analysisProgress).toBeNull();
    expect(on).toHaveBeenCalledWith('curator:analyzeProgress', expect.any(Function));
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('cancels analysis through IPC, also on reset during loading', async () => {
    const store = useCuratorStore();
    await store.cancelAnalysis();
    expect(state.invoke).toHaveBeenCalledWith('curator:cancelAnalyze');

    state.invoke.mockClear();
    store.phase = 'loading';
    store.loadingMessage = 'analyzing';
    store.reset();
    expect(state.invoke).toHaveBeenCalledWith('curator:cancelAnalyze');
  });

  it('ignores stale extra-folder scans after reset', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['E:/extra'];
    let resolveScan!: (value: unknown) => void;
    state.invoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveScan = resolve;
        })
    );

    const starting = store.start();
    await vi.waitFor(() => expect(resolveScan).toBeDefined());
    store.reset();
    resolveScan([]);
    await starting;

    expect(store.phase).toBe('setup');
  });

  it('ignores stale failures after reset', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['E:/extra'];
    let rejectScan!: (reason: unknown) => void;
    state.invoke.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectScan = reject;
        })
    );

    const starting = store.start();
    await vi.waitFor(() => expect(rejectScan).toBeDefined());
    store.reset();
    rejectScan(new Error('late failure'));
    await starting;

    expect(store.phase).toBe('setup');
    expect(store.error).toBeNull();
  });

  it('ignores a stale analysis result after reset', async () => {
    const store = useCuratorStore();
    store.init();
    store.category = 'image';
    store.shuffle = false;
    store.selectedFolders = ['D:/photos'];
    store.onlyBlurred = true;
    let resolveAnalyze!: (value: unknown) => void;
    state.invoke.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveAnalyze = resolve;
        })
    );

    const starting = store.start();
    await vi.waitFor(() => expect(resolveAnalyze).toBeDefined());
    store.reset();
    resolveAnalyze([]);
    await starting;

    expect(store.phase).toBe('setup');
    expect(store.files).toEqual([]);
  });
});

describe('curator keep rules', () => {
  it('loads, filters, adds and removes keep rules', async () => {
    const store = useCuratorStore();
    store.init();
    store.selectedFolders = ['C:/music'];
    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'curator:keep:list') {
        return [{ kind: 'path', value: 'C:/music/a.mp3', addedAt: 1 }];
      }
      if (channel === 'curator:keep:add') {
        return [
          { kind: 'path', value: 'C:/music/a.mp3', addedAt: 1 },
          { kind: 'path', value: 'C:/music/b.mp3', addedAt: 2 }
        ];
      }
      if (channel === 'curator:keep:remove') return [];
      return undefined;
    });

    await store.loadKeepRules();
    expect(store.keepRules).toHaveLength(1);

    store.shuffle = false;
    await store.start();
    expect(store.files.map((f) => f.path)).toEqual(['C:/music/b.mp3']);
    expect(store.current?.path).toBe('C:/music/b.mp3');

    await store.keepPermanently();
    expect(store.keepRules).toHaveLength(2);
    expect(store.keptCount).toBe(1);

    await store.removeKeepRule('path', 'C:/music/b.mp3');
    expect(store.keepRules).toEqual([]);
  });

  it('handles keep rule fallbacks and inactive review state', async () => {
    const store = useCuratorStore();
    store.init();
    state.invoke.mockResolvedValueOnce(undefined);
    await store.loadKeepRules();
    expect(store.keepRules).toEqual([]);

    state.invoke.mockResolvedValueOnce(undefined);
    await store.removeKeepRule('path', 'missing');

    await store.keepPermanently();
    expect(store.keptCount).toBe(0);
  });

  it('keeps album, artist and folder kinds and ignores missing values', async () => {
    const store = useCuratorStore();
    store.init();
    store.selectedFolders = ['C:/music'];
    state.library.audioTracks = [
      file('C:/music/a.mp3', { metadata: { album: 'Alb', artist: 'Art' } }),
      file('C:/music/b.mp3', { metadata: { album: 'Alb', artist: 'Art' } }),
      file('C:/music/c.mp3', { metadata: { album: 'Alb', artist: 'Art' } }),
      file('C:/music/d.mp3', { metadata: { album: 'Alb', artist: 'Art' } })
    ];
    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'curator:keep:add') return [];
      return undefined;
    });
    store.shuffle = false;
    await store.start();
    await store.keepPermanently('album', 'Alb');
    expect(state.invoke).toHaveBeenCalledWith('curator:keep:add', { kind: 'album', value: 'Alb' });
    await store.keepPermanently('artist', 'Art');
    await store.keepPermanently('folder', '');
    await store.keepPermanently('folder', 'C:/music');
    expect(state.invoke).toHaveBeenCalledWith('curator:keep:add', {
      kind: 'folder',
      value: 'C:/music'
    });
  });
});
