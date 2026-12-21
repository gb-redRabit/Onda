import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  readFile: vi.fn(),
  appendFile: vi.fn(),
  mkdir: vi.fn(),
  writeFile: vi.fn(),
  rename: vi.fn(),
  unlink: vi.fn(),
  getStore: vi.fn(),
  warn: vi.fn(),
  info: vi.fn()
}));

vi.mock('electron', () => ({ app: { getPath: () => 'C:/user' } }));
vi.mock('fs/promises', () => ({
  readFile: state.readFile,
  appendFile: state.appendFile,
  mkdir: state.mkdir,
  writeFile: state.writeFile,
  rename: state.rename,
  unlink: state.unlink
}));
vi.mock('path', () => ({
  join: (...parts: string[]) => parts.join('/'),
  dirname: (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'
}));
vi.mock('../../cover/cover-cache', () => ({ getStore: state.getStore }));
vi.mock('../../../../shared/logger', () => ({
  logger: { warn: state.warn, info: state.info, error: vi.fn() }
}));

async function load() {
  vi.resetModules();
  return import('../library-store');
}

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
}

function files(playCounts: Record<string, number> = {}): any {
  return {
    files: Object.entries(playCounts).map(([path, playCount]) => ({
      path,
      name: path,
      playCount,
      lastPlayed: 5
    })),
    folderTypes: { 'C:/music': 'audio' as const }
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  state.readFile.mockReset();
  state.appendFile.mockReset();
  state.mkdir.mockReset();
  state.writeFile.mockReset();
  state.rename.mockReset();
  state.unlink.mockReset();
  state.getStore.mockReset();
  state.warn.mockReset();
  state.info.mockReset();
  state.readFile.mockRejectedValue(new Error('ENOENT'));
  state.appendFile.mockResolvedValue(undefined);
  state.mkdir.mockResolvedValue(undefined);
  state.writeFile.mockResolvedValue(undefined);
  state.rename.mockResolvedValue(undefined);
  state.unlink.mockResolvedValue(undefined);
  state.getStore.mockResolvedValue({ get: () => null, delete: vi.fn() });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('loading', () => {
  it('reads the main file and applies the stats sidecar', async () => {
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) {
        return JSON.stringify({ a: { playCount: 7, lastPlayed: 9 } });
      }
      return JSON.stringify({
        files: [
          { path: 'a', playCount: 1, lastPlayed: 1 },
          { path: 'b', playCount: 2 }
        ],
        folderTypes: { x: 'video' }
      });
    });
    const store = await load();

    const data = await store.loadLibraryScanned();

    expect(data?.files).toEqual([
      { path: 'a', playCount: 7, lastPlayed: 9 },
      { path: 'b', playCount: 2 }
    ]);
    expect(data?.folderTypes).toEqual({ x: 'video' });
    expect(store.getLibraryScanned()).toBe(data);

    state.readFile.mockClear();
    expect(await store.loadLibraryScanned()).toBe(data);
    expect(state.readFile).not.toHaveBeenCalled();
  });

  it('ignores invalid stats and scanned files', async () => {
    state.readFile.mockResolvedValueOnce('[]').mockResolvedValueOnce('{"files": "nope"}');
    const store = await load();

    expect(await store.loadLibraryScanned()).toEqual({ files: [], folderTypes: {} });
  });

  it('quarantines a corrupt scanned file instead of silently emptying it', async () => {
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) return '{}';
      return '{not json';
    });
    const store = await load();

    expect(await store.loadLibraryScanned()).toEqual({ files: [], folderTypes: {} });
    expect(state.rename).toHaveBeenCalledWith(
      'C:/user/library-scanned.json',
      expect.stringMatching(/^C:\/user\/library-scanned\.json\.corrupt-\d+$/)
    );
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      expect.stringContaining('corrupt'),
      expect.any(Error)
    );
  });

  it('still starts when a corrupt file cannot be moved aside', async () => {
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) return '{}';
      return '{"files": "nope"}';
    });
    state.rename.mockRejectedValue(new Error('EBUSY'));
    const store = await load();

    expect(await store.loadLibraryScanned()).toEqual({ files: [], folderTypes: {} });
    expect(state.warn).toHaveBeenCalled();
  });

  it('migrates a legacy electron-store value once', async () => {
    const deleteKey = vi.fn();
    state.getStore.mockResolvedValue({
      get: () => ({ files: [{ path: 'legacy', playCount: 0 }], folderTypes: {} }),
      delete: deleteKey
    });
    const store = await load();

    const data = await store.loadLibraryScanned();

    expect(data?.files).toHaveLength(1);
    expect(deleteKey).toHaveBeenCalledWith('libraryScanned');
    expect(state.info).toHaveBeenCalledWith(
      'library',
      expect.stringContaining('migrated libraryScanned')
    );

    await vi.advanceTimersByTimeAsync(0);
    await flush();
    expect(state.writeFile).toHaveBeenCalled();
  });

  it('falls back to empty data when the store is unavailable', async () => {
    state.getStore.mockRejectedValue(new Error('no store'));
    const store = await load();
    expect(await store.loadLibraryScanned()).toEqual({ files: [], folderTypes: {} });
  });

  it('deduplicates concurrent loads', async () => {
    let resolveFile!: (value: string) => void;
    state.readFile
      .mockResolvedValueOnce('{}')
      .mockReturnValueOnce(new Promise((resolve) => (resolveFile = resolve)));
    const store = await load();

    const first = store.loadLibraryScanned();
    const second = store.loadLibraryScanned();
    const calls = state.readFile.mock.calls.length;
    const third = store.loadLibraryScanned();
    expect(state.readFile.mock.calls.length).toBe(calls);

    resolveFile(JSON.stringify({ files: [{ path: 'a' }] }));
    const [a, b, c] = await Promise.all([first, second, third]);
    expect(a).toEqual(b);
    expect(c).toEqual(a);
    expect(a?.files).toHaveLength(1);
  });
});

describe('saving', () => {
  it('persists the scanned library and stats sidecar', async () => {
    const store = await load();
    const data = files({ a: 2, b: 0 });

    store.setLibraryScanned(data);
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    expect(state.writeFile).toHaveBeenCalledWith(
      'C:/user/library-scanned.json.tmp',
      expect.any(String),
      'utf-8'
    );
    expect(state.rename).toHaveBeenCalledWith(
      'C:/user/library-scanned.json.tmp',
      'C:/user/library-scanned.json'
    );
    expect(state.writeFile).toHaveBeenCalledWith(
      'C:/user/library-stats.json.tmp',
      JSON.stringify({ a: { playCount: 2, lastPlayed: 5 } }),
      'utf-8'
    );
  });

  it('debounces library saves', async () => {
    const store = await load();
    store.setLibraryScanned(files());
    state.writeFile.mockClear();

    store.scheduleLibraryScannedSave(400);
    store.scheduleLibraryScannedSave(400);
    await vi.advanceTimersByTimeAsync(399);
    await flush();
    expect(
      state.writeFile.mock.calls.filter((call) => String(call[0]).includes('library-scanned'))
    ).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(
      state.writeFile.mock.calls.filter((call) => String(call[0]).includes('library-scanned'))
    ).toHaveLength(1);
  });

  it('warns on write failures', async () => {
    state.writeFile.mockRejectedValue(new Error('disk full'));
    const store = await load();
    store.setLibraryScanned(files({ a: 1 }));
    await vi.advanceTimersByTimeAsync(400);
    await flush();
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'failed to persist library-scanned.json',
      expect.any(Error)
    );

    state.warn.mockClear();
    await store.flushStats();
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'failed to persist library-stats.json',
      expect.any(Error)
    );
  });

  it('does not write without cached data', async () => {
    const store = await load();
    await store.flushLibraryScanned();
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it('coalesces writes requested while flushing', async () => {
    const store = await load();
    let resolveWrite!: () => void;
    let calls = 0;
    state.writeFile.mockImplementation(() => {
      calls += 1;
      if (calls === 1) return new Promise<void>((resolve) => (resolveWrite = resolve));
      return Promise.resolve();
    });
    store.setLibraryScanned(files({ a: 1 }));

    const first = store.flushStats();
    await flush();
    const second = store.flushStats();
    resolveWrite();
    await first;
    await second;
    expect(state.writeFile).toHaveBeenCalledTimes(2);
  });
});

describe('stats updates', () => {
  it('updates matching files and ignores missing data', async () => {
    const store = await load();
    expect(store.updateLibraryStats([{ path: 'a', playCount: 1, lastPlayed: 2 }])).toBe(false);

    store.setLibraryScanned(files({ a: 1 }));
    expect(store.updateLibraryStats([])).toBe(false);
    expect(store.updateLibraryStats([{ path: 'missing', playCount: 5, lastPlayed: 5 }])).toBe(
      false
    );

    expect(store.updateLibraryStats([{ path: 'a', playCount: 4, lastPlayed: 7 }])).toBe(true);
    const file = store.getLibraryScanned().files.find((f) => f.path === 'a')!;
    expect(file.playCount).toBe(4);
    expect(file.lastPlayed).toBe(7);
  });

  it('applies loudness updates without overriding tags', async () => {
    const store = await load();
    expect(store.applyLoudnessUpdates([{ path: 'a', trackGain: 1 }])).toBe(0);

    const data = files({ a: 1, b: 1 });
    data.files[0].metadata = { replayGainTrackGain: -3 };
    store.setLibraryScanned(data);
    expect(store.applyLoudnessUpdates([])).toBe(0);

    const changed = store.applyLoudnessUpdates([
      { path: 'a', trackGain: 1, albumGain: 2 },
      { path: 'b', trackGain: 3 },
      { path: 'missing', trackGain: 4 }
    ]);

    expect(changed).toBe(2);
    const a = store.getLibraryScanned().files[0];
    const b = store.getLibraryScanned().files[1];
    expect(a.metadata?.replayGainTrackGain).toBe(-3);
    expect(a.metadata?.replayGainAlbumGain).toBe(2);
    expect(a.metadata?.replayGainScanned).toBe(true);
    expect(b.metadata?.replayGainTrackGain).toBe(3);
  });

  it('initializes metadata when missing', async () => {
    const store = await load();
    store.setLibraryScanned(files({ a: 0 }));
    expect(store.applyLoudnessUpdates([{ path: 'a', trackGain: 2 }])).toBe(1);
    expect(store.getLibraryScanned().files[0].metadata).toEqual({
      replayGainTrackGain: 2,
      replayGainScanned: true
    });
  });
});

describe('library store edge branches', () => {
  it('ignores non-numeric sidecar stats', async () => {
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) {
        return JSON.stringify({ a: { playCount: 'x', lastPlayed: 'y' } });
      }
      return JSON.stringify({ files: [{ path: 'a', playCount: 0 }], folderTypes: {} });
    });
    const store = await load();
    const data = await store.loadLibraryScanned();

    expect(data?.files[0]).toMatchObject({ path: 'a', playCount: 0 });
    expect(data?.files[0].lastPlayed).toBeUndefined();
  });

  it('migrates legacy data without folder types', async () => {
    state.getStore.mockResolvedValue({
      get: () => ({ files: [{ path: 'legacy', playCount: 0 }] }),
      delete: vi.fn()
    });
    const store = await load();

    const data = await store.loadLibraryScanned();
    expect(data?.folderTypes).toEqual({});
  });

  it('returns empty data before loading', async () => {
    const store = await load();
    expect(store.getLibraryScanned()).toEqual({ files: [], folderTypes: {} });
  });

  it('defaults a missing lastPlayed in the sidecar', async () => {
    const store = await load();
    store.setLibraryScanned({
      files: [{ path: 'a', name: 'a', playCount: 2 } as never],
      folderTypes: {}
    });
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    const statsCall = state.writeFile.mock.calls.find((call: unknown[]) =>
      String(call[0]).includes('library-stats.json')
    );
    expect(JSON.parse(String(statsCall?.[1]))).toEqual({ a: { playCount: 2, lastPlayed: 0 } });
  });

  it('keeps lastPlayed when an update omits it', async () => {
    const store = await load();
    store.setLibraryScanned(files({ a: 1 }));

    expect(store.updateLibraryStats([{ path: 'a', playCount: 9 } as never])).toBe(true);
    const file = store.getLibraryScanned().files.find((entry) => entry.path === 'a')!;
    expect(file.playCount).toBe(9);
    expect(file.lastPlayed).toBe(5);
  });

  it('ignores loudness updates for unknown or fully tagged files', async () => {
    const store = await load();
    const data = files({ a: 1, b: 1 });
    data.files[0].metadata = { replayGainTrackGain: 1, replayGainAlbumGain: 2 };
    store.setLibraryScanned(data);

    expect(
      store.applyLoudnessUpdates([
        { path: 'missing', trackGain: 1 },
        { path: 'a', trackGain: 3, albumGain: 4 }
      ])
    ).toBe(0);
  });

  it('flushes a pending save timer immediately', async () => {
    const store = await load();
    store.setLibraryScanned(files({ a: 1 }));

    await store.flushLibraryScanned();
    expect(state.writeFile).toHaveBeenCalled();
  });

  it('marks dirty when a flush overlaps a write', async () => {
    let resolveWrite!: () => void;
    let calls = 0;
    state.writeFile.mockImplementation(() => {
      calls += 1;
      if (calls === 1) return new Promise<void>((resolve) => (resolveWrite = resolve));
      return Promise.resolve();
    });
    const store = await load();
    store.setLibraryScanned(files({ a: 1 }));

    const first = store.flushLibraryScanned();
    await flush();
    store.setLibraryScanned(files({ a: 2 }));
    const second = store.flushLibraryScanned();
    resolveWrite();
    await first;
    await second;

    expect(state.writeFile).toHaveBeenCalledTimes(2);
  });
});

describe('patchLibraryScanned', () => {
  function entry(path: string, name = path) {
    return {
      id: path,
      path,
      name,
      type: 'audio' as const,
      extension: '.mp3',
      mimeType: 'audio/mpeg',
      size: 1,
      addedAt: 0,
      playCount: 0
    };
  }

  function persisted(paths: string[], folderTypes: Record<string, string> = {}) {
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) return '{}';
      return JSON.stringify({ files: paths.map((p) => entry(p)), folderTypes });
    });
  }

  it('loads the persisted library before applying the first patch', async () => {
    persisted(['a', 'b'], { x: 'audio' });
    const store = await load();

    await store.patchLibraryScanned({
      upsertFiles: [entry('a', 'A2')],
      removePaths: ['b']
    });

    const data = store.getLibraryScanned();
    expect(data.files.map((f) => [f.path, f.name])).toEqual([['a', 'A2']]);
    expect(data.folderTypes).toEqual({ x: 'audio' });
  });

  it('appends new upserts and merges folder types', async () => {
    persisted(['a'], { x: 'audio' });
    const store = await load();

    await store.patchLibraryScanned({
      upsertFiles: [entry('c')],
      folderTypes: { y: 'video' }
    });

    const data = store.getLibraryScanned();
    expect(data.files.map((f) => f.path)).toEqual(['a', 'c']);
    expect(data.folderTypes).toEqual({ x: 'audio', y: 'video' });
  });

  it('lets removal win over an upsert of the same path', async () => {
    persisted(['a', 'b']);
    const store = await load();

    await store.patchLibraryScanned({
      upsertFiles: [entry('a'), entry('b')],
      removePaths: ['b']
    });

    expect(store.getLibraryScanned().files.map((f) => f.path)).toEqual(['a']);
  });

  it('keeps an empty patch as a no-op', async () => {
    const store = await load();

    await store.patchLibraryScanned({});
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    expect(store.getLibraryScanned()).toEqual({ files: [], folderTypes: {} });
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it('does not write the stats sidecar when a patch leaves counters unchanged', async () => {
    persisted(['a']);
    const store = await load();
    await store.loadLibraryScanned();
    state.writeFile.mockClear();
    state.appendFile.mockClear();

    await store.patchLibraryScanned({ upsertFiles: [entry('new')] });
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    const paths = state.writeFile.mock.calls.map(([path]) => String(path));
    expect(paths).not.toContain('C:/user/library-stats.json.tmp');
    expect(paths).not.toContain('C:/user/library-scanned.json.tmp');
    expect(state.appendFile).toHaveBeenCalledWith(
      'C:/user/library-patches.ndjson',
      expect.stringContaining('"v":1'),
      'utf-8'
    );
  });

  it('replays journal patches over the last snapshot on next load', async () => {
    persisted(['a'], { x: 'audio' });
    const store = await load();
    await store.loadLibraryScanned();
    await store.patchLibraryScanned({
      removePaths: ['a'],
      upsertFiles: [{ ...entry('b'), size: 3 }],
      folderTypes: { y: 'video' }
    });
    await vi.advanceTimersByTimeAsync(400);
    await flush();
    const journal = String(state.appendFile.mock.calls[0][1]);

    const base = JSON.stringify({ files: [entry('a')], folderTypes: { x: 'audio' } });
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) return '{}';
      if (path.endsWith('library-patches.ndjson')) return journal;
      return base;
    });
    const reloaded = await load();
    const data = await reloaded.loadLibraryScanned();
    expect(data?.files.map((file) => [file.path, file.size])).toEqual([['b', 3]]);
    expect(data?.folderTypes).toEqual({ x: 'audio', y: 'video' });
  });

  it('compacts the journal into a full snapshot at the entry limit', async () => {
    const lines = Array.from(
      { length: 499 },
      () => JSON.stringify({ v: 1, seq: 0, patch: { folderTypes: {} } }) + '\n'
    ).join('');
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) return '{}';
      if (path.endsWith('library-patches.ndjson')) return lines;
      return JSON.stringify({ files: [entry('a')], folderTypes: {} });
    });
    const store = await load();
    await store.loadLibraryScanned();
    state.writeFile.mockClear();
    state.appendFile.mockClear();
    state.unlink.mockClear();

    await store.patchLibraryScanned({ upsertFiles: [entry('b')] });
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    expect(state.appendFile).not.toHaveBeenCalled();
    const snapshot = state.writeFile.mock.calls.find(([path]) =>
      String(path).includes('library-scanned.json.tmp')
    );
    expect(snapshot).toBeTruthy();
    expect(JSON.parse(String(snapshot![1])).files.map((f: { path: string }) => f.path)).toEqual([
      'a',
      'b'
    ]);
    expect(state.unlink).toHaveBeenCalledWith('C:/user/library-patches.ndjson');
  });

  it('ignores corrupt and malformed journal lines', async () => {
    const valid = (patch: unknown, seq = 0) => JSON.stringify({ v: 1, seq, patch }) + '\n';
    const journal =
      '{not json\n' +
      valid({ removePaths: [1] }) +
      valid({ upsertFiles: [{ path: 1 }] }) +
      valid({ folderTypes: [] }) +
      valid({ removePaths: ['b'] }, 1) +
      valid({ removePaths: ['a'] });
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) return '{}';
      if (path.endsWith('library-patches.ndjson')) return journal;
      return JSON.stringify({ files: [entry('a'), entry('b')], folderTypes: {} });
    });
    const store = await load();

    const data = await store.loadLibraryScanned();

    expect(data?.files.map((file) => file.path)).toEqual(['b']);
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'ignoring corrupt library-patches.ndjson line',
      expect.any(Error)
    );
  });

  it('writes a full snapshot on the first patch when no snapshot exists', async () => {
    const store = await load();
    await store.loadLibraryScanned();
    state.writeFile.mockClear();
    state.appendFile.mockClear();

    await store.patchLibraryScanned({ upsertFiles: [entry('a')] });
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    expect(state.appendFile).not.toHaveBeenCalled();
    const snapshot = state.writeFile.mock.calls.find(([path]) =>
      String(path).includes('library-scanned.json.tmp')
    );
    expect(JSON.parse(String(snapshot![1])).files.map((f: { path: string }) => f.path)).toEqual([
      'a'
    ]);
  });

  it('logs journal append failures', async () => {
    persisted(['a']);
    const store = await load();
    await store.loadLibraryScanned();
    state.appendFile.mockRejectedValueOnce(new Error('disk full'));

    await store.patchLibraryScanned({ upsertFiles: [entry('b')] });
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'failed to persist library-scanned.json',
      expect.any(Error)
    );
  });

  it('updates stats incrementally for patched removals and upserts', async () => {
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) {
        return JSON.stringify({
          a: { playCount: 3, lastPlayed: 10 },
          b: { playCount: 4, lastPlayed: 11 }
        });
      }
      return JSON.stringify({ files: [entry('a'), entry('b')], folderTypes: {} });
    });
    const store = await load();
    await store.loadLibraryScanned();
    state.writeFile.mockClear();

    await store.patchLibraryScanned({
      removePaths: ['b', 'missing'],
      upsertFiles: [entry('c'), { ...entry('a'), playCount: 7, lastPlayed: 20 }]
    });
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    const statsCall = state.writeFile.mock.calls.find(([path]) =>
      String(path).includes('library-stats')
    );
    expect(statsCall).toBeTruthy();
    expect(JSON.parse(String(statsCall![1]))).toEqual({
      a: { playCount: 7, lastPlayed: 20 }
    });
  });

  it('keeps existing stats when an upserted file has no counter but the sidecar does', async () => {
    state.readFile.mockImplementation(async (path: string) => {
      if (path.endsWith('library-stats.json')) {
        return JSON.stringify({ a: { playCount: 5, lastPlayed: 9 } });
      }
      return JSON.stringify({ files: [entry('a')], folderTypes: {} });
    });
    const store = await load();
    await store.loadLibraryScanned();
    state.writeFile.mockClear();

    await store.patchLibraryScanned({ upsertFiles: [entry('a')] });
    await vi.advanceTimersByTimeAsync(400);
    await flush();

    const paths = state.writeFile.mock.calls.map(([path]) => String(path));
    expect(paths).not.toContain('C:/user/library-stats.json.tmp');
    expect(store.getLibraryScanned().files[0]?.playCount).toBe(0);
  });
});
