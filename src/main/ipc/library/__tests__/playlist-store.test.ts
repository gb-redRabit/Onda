import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import type { Playlist } from '../../../../shared/types/media';

const state = vi.hoisted(() => ({
  readFile: vi.fn(),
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
  return import('../playlist-store');
}

function playlist(id: string, name = id, tracks: unknown[] = []): Playlist {
  return {
    id,
    name,
    tracks: tracks as Playlist['tracks'],
    createdAt: 1,
    updatedAt: 1
  };
}

const INDEX = 'C:/user/playlists-index.json';
const LEGACY = 'C:/user/playlists.json';

function fileFor(id: string): string {
  const hash = createHash('sha256').update(id).digest('hex');
  return `C:/user/playlists/${hash}.json`;
}

function tempFor(path: string): string {
  return `${path}.tmp`;
}

function setDisk(files: Record<string, string>): void {
  state.readFile.mockImplementation(async (path: string) => {
    if (Object.prototype.hasOwnProperty.call(files, path)) return files[path];
    const error = new Error('ENOENT') as NodeJS.ErrnoException;
    error.code = 'ENOENT';
    throw error;
  });
}

function diskPlaylists(list: Playlist[]): Record<string, string> {
  const files: Record<string, string> = {
    [INDEX]: JSON.stringify(list.map((item) => item.id))
  };
  for (const item of list) files[fileFor(item.id)] = JSON.stringify(item);
  return files;
}

function writtenPaths(): string[] {
  return state.writeFile.mock.calls.map(([path]) => String(path));
}

beforeEach(() => {
  state.readFile.mockReset().mockRejectedValue(new Error('ENOENT'));
  state.mkdir.mockReset().mockResolvedValue(undefined);
  state.writeFile.mockReset().mockResolvedValue(undefined);
  state.rename.mockReset().mockResolvedValue(undefined);
  state.unlink.mockReset().mockResolvedValue(undefined);
  state.getStore.mockReset().mockResolvedValue({ get: () => null, delete: vi.fn() });
  state.warn.mockReset();
  state.info.mockReset();
});

describe('loadPlaylists', () => {
  it('reads the index and playlist files, then caches the result', async () => {
    const p1 = playlist('p1', 'One');
    const p2 = playlist('p2', 'Two');
    const files = diskPlaylists([p1, p2]);
    files[fileFor('bad')] = JSON.stringify(playlist('other'));
    files[INDEX] = JSON.stringify(['p1', 'bad', 'p2']);
    setDisk(files);
    const store = await load();

    const first = await store.loadPlaylists();
    expect(first).toEqual([p1, p2]);
    expect(await store.loadPlaylists()).toBe(first);
    expect(state.readFile).toHaveBeenCalledWith(INDEX, 'utf-8');
  });

  it('deduplicates concurrent loads', async () => {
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
    resolveRead('[]');

    await expect(first).resolves.toEqual([]);
    await expect(second).resolves.toEqual([]);
  });

  it('quarantines a corrupt index and falls back to empty data', async () => {
    setDisk({ [INDEX]: '{not json' });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'playlists-index.json is corrupt — moving it aside'
    );
    expect(state.rename).toHaveBeenCalledWith(
      INDEX,
      expect.stringMatching(/^C:\/user\/playlists-index\.json\.corrupt-\d+$/)
    );
  });

  it('quarantines an index with an unexpected shape', async () => {
    setDisk({ [INDEX]: JSON.stringify(['ok', 2]) });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(state.warn).toHaveBeenCalled();
  });

  it('tolerates a failed quarantine rename', async () => {
    state.rename.mockRejectedValueOnce(new Error('EBUSY'));
    setDisk({ [INDEX]: '{not json' });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
  });

  it('migrates the previous playlists.json file', async () => {
    const list = [playlist('p1')];
    setDisk({ [LEGACY]: JSON.stringify(list) });
    const store = await load();

    const result = await store.loadPlaylists();

    expect(result).toEqual(list);
    expect(writtenPaths()).toContain(tempFor(fileFor('p1')));
    expect(writtenPaths()).toContain(tempFor(INDEX));
    expect(state.unlink).toHaveBeenCalledWith(LEGACY);
    expect(state.info).toHaveBeenCalledWith(
      'library',
      expect.stringContaining('migrated playlists from playlists.json')
    );
  });

  it('quarantines a corrupt playlists.json file', async () => {
    setDisk({ [LEGACY]: '{not json' });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'playlists.json is corrupt — moving it aside'
    );
    expect(state.rename).toHaveBeenCalledWith(
      LEGACY,
      expect.stringMatching(/^C:\/user\/playlists\.json\.corrupt-\d+$/)
    );
  });

  it('keeps the legacy file when migration fails to write', async () => {
    const list = [playlist('p1')];
    setDisk({ [LEGACY]: JSON.stringify(list) });
    state.writeFile.mockRejectedValueOnce(new Error('disk full'));
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual(list);
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'failed to migrate playlists.json',
      expect.any(Error)
    );
    expect(state.unlink).not.toHaveBeenCalledWith(LEGACY);
  });

  it('migrates the legacy electron-store key once', async () => {
    const list = [playlist('p1')];
    const deleteKey = vi.fn();
    state.getStore.mockResolvedValue({ get: () => list, delete: deleteKey });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual(list);
    expect(writtenPaths()).toContain(tempFor(fileFor('p1')));
    expect(writtenPaths()).toContain(tempFor(INDEX));
    expect(deleteKey).toHaveBeenCalledWith('playlists');
    expect(state.info).toHaveBeenCalledWith(
      'library',
      expect.stringContaining('migrated playlists from electron-store')
    );
  });

  it('drops an invalid legacy store value', async () => {
    const deleteKey = vi.fn();
    state.getStore.mockResolvedValue({ get: () => [{ name: 'broken' }], delete: deleteKey });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(deleteKey).toHaveBeenCalledWith('playlists');
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it('cleans an empty legacy store key without writing', async () => {
    const deleteKey = vi.fn();
    state.getStore.mockResolvedValue({ get: () => [], delete: deleteKey });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
    expect(deleteKey).toHaveBeenCalledWith('playlists');
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it('keeps the legacy store value when file migration fails', async () => {
    const list = [playlist('p1')];
    const deleteKey = vi.fn();
    state.writeFile.mockRejectedValueOnce(new Error('disk full'));
    state.getStore.mockResolvedValue({ get: () => list, delete: deleteKey });
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual(list);
    expect(state.warn).toHaveBeenCalledWith(
      'library',
      'failed to migrate playlists from electron-store',
      expect.any(Error)
    );
    expect(deleteKey).not.toHaveBeenCalled();
  });

  it('returns empty when the store is unavailable', async () => {
    state.getStore.mockRejectedValue(new Error('no store'));
    const store = await load();

    await expect(store.loadPlaylists()).resolves.toEqual([]);
  });
});

describe('savePlaylist', () => {
  it('writes a new playlist file and appends it to the index', async () => {
    const store = await load();
    const item = playlist('p1', 'New');

    await store.savePlaylist(item);

    expect(writtenPaths()).toEqual([tempFor(fileFor('p1')), tempFor(INDEX)]);
    expect(state.rename).toHaveBeenCalledWith(tempFor(fileFor('p1')), fileFor('p1'));
    expect(state.rename).toHaveBeenCalledWith(tempFor(INDEX), INDEX);
    expect(JSON.parse(String(state.writeFile.mock.calls[1][1]))).toEqual(['p1']);
    await expect(store.loadPlaylists()).resolves.toEqual([item]);
  });

  it('writes only the playlist file for an existing playlist', async () => {
    const existing = playlist('p1', 'Old');
    setDisk(diskPlaylists([existing]));
    const store = await load();
    await store.loadPlaylists();
    state.writeFile.mockClear();

    const updated = playlist('p1', 'New');
    await store.savePlaylist(updated);

    expect(writtenPaths()).toEqual([tempFor(fileFor('p1'))]);
    await expect(store.loadPlaylists()).resolves.toEqual([updated]);
  });

  it('loads the existing store before saving when needed', async () => {
    setDisk(diskPlaylists([playlist('p1')]));
    const store = await load();

    await store.savePlaylist(playlist('p2'));

    expect(JSON.parse(String(state.writeFile.mock.calls[1][1]))).toEqual(['p1', 'p2']);
  });

  it('rejects invalid playlists', async () => {
    const store = await load();
    await expect(store.savePlaylist({ id: '' } as never)).rejects.toThrow('Invalid playlist');
  });

  it('propagates write failures and keeps the queue usable', async () => {
    const store = await load();
    state.writeFile.mockRejectedValueOnce(new Error('disk full'));
    await expect(store.savePlaylist(playlist('p1'))).rejects.toThrow('disk full');

    await expect(store.savePlaylist(playlist('p1'))).resolves.toBeUndefined();
  });
});

describe('savePlaylists (full)', () => {
  it('writes all playlists, replaces the index and removes stale files', async () => {
    setDisk({ [INDEX]: JSON.stringify([]) });
    const store = await load();
    await store.loadPlaylists();
    state.writeFile.mockClear();
    state.unlink.mockClear();

    const p1 = playlist('p1');
    const p2 = playlist('p2');
    await store.savePlaylists([p1, p2]);

    expect(writtenPaths()).toEqual([
      tempFor(fileFor('p1')),
      tempFor(fileFor('p2')),
      tempFor(INDEX)
    ]);
    expect(JSON.parse(String(state.writeFile.mock.calls[2][1]))).toEqual(['p1', 'p2']);

    state.writeFile.mockClear();
    state.unlink.mockClear();
    await store.savePlaylists([p2]);
    expect(state.unlink).toHaveBeenCalledWith(fileFor('p1'));
    expect(JSON.parse(String(state.writeFile.mock.calls[1][1]))).toEqual(['p2']);
  });

  it('rejects invalid arrays', async () => {
    const store = await load();
    await expect(store.savePlaylists([{ id: 1 }] as never)).rejects.toThrow('Invalid playlists');
  });

  it('loads the store first when saving a full list before load', async () => {
    setDisk(diskPlaylists([playlist('p1')]));
    const store = await load();

    await store.savePlaylists([playlist('p2')]);

    expect(state.unlink).toHaveBeenCalledWith(fileFor('p1'));
  });
});

describe('deletePlaylist', () => {
  it('removes the playlist file and updates the index', async () => {
    const p1 = playlist('p1');
    const p2 = playlist('p2');
    setDisk(diskPlaylists([p1, p2]));
    const store = await load();
    await store.loadPlaylists();
    state.writeFile.mockClear();
    state.unlink.mockClear();

    await store.deletePlaylist('p1');

    expect(state.unlink).toHaveBeenCalledWith(fileFor('p1'));
    expect(JSON.parse(String(state.writeFile.mock.calls[0][1]))).toEqual(['p2']);
    await expect(store.loadPlaylists()).resolves.toEqual([p2]);
  });

  it('ignores unknown playlists', async () => {
    const store = await load();
    await store.deletePlaylist('missing');
    expect(state.unlink).not.toHaveBeenCalled();
    expect(state.writeFile).not.toHaveBeenCalled();
  });

  it('loads the store first when deleting before load', async () => {
    setDisk(diskPlaylists([playlist('p1')]));
    const store = await load();

    await store.deletePlaylist('p1');

    expect(state.unlink).toHaveBeenCalledWith(fileFor('p1'));
  });
});

describe('flushPlaylists and validation', () => {
  it('waits for queued writes', async () => {
    const store = await load();
    let release!: () => void;
    state.writeFile.mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve))
    );
    const saving = store.savePlaylist(playlist('p1'));
    await vi.waitFor(() => expect(state.writeFile).toHaveBeenCalled());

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

  it('validates playlist shapes', async () => {
    const store = await load();
    expect(store.isValidPlaylist(playlist('p1'))).toBe(true);
    expect(store.isValidPlaylist(null)).toBe(false);
    expect(store.isValidPlaylist({ id: '', name: 'x', tracks: [] })).toBe(false);
    expect(store.isValidPlaylistArray([playlist('p1')])).toBe(true);
    expect(store.isValidPlaylistArray([{ id: 1 }])).toBe(false);
  });
});
