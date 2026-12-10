import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';

const h = vi.hoisted(() => ({
  store: null as any
}));

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key })
}));
vi.mock('@renderer/stores/curator', () => ({ useCuratorStore: () => h.store }));

import CuratorView from '../CuratorView.vue';

const SetupStub = { name: 'CuratorSetup', template: '<div data-testid="setup" />' };
const ReviewStub = { name: 'CuratorReview', template: '<div data-testid="review" />' };
const SummaryStub = { name: 'CuratorSummary', template: '<div data-testid="summary" />' };

function mountView() {
  return mount(CuratorView, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        CuratorSetup: SetupStub,
        CuratorReview: ReviewStub,
        CuratorSummary: SummaryStub,
        PageHeader: { template: '<header><slot /></header>' }
      }
    }
  });
}

beforeEach(() => {
  h.store = reactive({
    phase: 'setup',
    loadingMessage: '',
    init: vi.fn()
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
});
