import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import type { MediaFile } from '@renderer/types/media';

const h = vi.hoisted(() => ({
  request: vi.fn(),
  getThumb: vi.fn()
}));

vi.mock('@renderer/composables/useThumbnails', () => ({
  useThumbnails: () => ({ request: h.request, getThumb: h.getThumb })
}));

import CuratorCard from '../CuratorCard.vue';

const CoverStub = {
  name: 'MediaCover',
  props: ['path', 'size', 'autoplay', 'fallback'],
  template: '<div data-testid="cover" />'
};

function file(path: string, overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: path,
    name: path.split('/').pop() ?? path,
    path,
    extension: path.split('.').pop() ?? '',
    mimeType: 'audio/mpeg',
    size: 1,
    type: 'audio',
    addedAt: 0,
    playCount: 0,
    ...overrides
  };
}

function mountCard(item: MediaFile, props: Record<string, unknown> = {}) {
  return mount(CuratorCard, {
    props: { file: item, ...props },
    global: {
      mocks: {
        $t: (key: string, params?: Record<string, unknown>) =>
          params ? `${key}:${JSON.stringify(params)}` : key
      },
      stubs: { MediaCover: CoverStub }
    }
  });
}

beforeEach(() => {
  h.request.mockReset();
  h.getThumb.mockReset();
});

describe('CuratorCard image', () => {
  it('requests and renders the image thumbnail', () => {
    h.getThumb.mockReturnValue('data:image/jpeg;base64,abc');
    const item = file('/photos/a.jpg', { type: 'image', mimeType: 'image/jpeg' });

    const wrapper = mountCard(item, {
      analysis: { path: item.path, sha256: 'a', dhash: 'b', blur: 12.6, width: 10, height: 10 }
    });

    expect(h.request).toHaveBeenCalledWith([item.path]);
    expect(wrapper.get('img').attributes('src')).toBe('data:image/jpeg;base64,abc');
    expect(wrapper.get('h2').text()).toBe('a');
    expect(wrapper.text()).toContain('/photos');
    expect(wrapper.text()).toContain('curator.blurScore');
  });

  it('shows a loading state until a thumbnail exists', () => {
    h.getThumb.mockReturnValue(undefined);
    const wrapper = mountCard(file('/photos/a.jpg', { type: 'image' }));

    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).toContain('curator.loading');
  });

  it('re-requests when the image path changes', async () => {
    h.getThumb.mockReturnValue('data:image/jpeg;base64,abc');
    const wrapper = mountCard(file('/photos/a.jpg', { type: 'image' }));

    await wrapper.setProps({ file: file('/photos/b.jpg', { type: 'image' }) });

    expect(h.request).toHaveBeenCalledWith(['/photos/b.jpg']);
  });
});

describe('CuratorCard audio', () => {
  it('renders the cover, metadata and badges', () => {
    const item = file('/music/song.mp3', {
      metadata: {
        title: 'Song',
        artist: 'Artist',
        album: 'Album',
        year: 2020
      },
      duration: 125,
      hasCover: true,
      hasVideoCover: true
    });

    const wrapper = mountCard(item, { duplicate: true, blurred: true });

    expect(wrapper.findComponent(CoverStub).props('path')).toBe(item.path);
    expect(wrapper.text()).toContain('Song');
    expect(wrapper.text()).toContain('Artist · Album');
    expect(wrapper.text()).toContain('2020');
    expect(wrapper.text()).toContain('curator.videoCover');
    expect(wrapper.text()).toContain('curator.duplicate');
    expect(wrapper.text()).toContain('curator.blurred');
  });

  it('falls back to the file name when metadata is missing', () => {
    const wrapper = mountCard(file('/music/plain.mp3'));

    expect(wrapper.get('h2').text()).toBe('plain');
    expect(wrapper.text()).not.toContain('curator.videoCover');
  });
});
