import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';

const h = vi.hoisted(() => ({
  store: null as any,
  push: vi.fn()
}));

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key
  })
}));
vi.mock('@renderer/stores/curator', () => ({ useCuratorStore: () => h.store }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: h.push }) }));

import CuratorSummary from '../CuratorSummary.vue';

beforeEach(() => {
  h.push.mockReset();
  h.store = reactive({
    keptCount: 12,
    deleted: ['/music/a.mp3', '/music/b.mp3'],
    later: [] as Array<{ path: string }>,
    reset: vi.fn(),
    reviewLater: vi.fn()
  });
});

describe('CuratorSummary', () => {
  it('shows kept/deleted counts and the deleted list', () => {
    const wrapper = mount(CuratorSummary, {
      global: {
        mocks: {
          $t: (key: string, params?: Record<string, unknown>) =>
            params ? `${key}:${JSON.stringify(params)}` : key
        }
      }
    });

    expect(wrapper.text()).toContain('curator.summaryTitle');
    expect(wrapper.text()).toContain('curator.summaryKept');
    expect(wrapper.text()).toContain('curator.summaryDeleted');
    expect(wrapper.text()).toContain('/music/a.mp3');
    expect(wrapper.text()).toContain('/music/b.mp3');
  });

  it('returns to the library and starts a new session', async () => {
    const wrapper = mount(CuratorSummary, {
      global: { mocks: { $t: (key: string) => key } }
    });
    const buttons = wrapper.findAll('button');

    await buttons[0].trigger('click');
    expect(h.store.reset).toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledWith('/library');

    h.store.reset.mockClear();
    await buttons[1].trigger('click');
    expect(h.store.reset).toHaveBeenCalled();
  });

  it('hides the deleted section when nothing was deleted', () => {
    h.store.deleted = [];
    const wrapper = mount(CuratorSummary, {
      global: { mocks: { $t: (key: string) => key } }
    });

    expect(wrapper.text()).not.toContain('curator.deleted');
  });

  it('lists deferred files and starts their review', async () => {
    h.store.later = [{ path: '/music/later.mp3' }];
    const wrapper = mount(CuratorSummary, {
      global: { mocks: { $t: (key: string) => key } }
    });

    expect(wrapper.text()).toContain('curator.laterTitle');
    expect(wrapper.text()).toContain('/music/later.mp3');

    await wrapper.findAll('button')[0].trigger('click');
    expect(h.store.reviewLater).toHaveBeenCalled();
  });
});
