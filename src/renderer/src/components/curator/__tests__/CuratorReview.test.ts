import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import type { MediaFile } from '@renderer/types/media';

const h = vi.hoisted(() => ({
  store: null as any
}));

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key })
}));
vi.mock('@renderer/stores/curator', () => ({ useCuratorStore: () => h.store }));

import CuratorReview from '../CuratorReview.vue';

const CardStub = {
  name: 'CuratorCard',
  props: ['file', 'analysis', 'duplicate', 'blurred'],
  template: '<div data-testid="card">{{ file.path }}</div>'
};

function file(path = '/music/a.mp3'): MediaFile {
  return {
    id: path,
    name: path.split('/').pop() ?? path,
    path,
    extension: 'mp3',
    mimeType: 'audio/mpeg',
    size: 1,
    type: 'audio',
    addedAt: 0,
    playCount: 0
  };
}

function setup() {
  return mount(CuratorReview, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { CuratorCard: CardStub }
    }
  });
}

beforeEach(() => {
  const item = file();
  h.store = reactive({
    current: item,
    files: [item],
    index: 0,
    keptCount: 0,
    deleted: [] as string[],
    permanent: false,
    progress: 0,
    error: null as string | null,
    analysisFor: vi.fn(() => undefined),
    isDuplicate: vi.fn(() => false),
    isBlurred: vi.fn(() => false),
    remove: vi.fn(async () => undefined),
    keep: vi.fn()
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
    configurable: true,
    value: vi.fn()
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CuratorReview', () => {
  it('renders progress, card and counters', () => {
    const wrapper = setup();

    expect(wrapper.get('[data-testid="card"]').text()).toBe('/music/a.mp3');
    expect(wrapper.text()).toContain('curator.progress');
    expect(wrapper.text()).toContain('curator.kept');
    expect(wrapper.text()).toContain('curator.deleted');
    expect(wrapper.text()).toContain('curator.deleteHint');
  });

  it('keeps and deletes with the action buttons', async () => {
    const wrapper = setup();
    const buttons = wrapper.findAll('button');

    await buttons[1].trigger('click');
    expect(h.store.keep).toHaveBeenCalledTimes(1);

    await buttons[0].trigger('click');
    expect(h.store.remove).toHaveBeenCalledTimes(1);
  });

  it('uses the permanent label and confirms once', async () => {
    h.store.permanent = true;
    const wrapper = setup();
    const deleteButton = wrapper.findAll('button')[0];
    expect(deleteButton.text()).toContain('curator.deletePermanent');

    await deleteButton.trigger('click');
    expect(window.confirm).toHaveBeenCalledWith('curator.deleteConfirmPermanent');
    expect(h.store.remove).toHaveBeenCalledTimes(1);

    await deleteButton.trigger('click');
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(h.store.remove).toHaveBeenCalledTimes(2);
  });

  it('does not delete when the permanent confirmation is rejected', async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    h.store.permanent = true;
    const wrapper = setup();

    await wrapper.findAll('button')[0].trigger('click');

    expect(h.store.remove).not.toHaveBeenCalled();
  });

  it('supports keyboard decisions and ignores form fields', async () => {
    const wrapper = setup();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(h.store.keep).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(h.store.keep).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(h.store.remove).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    expect(h.store.remove).toHaveBeenCalledTimes(2);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(h.store.remove).toHaveBeenCalledTimes(2);
    input.remove();

    const button = document.createElement('button');
    document.body.appendChild(button);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(h.store.keep).toHaveBeenCalledTimes(2);
    button.remove();
    wrapper.unmount();
  });

  it('ignores secondary buttons, idle pointer events and short drags', async () => {
    const wrapper = setup();
    const area = wrapper.get('.touch-none');

    await area.trigger('pointerdown', { button: 1, clientX: 100, pointerId: 1 });
    await area.trigger('pointermove', { clientX: 0, pointerId: 1 });
    await area.trigger('pointerup', { clientX: 0, pointerId: 1 });

    await area.trigger('pointerdown', { button: 0, clientX: 0, pointerId: 1 });
    await area.trigger('pointermove', { clientX: 40, pointerId: 1 });
    await area.trigger('pointerup', { clientX: 40, pointerId: 1 });

    expect(h.store.remove).not.toHaveBeenCalled();
    expect(h.store.keep).not.toHaveBeenCalled();
  });

  it('deletes on a left swipe and keeps on a right swipe', async () => {
    const wrapper = setup();
    const area = wrapper.get('.touch-none');

    await area.trigger('pointerdown', { button: 0, clientX: 200, pointerId: 1 });
    await area.trigger('pointermove', { clientX: 0, pointerId: 1 });
    await area.trigger('pointerup', { clientX: 0, pointerId: 1 });
    expect(h.store.remove).toHaveBeenCalledTimes(1);

    await area.trigger('pointerdown', { button: 0, clientX: 0, pointerId: 1 });
    await area.trigger('pointermove', { clientX: 200, pointerId: 1 });
    await area.trigger('pointerup', { clientX: 200, pointerId: 1 });
    expect(h.store.keep).toHaveBeenCalledTimes(1);
  });

  it('shows a delete error', () => {
    h.store.error = 'locked';
    const wrapper = setup();

    expect(wrapper.text()).toContain('curator.deleteFailed');
  });

  it('renders without a card when the queue is empty', () => {
    h.store.current = null;
    h.store.files = [];
    const wrapper = setup();

    expect(wrapper.find('[data-testid="card"]').exists()).toBe(false);
  });
});
