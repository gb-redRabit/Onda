import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';

const h = vi.hoisted(() => ({
  store: null as any,
  push: vi.fn()
}));

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key })
}));
vi.mock('@renderer/stores/curator', () => ({ useCuratorStore: () => h.store }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: h.push }) }));

import CuratorView from '../CuratorView.vue';

const SetupStub = { name: 'CuratorSetup', template: '<div data-testid="setup" />' };
const ReviewStub = { name: 'CuratorReview', template: '<div data-testid="review" />' };
const SummaryStub = { name: 'CuratorSummary', template: '<div data-testid="summary" />' };
const KeepDialogStub = {
  name: 'CuratorKeepDialog',
  props: ['open'],
  emits: ['update:open'],
  template: '<div data-testid="keep-dialog" />'
};

function mountView() {
  return mount(CuratorView, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        CuratorSetup: SetupStub,
        CuratorReview: ReviewStub,
        CuratorSummary: SummaryStub,
        CuratorKeepDialog: KeepDialogStub,
        PageHeader: { template: '<header><slot name="actions" /></header>' }
      }
    }
  });
}

beforeEach(() => {
  h.push.mockReset();
  h.store = reactive({
    phase: 'setup',
    loadingMessage: '',
    analysisProgress: null as { done: number; total: number } | null,
    init: vi.fn(),
    reset: vi.fn(),
    cancelAnalysis: vi.fn(),
    loadKeepRules: vi.fn()
  });
});

describe('CuratorView', () => {
  it('initializes the session and shows setup', () => {
    const wrapper = mountView();

    expect(h.store.init).toHaveBeenCalled();
    expect(wrapper.find('[data-testid="setup"]').exists()).toBe(true);
  });

  it('shows the loading state with the right message', () => {
    h.store.phase = 'loading';
    h.store.loadingMessage = 'analyzing';
    const wrapper = mountView();

    expect(wrapper.text()).toContain('curator.analyzing');
  });

  it('shows the generic loading message', () => {
    h.store.phase = 'loading';
    h.store.loadingMessage = 'loading';
    const wrapper = mountView();

    expect(wrapper.text()).toContain('curator.loading');
  });

  it('shows review and summary phases', async () => {
    const wrapper = mountView();
    h.store.phase = 'review';
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-testid="review"]').exists()).toBe(true);

    h.store.phase = 'summary';
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-testid="summary"]').exists()).toBe(true);
  });

  it('locks scrolling during review so dragging does not show scrollbars', async () => {
    const wrapper = mountView();
    const content = wrapper.get('.min-h-0.flex-1');
    expect(content.classes()).toContain('overflow-auto');

    h.store.phase = 'review';
    await wrapper.vm.$nextTick();
    expect(content.classes()).toContain('overflow-hidden');
  });

  it('exits to the library on Escape', () => {
    const wrapper = mountView();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(h.store.reset).toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledWith('/library');

    wrapper.unmount();
  });

  it('ignores Escape inside form fields', () => {
    const wrapper = mountView();
    const input = document.createElement('input');
    document.body.appendChild(input);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(h.store.reset).not.toHaveBeenCalled();
    expect(h.push).not.toHaveBeenCalled();

    input.remove();
    wrapper.unmount();
  });

  it('exits when Escape comes from a regular element', () => {
    const wrapper = mountView();
    const div = document.createElement('div');
    document.body.appendChild(div);

    div.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(h.push).toHaveBeenCalledWith('/library');

    div.remove();
    wrapper.unmount();
  });

  it('does not exit while an overlay is open', () => {
    const wrapper = mountView();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.appendChild(dialog);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(h.push).not.toHaveBeenCalled();

    dialog.remove();
    wrapper.unmount();
  });

  it('ignores keys other than Escape', () => {
    const wrapper = mountView();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));

    expect(h.store.reset).not.toHaveBeenCalled();
    expect(h.push).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('opens and closes the protected items dialog from the header', async () => {
    const wrapper = mountView();
    expect(h.store.loadKeepRules).toHaveBeenCalled();
    const dialog = wrapper.findComponent(KeepDialogStub);
    expect(dialog.props('open')).toBe(false);

    await wrapper.get('[data-testid="curator-keep-open"]').trigger('click');
    expect(dialog.props('open')).toBe(true);

    dialog.vm.$emit('update:open', false);
    await wrapper.vm.$nextTick();
    expect(dialog.props('open')).toBe(false);
    wrapper.unmount();
  });

  it('shows image analysis progress and lets the user cancel it', async () => {
    h.store.phase = 'loading';
    h.store.loadingMessage = 'analyzing';
    h.store.analysisProgress = { done: 3, total: 10 };
    const wrapper = mountView();

    expect(wrapper.text()).toContain('curator.analyzingProgress');
    const cancel = wrapper
      .findAll('button')
      .find((button) => button.text().includes('curator.cancel'))!;
    await cancel.trigger('click');
    expect(h.store.cancelAnalysis).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
});
