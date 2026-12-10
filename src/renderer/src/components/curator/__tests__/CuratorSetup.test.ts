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

import CuratorSetup from '../CuratorSetup.vue';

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

function setup() {
  return mount(CuratorSetup, {
    global: { mocks: { $t: (key: string) => key } }
  });
}

beforeEach(() => {
  h.library = reactive({
    folders: ['C:/music', 'D:/photos'],
    audioTracks: [file('C:/music/a.mp3'), file('C:/music/b.mp3')],
    imageTracks: [file('D:/photos/a.jpg', 'image')]
  });
  h.store = reactive({
    category: 'music',
    selectedFolders: ['C:/music'],
    extraFolders: [] as string[],
    shuffle: true,
    onlyMissingCover: false,
    onlyBlurred: false,
    onlyDuplicates: false,
    permanent: false,
    error: null as string | null,
    toggleFolder: vi.fn((folder: string) => {
      h.store.selectedFolders = h.store.selectedFolders.includes(folder)
        ? h.store.selectedFolders.filter((item: string) => item !== folder)
        : [...h.store.selectedFolders, folder];
    }),
    selectAllFolders: vi.fn(() => {
      h.store.selectedFolders = [...h.library.folders];
    }),
    addFolder: vi.fn(async () => undefined),
    removeExtraFolder: vi.fn(),
    start: vi.fn(async () => undefined)
  });
});

describe('CuratorSetup', () => {
  it('renders categories, folders and counts', () => {
    const wrapper = setup();

    expect(wrapper.text()).toContain('curator.music');
    expect(wrapper.text()).toContain('curator.image');
    expect(wrapper.text()).toContain('music');
    expect(wrapper.text()).toContain('photos');
    expect(wrapper.text()).toContain('2');
  });

  it('switches category', async () => {
    const wrapper = setup();
    const imageButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.image'))!;

    await imageButton.trigger('click');
    expect(h.store.category).toBe('image');

    const musicButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.music'))!;
    await musicButton.trigger('click');
    expect(h.store.category).toBe('music');
  });

  it('toggles folders and selects the whole library', async () => {
    h.store.selectedFolders = [...h.library.folders];
    const wrapper = setup();
    const allButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.wholeLibrary'))!;

    await allButton.trigger('click');
    expect(h.store.selectedFolders).toEqual([]);

    await allButton.trigger('click');
    expect(h.store.selectAllFolders).toHaveBeenCalled();

    const folderButton = wrapper.get('[title="C:/music"]');
    await folderButton.trigger('click');
    expect(h.store.toggleFolder).toHaveBeenCalledWith('C:/music');
  });

  it('falls back to the full path when a folder has no label', () => {
    h.library.folders = ['/'];
    h.store.selectedFolders = ['/'];
    const wrapper = setup();

    expect(wrapper.get('[title="/"]').text()).toContain('/');
  });

  it('shows the empty-library message', () => {
    h.library.folders = [];
    h.store.selectedFolders = [];
    const wrapper = setup();

    expect(wrapper.text()).toContain('curator.noFolders');
  });

  it('adds and removes extra folders', async () => {
    h.store.extraFolders = ['E:/extra'];
    const wrapper = setup();

    expect(wrapper.text()).toContain('E:/extra');
    const add = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.addFolder'))!;
    await add.trigger('click');
    expect(h.store.addFolder).toHaveBeenCalled();

    const remove = wrapper.get('[aria-label="curator.removeFolder"]');
    await remove.trigger('click');
    expect(h.store.removeExtraFolder).toHaveBeenCalledWith('E:/extra');
  });

  it('updates options', async () => {
    const wrapper = setup();
    const checkboxes = wrapper.findAll('input[type="checkbox"]');

    await checkboxes[0].setValue(false);
    expect(h.store.shuffle).toBe(false);

    await checkboxes[1].setValue(true);
    expect(h.store.onlyMissingCover).toBe(true);

    await checkboxes[2].setValue(true);
    expect(h.store.permanent).toBe(true);
  });

  it('shows image analysis options for images', async () => {
    h.store.category = 'image';
    const wrapper = setup();

    expect(wrapper.text()).toContain('curator.onlyBlurred');
    expect(wrapper.text()).toContain('curator.onlyDuplicates');

    const checkboxes = wrapper.findAll('input[type="checkbox"]');
    await checkboxes[1].setValue(true);
    expect(h.store.onlyBlurred).toBe(true);
    await checkboxes[2].setValue(true);
    expect(h.store.onlyDuplicates).toBe(true);
    await checkboxes[3].setValue(true);
    expect(h.store.permanent).toBe(true);
  });

  it('starts and disables the button without folders', async () => {
    const wrapper = setup();
    const start = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.start'))!;
    expect(start.attributes('disabled')).toBeUndefined();

    await start.trigger('click');
    expect(h.store.start).toHaveBeenCalled();

    h.store.selectedFolders = [];
    h.store.extraFolders = [];
    await wrapper.vm.$nextTick();
    expect(start.attributes('disabled')).toBeDefined();
  });

  it('maps setup errors to translated messages', async () => {
    const wrapper = setup();

    h.store.error = 'no-folders';
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('curator.noFolders');

    h.store.error = 'empty';
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('curator.empty');

    h.store.error = 'delete-failed';
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('curator.deleteFailed');

    h.store.error = 'custom error';
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('custom error');
  });
});
