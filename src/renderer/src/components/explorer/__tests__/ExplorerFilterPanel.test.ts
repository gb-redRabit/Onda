import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { emptyExplorerFilters } from '@renderer/utils/explorerFilters';
import ExplorerFilterPanel from '../ExplorerFilterPanel.vue';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('ExplorerFilterPanel', () => {
  it('binds filters and emits clear', async () => {
    const filters = reactive(emptyExplorerFilters());
    const wrapper = mount(ExplorerFilterPanel, {
      props: { filters },
      global: { mocks: { $t: (key: string) => key } }
    });
    await wrapper.get('[data-testid="explorer-filter-extension"]').setValue('mp3');
    await wrapper.get('[data-testid="explorer-filter-size"]').setValue('2');
    await wrapper.find('input[type="checkbox"]').setValue(true);
    expect(filters).toEqual({ extension: 'mp3', minSizeMb: 2, onlyFolders: true });
    await wrapper.get('[data-testid="explorer-filter-clear"]').trigger('click');
    expect(wrapper.emitted('clear')).toHaveLength(1);
  });
});
