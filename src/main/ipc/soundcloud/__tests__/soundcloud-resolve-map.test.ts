import { describe, expect, it, vi } from 'vitest';

vi.mock('../soundcloud-entries', () => ({
  durMs: (seconds?: number) => (seconds ?? 0) * 1000
}));
vi.mock('../soundcloud-client', () => ({
  upgradeArtworkUrl: (url?: string | null) => (url ? `large:${url}` : '')
}));

import { mapScTrackItem } from '../soundcloud-resolve-map';

describe('mapScTrackItem', () => {
  it('maps a complete SoundCloud track', () => {
    expect(
      mapScTrackItem(
        {
          id: 42,
          title: 'Song',
          duration: 90,
          artwork_url: 'https://img/art.jpg',
          permalink_url: 'https://soundcloud.com/u/song',
          user: { permalink: 'u', username: 'User' }
        },
        'target'
      )
    ).toEqual({
      id: '42',
      title: 'Song',
      duration: 90000,
      thumbnail: 'large:https://img/art.jpg',
      channelTitle: 'User',
      channelId: 'u',
      isPlayable: true,
      url: 'https://soundcloud.com/u/song'
    });
  });

  it('falls back to the target for missing fields', () => {
    expect(mapScTrackItem({ id: null }, 'target')).toEqual({
      id: 'target',
      title: '',
      duration: 0,
      thumbnail: '',
      channelTitle: '',
      channelId: '',
      isPlayable: true,
      url: 'target'
    });
  });
});
