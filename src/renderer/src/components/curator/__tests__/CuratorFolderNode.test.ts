import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import type { MediaFile } from '@renderer/types/media';

const h = vi.hoisted(() => ({
  library: null as any,
  store: null as any
}));

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key })
}));
vi.mock('@renderer/stores/library', () => ({ useLibraryStore: () => h.library }));
vi.mock('@renderer/stores/curator', () => ({ useCuratorStore: () => h.store }));

import CuratorFolderNode from '../CuratorFolderNode.vue';

function file(path: string, type: MediaFile['type'] = 'audio'): MediaFile {
  return {
    id: path,
    name: path.split('/').pop() ?? path,
    path,
    extension: 'mp3',
    mimeType: 'audio/mpeg',
    size: 1,
    type,
    addedAt: 0,
    playCount: 0
  };
}

function mountNode(folder = 'C:/music', props: Record<string, unknown> = {}) {
  return mount(CuratorFolderNode, {
    props: { folder, depth: 0, ...props },
    global: { mocks: { $t: (key: string) => key } }
  });
}

beforeEach(() => {
  h.library = reactive({
    folders: ['C:/music'],
    audioTracks: [file('C:/music/a.mp3'), file('C:/music/rock/b.mp3')],
    imageTracks: [file('C:/music/cover.jpg', 'image')]
  });
  h.store = reactive({
    category: 'music',
    selectedFolders: ['C:/music'],
    expandedFolders: {} as Record<string, boolean>,
    subfolders: {} as Record<string, string[]>,
    loadingFolders: {} as Record<string, boolean>,
    toggleFolder: vi.fn((folder: string) => {
      h.store.selectedFolders = h.store.selectedFolders.includes(folder)
        ? h.store.selectedFolders.filter((item: string) => item !== folder)
        : [...h.store.selectedFolders, folder];
    }),
    toggleExpand: vi.fn((folder: string) => {
      h.store.expandedFolders = {
        ...h.store.expandedFolders,
        [folder]: !h.store.expandedFolders[folder]
      };
    }),
    loadSubfolders: vi.fn(async () => undefined),
    removeExtraRoot: vi.fn()
  });
});

describe('CuratorFolderNode', () => {
  it('renders the label, library count and selection state', () => {
    const wrapper = mountNode();

    expect(wrapper.text()).toContain('music');
    expect(wrapper.text()).toContain('2');
    expect(wrapper.get('[role="checkbox"]').attributes('aria-checked')).toBe('true');
  });

  it('toggles folder selection', async () => {
    const wrapper = mountNode();

    await wrapper.get('[role="checkbox"]').trigger('click');

    expect(h.store.toggleFolder).toHaveBeenCalledWith('C:/music');
    expect(h.store.selectedFolders).toEqual([]);
  });

  it('expands and loads subfolders', async () => {
    const wrapper = mountNode();
    const expand = wrapper.get('[aria-label="curator.expandFolder"]');

    await expand.trigger('click');

    expect(h.store.toggleExpand).toHaveBeenCalledWith('C:/music');
    expect(wrapper.get('[aria-label="curator.collapseFolder"]').attributes('aria-expanded')).toBe(
      'true'
    );
  });

  it('renders children and marks a parent as mixed', () => {
    h.store.selectedFolders = ['C:/music/rock'];
    h.store.expandedFolders = { 'C:/music': true };
    h.store.subfolders = { 'C:/music': ['C:/music/rock'] };
    const wrapper = mountNode();

    expect(wrapper.get('[role="checkbox"]').attributes('aria-checked')).toBe('mixed');
    expect(wrapper.text()).toContain('rock');
  });

  it('shows a spinner while loading', () => {
    h.store.expandedFolders = { 'C:/music': true };
    h.store.loadingFolders = { 'C:/music': true };
    const wrapper = mountNode();

    expect(wrapper.find('.animate-spin').exists()).toBe(true);
  });

  it('shows an empty message for a loaded folder without children', () => {
    h.store.expandedFolders = { 'C:/music': true };
    h.store.subfolders = { 'C:/music': [] };
    const wrapper = mountNode();

    expect(wrapper.text()).toContain('curator.noSubfolders');
  });

  it('removes only removable roots', async () => {
    const wrapper = mountNode('E:/extra', { removable: true });

    expect(wrapper.text()).not.toContain('2');
    await wrapper.get('[aria-label="curator.removeRoot"]').trigger('click');
    expect(h.store.removeExtraRoot).toHaveBeenCalledWith('E:/extra');
  });

  it('uses image counts for the image category', () => {
    h.store.category = 'image';
    const wrapper = mountNode();

    expect(wrapper.text()).toContain('1');
  });

  it('falls back to the full path when there is no label', () => {
    const wrapper = mountNode('/');

    expect(wrapper.text()).toContain('/');
  });
});
