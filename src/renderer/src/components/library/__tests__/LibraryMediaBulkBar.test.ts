import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import LibraryMediaBulkBar from '../LibraryMediaBulkBar.vue';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('LibraryMediaBulkBar', () => {
  it('emits play, queue and clear when playback is available', async () => {
    const wrapper = mount(LibraryMediaBulkBar, {
      props: { count: 3, canPlay: true },
      global: { mocks: { $t: (key: string) => key } }
    });
    expect(wrapper.text()).toContain('3');
    await wrapper.get('[data-testid="library-media-play"]').trigger('click');
    await wrapper.get('[data-testid="library-media-queue"]').trigger('click');
    await wrapper.get('[data-testid="library-media-clear"]').trigger('click');
    expect(wrapper.emitted('play')).toEqual([[]]);
    expect(wrapper.emitted('queue')).toEqual([[]]);
    expect(wrapper.emitted('clear')).toEqual([[]]);
  });

  it('hides playback buttons for images', async () => {
    const wrapper = mount(LibraryMediaBulkBar, {
      props: { count: 1 },
      global: { mocks: { $t: (key: string) => key } }
    });
    expect(wrapper.find('[data-testid="library-media-play"]').exists()).toBe(false);
    await wrapper.get('[data-testid="library-media-clear"]').trigger('click');
    expect(wrapper.emitted('clear')).toHaveLength(1);
  });
});
