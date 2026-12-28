import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { emptyLibraryFilters } from '@renderer/utils/libraryFilters';
import LibraryFilterPanel from '../LibraryFilterPanel.vue';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe('LibraryFilterPanel', () => {
  it('binds all filter controls and emits clear', async () => {
    const filters = reactive(emptyLibraryFilters());
    const wrapper = mount(LibraryFilterPanel, {
      props: { filters, onChange: undefined },
      global: { mocks: { $t: (key: string) => key } }
    });
    await wrapper.get('[data-testid="library-filter-extension"]').setValue('mp3');
    await wrapper.get('[data-testid="library-filter-genre"]').setValue('rock');
    await wrapper.get('[data-testid="library-filter-duration"]').setValue('60');
    const checkboxes = wrapper.findAll('input[type="checkbox"]');
    await checkboxes[0].setValue(true);
    await checkboxes[1].setValue(true);
    expect(filters).toMatchObject({
      extension: 'mp3',
      genre: 'rock',
      minDuration: 60,
      onlyMissingCover: true,
      onlyMissingTags: true
    });
    await wrapper.get('[data-testid="library-filter-clear"]').trigger('click');
    expect(wrapper.emitted('clear')).toHaveLength(1);
  });
});
