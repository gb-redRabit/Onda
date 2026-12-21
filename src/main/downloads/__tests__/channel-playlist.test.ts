import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadPlaylists: vi.fn(),
  savePlaylists: vi.fn(),
  broadcast: vi.fn(),
  warn: vi.fn(),
  uuid: vi.fn(() => 'uuid-1')
}));

vi.mock('crypto', () => ({ randomUUID: mocks.uuid }));
vi.mock('../../ipc/library/playlist-store', () => ({
  loadPlaylists: mocks.loadPlaylists,
  savePlaylists: mocks.savePlaylists
}));
vi.mock('../../utils/broadcast', () => ({ broadcastToAllWindows: mocks.broadcast }));
vi.mock('../../../shared/logger', () => ({
  logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn() }
}));

import { addToChannelPlaylist } from '../channel-playlist';

const file = {
  id: 'track-1',
  name: 'Song',
  path: 'D:/Music/song.mp3',
  extension: 'mp3',
  mimeType: 'audio/mpeg',
  size: 1,
  type: 'audio',
  addedAt: 0,
  playCount: 0
};

function playlist(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pl-1',
    name: 'Channel A',
    tracks: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-13T10:00:00Z'));
  mocks.loadPlaylists.mockReset().mockResolvedValue([]);
  mocks.savePlaylists.mockReset().mockResolvedValue(undefined);
  mocks.broadcast.mockClear();
  mocks.warn.mockClear();
  mocks.uuid.mockClear();
});

describe('addToChannelPlaylist', () => {
  it('creates a playlist for the channel when none exists', async () => {
    await addToChannelPlaylist('Channel A', file as never);

    expect(mocks.uuid).toHaveBeenCalledTimes(1);
    expect(mocks.savePlaylists).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'playlist-uuid-1',
        name: 'Channel A',
        tracks: [file],
        createdAt: Date.now(),
        updatedAt: Date.now()
      })
    ]);
    expect(mocks.broadcast).toHaveBeenCalledWith('library:updated', {});
  });

  it('appends to an existing channel playlist', async () => {
    const existing = playlist({ updatedAt: 1 });
    mocks.loadPlaylists.mockResolvedValue([existing]);

    await addToChannelPlaylist('Channel A', file as never);

    expect(existing.tracks).toEqual([file]);
    expect(existing.updatedAt).toBe(Date.now());
    expect(mocks.savePlaylists).toHaveBeenCalledWith([existing]);
    expect(mocks.broadcast).toHaveBeenCalledTimes(1);
  });

  it('deduplicates by file path without writing', async () => {
    const existing = playlist({ tracks: [file], updatedAt: 5 });
    mocks.loadPlaylists.mockResolvedValue([existing]);

    await addToChannelPlaylist('Channel A', file as never);

    expect(existing.updatedAt).toBe(5);
    expect(mocks.savePlaylists).not.toHaveBeenCalled();
    expect(mocks.broadcast).not.toHaveBeenCalled();
  });

  it('drops invalid playlist entries from the loaded payload', async () => {
    mocks.loadPlaylists.mockResolvedValue([
      null,
      { id: 'no-name', tracks: [] },
      { id: 'no-tracks', name: 'X' },
      playlist({ id: 'valid', name: 'Other', tracks: [] })
    ]);

    await addToChannelPlaylist('Channel A', file as never);

    expect(mocks.savePlaylists).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'valid' }),
      expect.objectContaining({ name: 'Channel A' })
    ]);
  });

  it('ignores a non-array playlist value', async () => {
    mocks.loadPlaylists.mockResolvedValue({ nope: true });

    await addToChannelPlaylist('Channel A', file as never);

    expect(mocks.savePlaylists).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Channel A' })
    ]);
  });

  it('logs store failures and does not throw', async () => {
    const error = new Error('store down');
    mocks.loadPlaylists.mockRejectedValue(error);

    await expect(addToChannelPlaylist('Channel A', file as never)).resolves.toBeUndefined();

    expect(mocks.warn).toHaveBeenCalledWith('library', 'addToChannelPlaylist failed', error);
    expect(mocks.savePlaylists).not.toHaveBeenCalled();
  });
});
