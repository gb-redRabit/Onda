import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';

const h = vi.hoisted(() => ({ store: null as any }));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores/curator', () => ({ useCuratorStore: () => h.store }));

import CuratorKeepDialog from '../CuratorKeepDialog.vue';

beforeEach(() => {
  h.store = {
    keepRules: [
      { kind: 'path', value: 'C:/a.mp3', addedAt: 1 },
      { kind: 'folder', value: 'C:/music', addedAt: 2 },
      { kind: 'album', value: 'Album', addedAt: 3 },
      { kind: 'artist', value: 'Artist', addedAt: 4 }
    ],
    removeKeepRule: vi.fn()
  };
});

describe('CuratorKeepDialog', () => {
  it('renders nothing when closed', () => {
    const wrapper = mount(CuratorKeepDialog, { props: { open: false } });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it('renders rules, removes them and closes on backdrop/button', async () => {
    const wrapper = mount(CuratorKeepDialog, { props: { open: true } });
    expect(wrapper.text()).toContain('curator.keepKindPath');
    expect(wrapper.text()).toContain('curator.keepKindFolder');
    expect(wrapper.text()).toContain('curator.keepKindAlbum');
    expect(wrapper.text()).toContain('curator.keepKindArtist');
    expect(wrapper.text()).toContain('C:/a.mp3');

    const remove = wrapper
      .findAll('button')
      .find((button) => button.text() === 'curator.keepRemove')!;
    await remove.trigger('click');
    expect(h.store.removeKeepRule).toHaveBeenCalledWith('path', 'C:/a.mp3');

    await wrapper.get('[role="dialog"]').trigger('click');
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);

    const close = wrapper.findAll('button').find((button) => button.text() === '')!;
    await close.trigger('click');
    expect(wrapper.emitted('update:open')).toHaveLength(2);

    await wrapper.setProps({ open: false });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it('closes on Escape through the dialog focus trap', async () => {
    const wrapper = mount(CuratorKeepDialog, { props: { open: true } });
    await wrapper.vm.$nextTick();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);
  });

  it('shows an empty state', () => {
    h.store.keepRules = [];
    const wrapper = mount(CuratorKeepDialog, { props: { open: true } });
    expect(wrapper.text()).toContain('curator.keepEmpty');
  });
});
