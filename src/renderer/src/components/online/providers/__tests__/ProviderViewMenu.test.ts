import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent } from 'vue';
import ProviderViewMenu from '../ProviderViewMenu.vue';
import {
  PROVIDER_VIEW_DEFAULTS,
  type ProviderViewPrefs
} from '@renderer/composables/useProviderViewPrefs';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const ButtonStub = defineComponent({
  emits: ['click'],
  template: '<button @click="$emit(\'click\')"><slot /></button>'
});

let wrapper: VueWrapper | null = null;

function mountMenu(prefs: ProviderViewPrefs = { ...PROVIDER_VIEW_DEFAULTS }) {
  wrapper = mount(ProviderViewMenu, {
    attachTo: document.body,
    props: { modelValue: prefs },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { OnlineButton: ButtonStub }
    }
  });
  return wrapper;
}

function emitted(wrapper: VueWrapper, event: string): unknown {
  return wrapper.emitted(event)?.at(-1)?.[0];
}

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('ProviderViewMenu', () => {
  it('opens and closes from the trigger, outside click and Escape', async () => {
    mountMenu();
    expect(wrapper!.find('[data-testid="providers-view-menu"]').exists()).toBe(false);

    await wrapper!.get('[data-testid="providers-view"]').trigger('click');
    expect(wrapper!.find('[data-testid="providers-view-menu"]').exists()).toBe(true);

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await wrapper!.vm.$nextTick();
    expect(wrapper!.find('[data-testid="providers-view-menu"]').exists()).toBe(false);

    await wrapper!.get('[data-testid="providers-view"]').trigger('click');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await wrapper!.vm.$nextTick();
    expect(wrapper!.find('[data-testid="providers-view-menu"]').exists()).toBe(false);
  });

  it('selects the layout and clamps size inputs', async () => {
    mountMenu();
    await wrapper!.get('[data-testid="providers-view"]').trigger('click');

    await wrapper!.get('[data-testid="providers-view-list"]').trigger('click');
    expect(emitted(wrapper!, 'update:modelValue')).toMatchObject({ layout: 'list' });

    await wrapper!.get('[data-testid="providers-view-grid"]').trigger('click');
    expect(emitted(wrapper!, 'update:modelValue')).toMatchObject({ layout: 'grid' });

    await wrapper!.get('[data-testid="providers-view-width"]').setValue('999');
    expect(emitted(wrapper!, 'update:modelValue')).toMatchObject({ cardWidth: 360 });

    await wrapper!.get('[data-testid="providers-view-height"]').setValue('1');
    expect(emitted(wrapper!, 'update:modelValue')).toMatchObject({ previewHeight: 60 });
  });

  it('toggles visibility fields and resets', async () => {
    mountMenu();
    await wrapper!.get('[data-testid="providers-view"]').trigger('click');

    await wrapper!.get('[data-testid="providers-view-cover"]').setValue(false);
    expect(emitted(wrapper!, 'update:modelValue')).toMatchObject({ showCover: false });

    await wrapper!.get('[data-testid="providers-view-title"]').setValue(false);
    expect(emitted(wrapper!, 'update:modelValue')).toMatchObject({ showTitle: false });

    await wrapper!.get('[data-testid="providers-view-size"]').setValue(false);
    expect(emitted(wrapper!, 'update:modelValue')).toMatchObject({ showSize: false });

    await wrapper!.get('[data-testid="providers-view-reset"]').trigger('click');
    expect(wrapper!.emitted('reset')).toHaveLength(1);
  });
});
