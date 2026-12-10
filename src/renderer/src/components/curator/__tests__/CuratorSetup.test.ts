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

const FolderNodeStub = {
  name: 'CuratorFolderNode',
  props: {
    folder: { type: String, required: true },
    depth: { type: Number, required: true },
    removable: { type: Boolean, default: false }
  },
  template:
    '<div data-testid="folder" :data-folder="folder" :data-removable="String(removable)">{{ folder }}</div>'
};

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
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { CuratorFolderNode: FolderNodeStub }
    }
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
    extraRoots: [] as string[],
    shuffle: true,
    onlyMissingCover: false,
    onlyBlurred: false,
    onlyDuplicates: false,
    permanent: false,
    error: null as string | null,
    toggleFolder: vi.fn(),
    selectAllFolders: vi.fn(() => {
      h.store.selectedFolders = [...h.library.folders, ...h.store.extraRoots];
    }),
    addFolder: vi.fn(async () => undefined),
    removeExtraRoot: vi.fn(),
    start: vi.fn(async () => undefined)
  });
});

describe('CuratorSetup', () => {
  it('renders categories, options and folder roots', () => {
    const wrapper = setup();
    const text = wrapper.text();

    expect(text).toContain('curator.music');
    expect(text).toContain('curator.image');
    expect(text).toContain('curator.options');
    expect(text).toContain('C:/music');
    expect(text).toContain('D:/photos');
    expect(text.indexOf('curator.options')).toBeLessThan(text.indexOf('curator.folders'));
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

  it('toggles the whole library selection', async () => {
    h.store.selectedFolders = [...h.library.folders];
    const wrapper = setup();
    const allButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.wholeLibrary'))!;

    await allButton.trigger('click');
    expect(h.store.selectedFolders).toEqual([]);

    await allButton.trigger('click');
    expect(h.store.selectAllFolders).toHaveBeenCalled();
  });

  it('shows the empty-library message', () => {
    h.library.folders = [];
    h.store.selectedFolders = [];
    const wrapper = setup();

    expect(wrapper.text()).toContain('curator.noFolders');
  });

  it('renders extra roots as removable nodes and adds folders', async () => {
    h.store.extraRoots = ['E:/extra'];
    h.store.selectedFolders = ['E:/extra'];
    const wrapper = setup();
    const nodes = wrapper.findAll('[data-testid="folder"]');
    const extra = nodes.find((node) => node.attributes('data-folder') === 'E:/extra')!;

    expect(extra.attributes('data-removable')).toBe('true');

    const add = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.addFolder'))!;
    await add.trigger('click');
    expect(h.store.addFolder).toHaveBeenCalled();
  });

  it('updates music options', async () => {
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

  it('starts and disables the button without a selection', async () => {
    const wrapper = setup();
    const start = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.start'))!;
    expect(start.attributes('disabled')).toBeUndefined();

    await start.trigger('click');
    expect(h.store.start).toHaveBeenCalled();

    h.store.selectedFolders = [];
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
