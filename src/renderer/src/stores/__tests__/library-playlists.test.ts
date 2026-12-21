import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLibraryPlaylists } from '../library-playlists';
import type { MediaFile } from '@renderer/types/media';

// Playlist mutations are optimistic; saves collapse bursts into one debounced
// IPC write of only the changed playlist, while explicit saves cancel a pending timer.

const invoke = vi.fn();

function track(path: string): MediaFile {
  return { id: path, path, name: path, type: 'audio' } as MediaFile;
}

beforeEach(() => {
  vi.useFakeTimers();
  invoke.mockReset().mockResolvedValue(undefined);
  (window as unknown as { api: unknown }).api = { invoke };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createPlaylist', () => {
  it('creates a playlist with a generated id and saves it after debounce', async () => {
    const store = useLibraryPlaylists();

    const playlist = store.createPlaylist('Road trip', 'driving');

    expect(playlist.id).toMatch(/^playlist-/);
    expect(playlist).toMatchObject({
      name: 'Road trip',
      description: 'driving',
      tracks: []
    });
    expect(store.playlists.value).toEqual([playlist]);

    await vi.advanceTimersByTimeAsync(500);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(
      'playlist:saveOne',
      expect.objectContaining({
        id: playlist.id,
        name: 'Road trip',
        description: 'driving',
        tracks: []
      })
    );
  });

  it('resets the debounce window and saves each new playlist once', async () => {
    const store = useLibraryPlaylists();
    const a = store.createPlaylist('A');

    await vi.advanceTimersByTimeAsync(300);
    const b = store.createPlaylist('B');
    await vi.advanceTimersByTimeAsync(300);
    expect(invoke).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(200);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke.mock.calls.map(([channel, payload]) => [channel, payload.id])).toEqual([
      ['playlist:saveOne', a.id],
      ['playlist:saveOne', b.id]
    ]);
  });
});

describe('createPlaylistFromTracks', () => {
  it('creates a named playlist with unique tracks in order', () => {
    const store = useLibraryPlaylists();
    const a = track('/a.mp3');
    const b = track('/b.mp3');

    const playlist = store.createPlaylistFromTracks('Album', [a, b, a]);

    expect(playlist.name).toBe('Album');
    expect(playlist.tracks.map((t) => t.path)).toEqual(['/a.mp3', '/b.mp3']);
    expect(store.playlists.value).toEqual([playlist]);
  });
});

describe('playlist mutations', () => {
  it('adds unique tracks and bumps updatedAt', () => {
    const store = useLibraryPlaylists();
    const playlist = store.createPlaylist('P');
    const originalUpdatedAt = playlist.updatedAt;

    store.addToPlaylist(playlist.id, track('/a.mp3'));
    store.addToPlaylist(playlist.id, track('/a.mp3'));

    expect(playlist.tracks.map((t) => t.path)).toEqual(['/a.mp3']);
    expect(playlist.updatedAt).toBeGreaterThanOrEqual(originalUpdatedAt);
  });

  it('ignores operations for unknown playlists', () => {
    const store = useLibraryPlaylists();

    expect(() => store.addToPlaylist('missing', track('/a.mp3'))).not.toThrow();
    expect(() => store.removeFromPlaylist('missing', '/a.mp3')).not.toThrow();
    expect(() => store.reorderPlaylistTrack('missing', 0, 1)).not.toThrow();
    expect(() => store.renamePlaylist('missing', 'X')).not.toThrow();
    store.deletePlaylist('missing');
    expect(store.playlists.value).toEqual([]);
  });

  it('removes a track by path', () => {
    const store = useLibraryPlaylists();
    const playlist = store.createPlaylist('P');
    store.addToPlaylist(playlist.id, track('/a.mp3'));
    store.addToPlaylist(playlist.id, track('/b.mp3'));

    store.removeFromPlaylist(playlist.id, '/a.mp3');

    expect(playlist.tracks.map((t) => t.path)).toEqual(['/b.mp3']);
  });

  it('reorders tracks only for valid, distinct indices', () => {
    const store = useLibraryPlaylists();
    const playlist = store.createPlaylist('P');
    for (const path of ['/a', '/b', '/c']) store.addToPlaylist(playlist.id, track(path));

    store.reorderPlaylistTrack(playlist.id, -1, 0);
    store.reorderPlaylistTrack(playlist.id, 0, 9);
    store.reorderPlaylistTrack(playlist.id, 1, 1);
    expect(playlist.tracks.map((t) => t.path)).toEqual(['/a', '/b', '/c']);

    store.reorderPlaylistTrack(playlist.id, 2, 0);
    expect(playlist.tracks.map((t) => t.path)).toEqual(['/c', '/a', '/b']);
  });

  it('renames with a trimmed, non-empty and changed value', () => {
    const store = useLibraryPlaylists();
    const playlist = store.createPlaylist('Old');

    store.renamePlaylist(playlist.id, '   ');
    expect(playlist.name).toBe('Old');

    store.renamePlaylist(playlist.id, ' Old ');
    expect(playlist.name).toBe('Old');

    store.renamePlaylist(playlist.id, '  New name  ');
    expect(playlist.name).toBe('New name');
  });

  it('deletes a playlist', () => {
    const store = useLibraryPlaylists();
    const first = store.createPlaylist('A');
    store.createPlaylist('B');

    store.deletePlaylist(first.id);

    expect(store.playlists.value.map((p) => p.name)).toEqual(['B']);
  });
});

describe('incremental persistence', () => {
  it('saves only the changed playlist after a mutation', async () => {
    const store = useLibraryPlaylists();
    const a = store.createPlaylist('A');
    store.createPlaylist('B');
    await vi.advanceTimersByTimeAsync(500);
    invoke.mockClear();

    store.addToPlaylist(a.id, track('/a.mp3'));
    await vi.advanceTimersByTimeAsync(500);

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(
      'playlist:saveOne',
      expect.objectContaining({
        id: a.id,
        tracks: [expect.objectContaining({ path: '/a.mp3' })]
      })
    );
  });

  it('sends delete for removed playlists and skips saving them', async () => {
    const store = useLibraryPlaylists();
    const a = store.createPlaylist('A');
    await vi.advanceTimersByTimeAsync(500);
    invoke.mockClear();

    store.addToPlaylist(a.id, track('/a.mp3'));
    store.deletePlaylist(a.id);
    await vi.advanceTimersByTimeAsync(500);

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('playlist:delete', a.id);
  });

  it('deletes a playlist created before its first save', async () => {
    const store = useLibraryPlaylists();
    const a = store.createPlaylist('A');
    store.deletePlaylist(a.id);
    await vi.advanceTimersByTimeAsync(500);

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('playlist:delete', a.id);
  });

  it('skips dirty ids that disappeared from the list before flush', async () => {
    const store = useLibraryPlaylists();
    store.createPlaylist('A');
    store.playlists.value = [];
    await vi.advanceTimersByTimeAsync(500);

    expect(invoke).not.toHaveBeenCalled();
  });

  it('swallows per-playlist IPC failures and continues with the next change', async () => {
    const store = useLibraryPlaylists();
    const a = store.createPlaylist('A');
    const b = store.createPlaylist('B');
    invoke.mockRejectedValueOnce(new Error('disk full'));
    await vi.advanceTimersByTimeAsync(500);

    expect(invoke.mock.calls.map(([channel, payload]) => [channel, payload.id])).toEqual([
      ['playlist:saveOne', a.id],
      ['playlist:saveOne', b.id]
    ]);

    invoke.mockRejectedValueOnce(new Error('disk full'));
    store.deletePlaylist(a.id);
    await vi.advanceTimersByTimeAsync(500);
    expect(invoke).toHaveBeenLastCalledWith('playlist:delete', a.id);
  });
});

describe('savePlaylists', () => {
  it('cancels a pending debounce and saves immediately', async () => {
    const store = useLibraryPlaylists();
    store.createPlaylist('P');

    await store.savePlaylists();

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0]![0]).toBe('playlist:saveAll');
    expect(invoke.mock.calls[0]![1]).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('swallows IPC failures', async () => {
    invoke.mockRejectedValueOnce(new Error('disk full'));
    const store = useLibraryPlaylists();
    store.createPlaylist('P');

    await expect(store.savePlaylists()).resolves.toBeUndefined();
  });
});
