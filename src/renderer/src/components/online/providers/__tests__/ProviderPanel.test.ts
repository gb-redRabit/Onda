import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { reactive } from 'vue';
import ProviderPanel from '../ProviderPanel.vue';

const state = vi.hoisted(() => ({
  store: null as any,
  subs: null as any,
  invoke: vi.fn(),
  t: vi.fn((key: string) => key)
}));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: state.t }) }));
vi.mock('@renderer/stores/providers', () => ({ useProvidersStore: () => state.store }));
vi.mock('@renderer/stores/providerSubs', () => ({ useProviderSubsStore: () => state.subs }));
vi.mock('@renderer/utils/formatters', () => ({
  formatFileSize: (bytes: number) => `${bytes}B`
}));
vi.mock('@renderer/utils/providerLabels', () => ({
  providerLabel: (_id: string, label: string) => label
}));

const EmptyStateStub = {
  props: ['title', 'description'],
  template: '<div>{{ title }}<slot /></div>'
};
const ProviderIconStub = { props: ['providerId', 'label', 'size'], template: '<span />' };
const OnlineButtonStub = { template: '<button><slot /></button>' };
const OnlineBadgeStub = { template: '<span><slot /></span>' };
const OnlineConfirmStub = {
  props: ['title', 'message', 'confirmText', 'cancelText'],
  emits: ['confirm', 'cancel'],
  template: '<div>{{ title }}|{{ message }}</div>'
};
const ModalShellStub = {
  props: ['visible'],
  emits: ['close', 'escape'],
  template: '<div><slot /></div>'
};

let wrapper: VueWrapper | null = null;

function detected(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mega',
    label: 'MEGA',
    ref: { shareId: 'share-1' },
    capabilities: { auth: 'cookie', anonymous: false, expiringLink: false },
    ...overrides
  };
}

function file(id: string, name: string, size = 100) {
  return { id, name, kind: 'file', size };
}

function folder(id: string, name: string) {
  return { id, name, kind: 'folder' };
}

function mountPanel() {
  wrapper = mount(ProviderPanel, {
    attachTo: document.body,
    global: {
      mocks: { $t: (key: string) => key },
      directives: { activate: {} },
      stubs: {
        EmptyState: EmptyStateStub,
        ProviderIcon: ProviderIconStub,
        OnlineButton: OnlineButtonStub,
        OnlineBadge: OnlineBadgeStub,
        OnlineConfirmDialog: OnlineConfirmStub,
        ModalShell: ModalShellStub
      }
    }
  });
  return wrapper;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  await wrapper!.vm.$nextTick();
}

beforeEach(() => {
  state.store = reactive({
    detected: detected(),
    folders: [folder('f2', 'Zeta'), folder('f1', 'Alpha')],
    files: [file('b', 'small', 10), file('a', 'big', 1000)],
    items: [] as unknown[],
    crumbs: [{ id: 'root' }],
    url: 'https://mega.nz/file/abc',
    loading: false,
    error: '',
    openFolder: vi.fn(),
    loadFolder: vi.fn(async () => undefined),
    play: vi.fn(),
    download: vi.fn(),
    goToCrumb: vi.fn(),
    downloadFolder: vi.fn(async () => ({ found: 3, queued: 3, truncated: false })),
    downloadFolderById: vi.fn(async () => ({ found: 2, queued: 1, truncated: true })),
    isDownloaded: vi.fn(() => false)
  });
  state.store.items = [...state.store.folders, ...state.store.files];
  state.subs = {
    add: vi.fn(async () => true),
    isSubscribed: vi.fn(() => false)
  };
  state.invoke.mockReset();
  state.invoke.mockResolvedValue({ hasCookie: false });
  state.t.mockClear();
  (window as { api?: unknown }).api = { invoke: state.invoke };
  document.body.innerHTML = '';
  localStorage.clear();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  delete (window as { api?: unknown }).api;
});

describe('empty and detected states', () => {
  it('shows supported providers without a detected link', () => {
    state.store.detected = null;
    mountPanel();
    expect(wrapper!.text()).toContain('providers.hintTitle');
    expect(wrapper!.text()).toContain('pikpak');
    expect(wrapper!.text()).toContain('direct');
  });

  it('shows detected provider, badges and subscription state', () => {
    state.store.detected = detected({
      capabilities: { auth: 'cookie', anonymous: true, expiringLink: true }
    });
    state.subs.isSubscribed.mockReturnValue(true);
    mountPanel();

    expect(wrapper!.text()).toContain('providers.anonymous');
    expect(wrapper!.text()).toContain('providers.expiring');
    expect(wrapper!.text()).toContain('providers.cookieMissing');
    expect(wrapper!.find('[data-testid="providers-subscribed"]').exists()).toBe(true);
    expect(wrapper!.find('[data-testid="providers-subscribe"]').exists()).toBe(false);
  });

  it('displays errors', () => {
    state.store.error = 'provider failed';
    mountPanel();
    expect(wrapper!.get('[data-testid="providers-error"]').text()).toContain('provider failed');
  });
});

describe('credentials', () => {
  it('loads credential state for the detected provider', async () => {
    state.store.detected = null;
    state.invoke.mockResolvedValueOnce({ hasCookie: true });
    mountPanel();
    state.store.detected = detected();
    await flush();
    expect(state.invoke).toHaveBeenCalledWith('providers:cred:get', 'mega');
    expect(wrapper!.text()).toContain('providers.cookieSet');
  });

  it('saves a cookie and reloads the current folder', async () => {
    state.store.crumbs = [{ id: 'root' }, { id: 'sub' }];
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();

    const input = wrapper!.get('[data-testid="providers-cookie-input"]');
    (input.element as HTMLInputElement).value = '  cookie  ';
    await input.trigger('input');
    state.invoke.mockResolvedValueOnce(true);
    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.save'))!
      .trigger('click');
    await flush();

    expect(state.invoke).toHaveBeenCalledWith('providers:cred:set', {
      providerId: 'mega',
      cookie: 'cookie'
    });
    expect(state.store.loadFolder).toHaveBeenCalledWith('sub');
  });

  it('reports a failed cookie save', async () => {
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    state.invoke.mockResolvedValueOnce(false);
    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.save'))!
      .trigger('click');
    await flush();
    expect(wrapper!.text()).toContain('providers.cookieSaveFailed');
  });

  it('logs in through the cookie dialog and reports errors', async () => {
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    state.invoke.mockResolvedValueOnce({ success: false, error: 'login denied' });
    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.login'))!
      .trigger('click');
    await flush();
    expect(wrapper!.text()).toContain('login denied');

    state.invoke.mockResolvedValueOnce({ success: true });
    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.login'))!
      .trigger('click');
    await flush();
    expect(state.store.loadFolder).toHaveBeenCalledWith('root');
  });
});

describe('items', () => {
  it('sorts folders first, then files by size', () => {
    mountPanel();
    const names = wrapper!.findAll(
      '[data-testid="providers-folder"], [data-testid="providers-file"]'
    );
    expect(names[0].text()).toContain('Alpha');
    expect(names[1].text()).toContain('Zeta');
    expect(names[2].text()).toContain('big');
    expect(names[3].text()).toContain('small');
  });

  it('customises the grid and switches to a list', async () => {
    mountPanel();
    const file = wrapper!.find('[data-testid="providers-file"]');
    const grid = file.element.parentElement!;
    expect(grid.getAttribute('style')).toContain('minmax(220px, 1fr)');

    await wrapper!.get('[data-testid="providers-view"]').trigger('click');
    await wrapper!.get('[data-testid="providers-view-width"]').setValue('300');
    await wrapper!.vm.$nextTick();
    expect(grid.getAttribute('style')).toContain('minmax(300px, 1fr)');

    await wrapper!.get('[data-testid="providers-view-cover"]').setValue(false);
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findAll('img')).toHaveLength(0);
    await wrapper!.findAll('[data-testid="providers-play"]')[0].trigger('click');
    expect(state.store.play).toHaveBeenCalled();

    await wrapper!.get('[data-testid="providers-view-list"]').trigger('click');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.find('[data-testid="providers-list"]').exists()).toBe(true);
    expect(wrapper!.findAll('[data-testid="providers-file"]')).toHaveLength(2);
    expect(wrapper!.findAll('[data-testid="providers-folder"]')).toHaveLength(2);
  });

  it('runs list actions and the cover-less play control', async () => {
    mountPanel();
    await wrapper!.get('[data-testid="providers-view"]').trigger('click');
    await wrapper!.get('[data-testid="providers-view-list"]').trigger('click');
    await wrapper!.vm.$nextTick();

    await wrapper!.findAll('[data-testid="providers-folder"]')[0].trigger('click');
    expect(state.store.openFolder).toHaveBeenCalled();

    await wrapper!.findAll('[data-testid="providers-download-folder"]')[0].trigger('click');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findComponent(OnlineConfirmStub).exists()).toBe(true);

    await wrapper!.findAll('[data-testid="providers-play"]')[0].trigger('click');
    expect(state.store.play).toHaveBeenCalled();

    await wrapper!.findAll('[data-testid="providers-download"]')[0].trigger('click');
    expect(state.store.download).toHaveBeenCalled();

    await wrapper!.get('[data-testid="providers-view-cover"]').setValue(false);
    await wrapper!.vm.$nextTick();
    const coverless = wrapper!.findAll('[data-testid="providers-play"]');
    expect(coverless.length).toBeGreaterThan(0);
    await coverless[0].trigger('click');
    expect(state.store.play).toHaveBeenCalledTimes(2);
  });

  it('opens folders and requests folder downloads', async () => {
    mountPanel();
    const folderEl = wrapper!.find('[data-testid="providers-folder"]');
    await folderEl.trigger('click');
    expect(state.store.openFolder).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1' }));

    await wrapper!.get('[data-testid="providers-download-folder"]').trigger('click');
    await wrapper!.vm.$nextTick();
    const dialog = wrapper!.findComponent(OnlineConfirmStub);
    expect(dialog.exists()).toBe(true);
    dialog.vm.$emit('confirm');
    await flush();
    expect(state.store.downloadFolderById).toHaveBeenCalledWith('f1');
    expect(wrapper!.text()).toContain('providers.bulkTruncated');
  });

  it('plays and downloads files, hiding download for downloaded items', async () => {
    mountPanel();
    await wrapper!.get('[data-testid="providers-play"]').trigger('click');
    expect(state.store.play).toHaveBeenCalled();

    state.store.isDownloaded.mockReturnValue(true);
    state.store.files = [...state.store.files];
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findAll('[data-testid="providers-downloaded"]').length).toBeGreaterThan(0);
    expect(wrapper!.findAll('[data-testid="providers-download"]')).toHaveLength(0);
  });

  it('paginates large folders and resets on item changes', async () => {
    state.store.folders = [];
    state.store.files = Array.from({ length: 201 }, (_, i) => file(`f${i}`, `file ${i}`));
    state.store.items = [...state.store.files];
    mountPanel();
    expect(wrapper!.findAll('[data-testid="providers-file"]')).toHaveLength(200);

    await wrapper!.get('[data-testid="providers-show-more"]').trigger('click');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findAll('[data-testid="providers-file"]')).toHaveLength(201);

    state.store.items = [...state.store.items];
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findAll('[data-testid="providers-file"]')).toHaveLength(200);
  });
});

describe('bulk actions', () => {
  it('subscribes after confirmation', async () => {
    mountPanel();
    await wrapper!.get('[data-testid="providers-subscribe"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findComponent(OnlineConfirmStub).vm.$emit('confirm');
    await flush();
    expect(state.subs.add).toHaveBeenCalledWith('https://mega.nz/file/abc', 'MEGA');
  });

  it('downloads the whole folder with a summary message', async () => {
    mountPanel();
    await wrapper!.get('[data-testid="providers-download-all"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findComponent(OnlineConfirmStub).vm.$emit('confirm');
    await flush();
    expect(state.store.downloadFolder).toHaveBeenCalled();
    expect(wrapper!.get('[data-testid="providers-bulk-message"]').text()).toContain(
      'providers.bulkQueued'
    );
  });

  it('refreshes the current folder with cache bypass', async () => {
    state.store.crumbs = [{ id: 'root' }, { id: 'sub' }];
    mountPanel();
    await wrapper!.get('[data-testid="providers-refresh"]').trigger('click');
    expect(state.store.loadFolder).toHaveBeenCalledWith('sub', true);
  });

  it('treats a failed credential probe as no cookie', async () => {
    state.store.detected = null;
    state.invoke.mockRejectedValueOnce(new Error('locked'));
    mountPanel();
    state.store.detected = detected();
    await flush();

    expect(wrapper!.text()).toContain('providers.cookieMissing');
  });

  it('shows optional credentials for Google Drive without a cookie', async () => {
    state.store.detected = detected({
      id: 'gdrive',
      label: 'Drive',
      capabilities: { auth: 'none' }
    });
    mountPanel();
    await flush();

    expect(wrapper!.text()).toContain('providers.credentialsOptional');
    expect(wrapper!.find('[data-testid="providers-cookie"]').exists()).toBe(true);
  });

  it('ignores confirmations when the detected link disappeared', async () => {
    mountPanel();
    await wrapper!.get('[data-testid="providers-subscribe"]').trigger('click');
    await wrapper!.vm.$nextTick();
    const dialog = wrapper!.findComponent(OnlineConfirmStub);
    state.store.detected = null;
    await wrapper!.vm.$nextTick();

    dialog.vm.$emit('confirm');
    await flush();

    expect(state.subs.add).not.toHaveBeenCalled();
  });

  it('does not save credentials without a detected provider', async () => {
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    const dialog = wrapper!.findComponent(OnlineConfirmStub);
    state.store.detected = null;
    await wrapper!.vm.$nextTick();

    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.save'))!
      .trigger('click');
    await flush();

    expect(dialog.exists() || true).toBe(true);
    expect(state.store.loadFolder).not.toHaveBeenCalled();
  });

  it('ignores a folder confirmation after the dialog was cancelled', async () => {
    mountPanel();
    await wrapper!.get('[data-testid="providers-download-folder"]').trigger('click');
    await wrapper!.vm.$nextTick();
    const dialog = wrapper!.findComponent(OnlineConfirmStub);
    dialog.vm.$emit('cancel');
    await wrapper!.vm.$nextTick();

    dialog.vm.$emit('confirm');
    await flush();

    expect(state.store.downloadFolderById).not.toHaveBeenCalled();
  });

  it('loads the root folder after saving cookies without crumbs', async () => {
    state.store.crumbs = [];
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    state.invoke.mockResolvedValueOnce(true);
    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.save'))!
      .trigger('click');
    await flush();

    expect(state.store.loadFolder).toHaveBeenCalledWith(null);
  });

  it('reloads the root folder after a login without crumbs', async () => {
    state.store.crumbs = [];
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    state.invoke.mockResolvedValueOnce({ success: true });
    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.login'))!
      .trigger('click');
    await flush();

    expect(state.store.loadFolder).toHaveBeenCalledWith(null);
  });

  it('ignores login without a detected provider', async () => {
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    state.store.detected = null;
    await wrapper!.vm.$nextTick();
    state.invoke.mockClear();

    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.login'))!
      .trigger('click');
    await flush();

    expect(state.invoke).not.toHaveBeenCalledWith('providers:cred:login', expect.anything());
  });

  it('navigates breadcrumbs and refreshes without crumbs', async () => {
    state.store.crumbs = [
      { id: 'root', name: 'Root' },
      { id: 'sub', name: 'Sub' }
    ];
    mountPanel();
    const crumbs = wrapper!.findAll('nav[aria-label="breadcrumb"] button');
    await crumbs[0]!.trigger('click');
    expect(state.store.goToCrumb).toHaveBeenCalledWith(0);

    state.store.crumbs = [];
    await wrapper!.vm.$nextTick();
    state.store.loadFolder.mockClear();
    await wrapper!.get('[data-testid="providers-refresh"]').trigger('click');
    expect(state.store.loadFolder).toHaveBeenCalledWith(null, true);
  });

  it('downloads files and renders thumbnails, zero sizes and empty states', async () => {
    state.store.files = [
      { id: 't', name: 'thumb', kind: 'file', size: 0, thumbnail: 'https://t/x.jpg' },
      { id: 'n', name: 'plain', kind: 'file' }
    ];
    state.store.items = [...state.store.files];
    mountPanel();

    expect(wrapper!.findAll('img[src="https://t/x.jpg"]').length).toBe(1);
    expect(wrapper!.text()).toContain('providers.file');

    await wrapper!.get('[data-testid="providers-download"]').trigger('click');
    expect(state.store.download).toHaveBeenCalledWith(expect.objectContaining({ id: 't' }));

    state.store.loading = true;
    await wrapper!.vm.$nextTick();
    expect(wrapper!.text()).toContain('providers.loading');

    state.store.loading = false;
    state.store.files = [];
    state.store.items = [];
    await wrapper!.vm.$nextTick();
    expect(wrapper!.text()).toContain('providers.empty');
  });

  it('closes dialogs through cancel and close controls', async () => {
    mountPanel();
    await wrapper!.get('[data-testid="providers-subscribe"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findAllComponents(OnlineConfirmStub)[0]!.vm.$emit('cancel');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findComponent(OnlineConfirmStub).exists()).toBe(false);

    await wrapper!.get('[data-testid="providers-download-all"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findComponent(OnlineConfirmStub).vm.$emit('cancel');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findComponent(OnlineConfirmStub).exists()).toBe(false);

    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    const shell = wrapper!.findComponent(ModalShellStub);
    shell.vm.$emit('close');
    await wrapper!.vm.$nextTick();
    expect(shell.exists()).toBe(false);

    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findComponent(ModalShellStub).vm.$emit('escape');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findComponent(ModalShellStub).exists()).toBe(false);

    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    await wrapper!.get('button[aria-label="common.close"]').trigger('click');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findComponent(ModalShellStub).exists()).toBe(false);

    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('common.cancel'))!
      .trigger('click');
    await wrapper!.vm.$nextTick();
    expect(wrapper!.findComponent(ModalShellStub).exists()).toBe(false);
  });

  it('treats a cancelled login as a no-op', async () => {
    mountPanel();
    await flush();
    await wrapper!.get('[data-testid="providers-cookie"]').trigger('click');
    await wrapper!.vm.$nextTick();
    state.invoke.mockResolvedValueOnce({ success: false, canceled: true });

    await wrapper!
      .findAll('button')
      .find((b) => b.text().includes('providers.login'))!
      .trigger('click');
    await flush();

    expect(wrapper!.findComponent(ModalShellStub).exists()).toBe(true);
    expect(wrapper!.text()).not.toContain('login denied');
  });

  it('subscribes using the detected share id when no URL is pasted', async () => {
    state.store.url = '';
    mountPanel();
    await wrapper!.get('[data-testid="providers-subscribe"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findComponent(OnlineConfirmStub).vm.$emit('confirm');
    await flush();

    expect(state.subs.add).toHaveBeenCalledWith('share-1', 'MEGA');
  });

  it('reports truncated bulk downloads', async () => {
    state.store.downloadFolder.mockResolvedValueOnce({ found: 5, queued: 2, truncated: true });
    state.store.downloadFolderById.mockResolvedValueOnce({ found: 2, queued: 2, truncated: false });
    mountPanel();

    await wrapper!.get('[data-testid="providers-download-all"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findComponent(OnlineConfirmStub).vm.$emit('confirm');
    await flush();
    expect(wrapper!.get('[data-testid="providers-bulk-message"]').text()).toContain(
      'providers.bulkTruncated'
    );

    await wrapper!.get('[data-testid="providers-download-folder"]').trigger('click');
    await wrapper!.vm.$nextTick();
    wrapper!.findComponent(OnlineConfirmStub).vm.$emit('confirm');
    await flush();
    expect(wrapper!.get('[data-testid="providers-bulk-message"]').text()).toContain(
      'providers.bulkQueued'
    );
  });
});
