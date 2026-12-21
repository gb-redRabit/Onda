import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  readFile: vi.fn(),
  mkdir: vi.fn(),
  writeFile: vi.fn(),
  rename: vi.fn(),
  getStore: vi.fn(),
  warn: vi.fn(),
  info: vi.fn()
}));

vi.mock('electron', () => ({ app: { getPath: () => 'C:/user' } }));
vi.mock('fs/promises', () => ({
  readFile: state.readFile,
  mkdir: state.mkdir,
  writeFile: state.writeFile,
  rename: state.rename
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
  return import('../playlist-store');
}

const list = [{ id: 'p1', name: 'List', tracks: [], createdAt: 1, updatedAt: 1 }];

beforeEach(() => {
  state.readFile.mockReset();
  state.mkdir.mockReset();
  state.writeFile.mockReset();
  state.rename.mockReset();
  state.getStore.mockReset();
  state.warn.mockReset();
  state.info.mockReset();
  state.readFile.mockRejectedValue(new Error('ENOENT'));
  state.mkdir.mockResolvedValue(undefined);
  state.writeFile.mockResolvedValue(undefined);
  state.rename.mockResolvedValue(undefined);
  state.getStore.mockResolvedValue({ get: () => null, delete: vi.fn() });
});

describe('loadPlaylists', () => {
  it('loads and caches playlists.json', async () => {
    state.readFile.mockResolvedValueOnce(JSON.stringify(list));
    const store = await load();

    const first = await store.loadPlaylists();
    const second = await store.loadPlaylists();

    expect(first).toEqual(list);
    expect(second).toBe(first);
    expect(state.readFile).toHaveBeenCalledTimes(1);
    expect(state.readFile).toHaveBeenCalledWith('C:/user/playlists.json', 'utf-8');
  });

  it('migrates playlists from the legacy electron-store key once', async () => {
    const deleteKey = vi.fn();
    state.getStore.mockResolvedValue({ get: () => list, delete: deleteKey });
    const store = await load();

    const data = await store.loadPlaylists();

    expect(data).toEqual(list);
    expect(state.writeFile).toHaveBeenCalledWith(
      'C:/user/playlists.json.tmp',
      JSON.stringify(list),
      'utf-8'
    );
    expect(state.rename).toHaveBeenCalledWith(
      'C:/user/playlists.json.tmp',
      'C:/user/playlists.json'
    );
    expect(deleteKey).toHaveBeenCalledWith('playlists');
    expect(state.info).toHaveBeenCalledWith(
      'library',
      expect.stringContaining('migrated playlists')
    );
  });

  it('drops an invalid legacy value', async () => {
    const deleteKey = vi.fn();
    state.getStore.mockResolvedValue({ get: () => [{ name: 'broken' }], delete: deleteKey });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(deleteKey).toHaveBeenCalledWith('playlists');
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it('keeps the legacy value when migrating fails to write', async () => {
    const deleteKey = vi.fn();
    state.writeFile.mockRejectedValueOnce(new Error('disk full'));
    state.getStore.mockResolvedValue({ get: () => list, delete: deleteKey });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual(list);
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'failed to migrate playlists to playlists.json',
      expect.any(Error)
    );
    expect(deleteKey).not.toHaveBeenCalled();
  });

  it('cleans an empty legacy key without writing', async () => {
    const deleteKey = vi.fn();
    state.getStore.mockResolvedValue({ get: () => [], delete: deleteKey });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(deleteKey).toHaveBeenCalledWith('playlists');
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it('falls back to empty when the store is unavailable', async () => {
    state.getStore.mockRejectedValue(new Error('no store'));
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
  });

  it('quarantines a corrupt file and logs a warning', async () => {
    state.readFile.mockResolvedValueOnce('{not json');
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(state.rename).toHaveBeenCalledWith(
      'C:/user/playlists.json',
      expect.stringMatching(/^C:\/user\/playlists\.json\.corrupt-\d+$/)
    );
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'playlists.json is corrupt — moving it aside',
      expect.any(Error)
    );
  });

  it('quarantines a file with an unexpected shape', async () => {
    state.readFile.mockResolvedValueOnce(JSON.stringify({ nope: true }));
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'playlists.json has unexpected shape — moving it aside'
    );
  });

  it('tolerates a failed quarantine rename', async () => {
    state.readFile.mockResolvedValueOnce('not json');
    state.rename.mockRejectedValueOnce(new Error('EBUSY'));
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
  });
});

describe('concurrent loading', () => {
  it('deduplicates concurrent loadPlaylists calls', async () => {
    let resolveRead!: (value: string) => void;
    state.readFile.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveRead = resolve;
      })
    );
    const store = await load();

    const first = store.loadPlaylists();
    const second = store.loadPlaylists();
    expect(state.readFile).toHaveBeenCalledTimes(1);
    resolveRead(JSON.stringify(list));

    await expect(first).resolves.toEqual(list);
    await expect(second).resolves.toEqual(list);
  });
});

describe('savePlaylists', () => {
  it('writes atomically and updates the cache', async () => {
    const store = await load();

    await store.savePlaylists(list);

    expect(state.writeFile).toHaveBeenCalledWith(
      'C:/user/playlists.json.tmp',
      JSON.stringify(list),
      'utf-8'
    );
    expect(state.rename).toHaveBeenCalledWith(
      'C:/user/playlists.json.tmp',
      'C:/user/playlists.json'
    );
    await expect(store.loadPlaylists()).resolves.toBe(list);
    expect(state.readFile).not.toHaveBeenCalled();
  });

  it('coalesces writes requested while one is in flight', async () => {
    let releaseFirst!: () => void;
    let calls = 0;
    state.writeFile.mockImplementation(() => {
      calls += 1;
      if (calls === 1) return new Promise<void>((resolve) => (releaseFirst = resolve));
      return Promise.resolve();
    });
    const store = await load();
    const second = [{ ...list[0], name: 'Second' }];

    const firstPromise = store.savePlaylists(list);
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const secondPromise = store.savePlaylists(second);
    releaseFirst();
    await Promise.all([firstPromise, secondPromise]);

    expect(state.writeFile).toHaveBeenCalledTimes(2);
    expect(JSON.parse(state.writeFile.mock.calls[1][1] as string)).toEqual(second);
  });

  it('flushPlaylists waits for an active write', async () => {
    let release!: () => void;
    state.writeFile.mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve))
    );
    const store = await load();
    const saving = store.savePlaylists(list);
    for (let i = 0; i < 6; i++) await Promise.resolve();

    let flushed = false;
    const flushing = store.flushPlaylists().then(() => {
      flushed = true;
    });
    await Promise.resolve();
    expect(flushed).toBe(false);
    release();
    await Promise.all([saving, flushing]);
    expect(flushed).toBe(true);

    await expect(store.flushPlaylists()).resolves.toBeUndefined();
  });

  it('rejects invalid playlist arrays', async () => {
    const store = await load();
    expect(store.isValidPlaylistArray([{ id: 1 }])).toBe(false);
    expect(store.isValidPlaylistArray(null)).toBe(false);
    expect(store.isValidPlaylistArray(list)).toBe(true);
  });
});
