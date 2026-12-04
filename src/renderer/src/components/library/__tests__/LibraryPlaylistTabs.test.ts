import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import LibraryPlaylistTabs from '../LibraryPlaylistTabs.vue';

const tabs = [
  { id: 'p1', name: 'Chill' },
  { id: 'p2', name: 'Road trip' }
];

function mountTabs(modelValue: string | null = 'p1', items = tabs) {
  return mount(LibraryPlaylistTabs, {
    props: { tabs: items, modelValue },
    global: { mocks: { $t: (key: string) => key } }
  });
}

describe('LibraryPlaylistTabs', () => {
  it('renders tabs with roving selection state', () => {
    const wrapper = mountTabs();
    const buttons = wrapper.findAll('[role="tab"]');

    expect(buttons).toHaveLength(2);
    expect(buttons[0]!.attributes('aria-selected')).toBe('true');
    expect(buttons[0]!.attributes('tabindex')).toBe('0');
    expect(buttons[1]!.attributes('aria-selected')).toBe('false');
    expect(buttons[1]!.attributes('tabindex')).toBe('-1');
    expect(buttons[1]!.attributes('id')).toBe('playlist-tab-p2');
  });

  it('selects a tab on click and closes it without selecting', async () => {
    const wrapper = mountTabs();
    const buttons = wrapper.findAll('[role="tab"]');

    await buttons[1]!.trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([['p2']]);

    const close = wrapper.findAll('button[aria-label^="common.close"]')[0]!;
    expect(close.attributes('aria-label')).toBe('common.close: Chill');
    await close.trigger('click');
    expect(wrapper.emitted('close')).toEqual([['p1']]);
    expect(wrapper.emitted('update:modelValue')).toEqual([['p2']]);
  });

  it('moves selection with arrow, Home and End keys', async () => {
    const wrapper = mountTabs();
    const buttons = wrapper.findAll('[role="tab"]');

    await buttons[0]!.trigger('keydown', { key: 'ArrowRight' });
    await buttons[1]!.trigger('keydown', { key: 'ArrowLeft' });
    await buttons[1]!.trigger('keydown', { key: 'Home' });
    await buttons[0]!.trigger('keydown', { key: 'End' });
    await buttons[0]!.trigger('keydown', { key: 'ArrowDown' });
    await buttons[1]!.trigger('keydown', { key: 'ArrowUp' });
    await buttons[0]!.trigger('keydown', { key: 'a' });

    expect(wrapper.emitted('update:modelValue')).toEqual([
      ['p2'],
      ['p1'],
      ['p1'],
      ['p2'],
      ['p2'],
      ['p1']
    ]);
  });

  it('renders nothing without open tabs', () => {
    const wrapper = mountTabs(null, []);
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false);
  });
});
