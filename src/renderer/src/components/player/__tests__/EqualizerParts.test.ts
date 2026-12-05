import { afterEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import type { EqBand } from '@renderer/utils/constants/audio';
import EqualizerToolbar from '../EqualizerToolbar.vue';
import EqualizerSliders from '../EqualizerSliders.vue';
import EqualizerPresets from '../EqualizerPresets.vue';
import EqualizerCurve from '../EqualizerCurve.vue';

const global = { mocks: { $t: (key: string) => key } };

let wrapper: VueWrapper | null = null;
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

function band(over: Partial<EqBand> = {}): EqBand {
  return { frequency: 1000, gain: 0, type: 'peaking', enabled: true, q: 1, ...over };
}

describe('EqualizerToolbar', () => {
  it('renders active toggles and emits every action', async () => {
    wrapper = mount(EqualizerToolbar, {
      props: {
        enabled: true,
        mono: true,
        night: true,
        snap: true,
        multicolor: true,
        showControls: true,
        canAddBand: false
      },
      global
    });

    for (const id of [
      'eq-power',
      'eq-mono',
      'eq-night',
      'eq-snap',
      'eq-multicolor',
      'eq-toggle-controls'
    ]) {
      await wrapper.get(`[data-testid="${id}"]`).trigger('click');
    }
    await wrapper.get('[aria-label="equalizer.reset"]').trigger('click');

    expect(wrapper.get('[data-testid="eq-power"]').attributes('aria-pressed')).toBe('true');
    expect(wrapper.get('[data-testid="eq-add-band"]').attributes('disabled')).toBeDefined();
    expect(wrapper.emitted('toggle-enabled')).toHaveLength(1);
    expect(wrapper.emitted('toggle-mono')).toHaveLength(1);
    expect(wrapper.emitted('toggle-night')).toHaveLength(1);
    expect(wrapper.emitted('toggle-snap')).toHaveLength(1);
    expect(wrapper.emitted('toggle-multicolor')).toHaveLength(1);
    expect(wrapper.emitted('toggle-controls')).toHaveLength(1);
    expect(wrapper.emitted('reset')).toHaveLength(1);
  });

  it('emits add-band when the limit allows it', async () => {
    wrapper = mount(EqualizerToolbar, {
      props: {
        enabled: false,
        mono: false,
        night: false,
        snap: false,
        multicolor: false,
        showControls: false,
        canAddBand: true
      },
      global
    });

    await wrapper.get('[data-testid="eq-add-band"]').trigger('click');
    expect(wrapper.emitted('add-band')).toHaveLength(1);
    expect(wrapper.get('[data-testid="eq-toggle-controls"]').attributes('title')).toBe(
      'equalizer.showControls'
    );
  });
});

describe('EqualizerSliders', () => {
  it('renders signed preamp and emits range values', async () => {
    wrapper = mount(EqualizerSliders, {
      props: { preamp: 5, delayMs: 250 },
      global
    });

    expect(wrapper.text()).toContain('+5');
    expect(wrapper.text()).toContain('250');

    const preamp = wrapper.get('[data-testid="eq-preamp"]');
    (preamp.element as HTMLInputElement).value = '7';
    await preamp.trigger('input');
    const delay = wrapper.get('[data-testid="eq-audio-delay"]');
    (delay.element as HTMLInputElement).value = '30';
    await delay.trigger('input');

    expect(wrapper.emitted('preamp')).toEqual([[7]]);
    expect(wrapper.emitted('delay')).toEqual([[30]]);
  });
});

describe('EqualizerPresets', () => {
  function mountPresets(active = 'Mine', naming = true) {
    return mount(EqualizerPresets, {
      props: {
        builtInNames: ['flat'],
        userPresets: { Mine: {} },
        labels: { flat: 'Flat' },
        active,
        naming,
        presetName: 'Draft',
        canSave: true
      },
      global
    });
  }

  it('renders active user preset and emits preset actions', async () => {
    wrapper = mountPresets();

    expect(wrapper.get('[data-testid="eq-user-preset-Mine"]').classes()).toContain('bg-primary');
    await wrapper.get('[data-testid="eq-preset-flat"]').trigger('click');
    await wrapper.get('[data-testid="eq-user-preset-Mine"]').trigger('click');
    await wrapper.get('[data-testid="eq-user-preset-Mine"]').trigger('contextmenu');
    await wrapper.get('[data-testid="eq-save-preset"]').trigger('click');
    await wrapper.get('[data-testid="eq-export"]').trigger('click');
    await wrapper.get('[data-testid="eq-import"]').trigger('click');

    const input = wrapper.get('[data-testid="eq-preset-name-input"]');
    (input.element as HTMLInputElement).value = 'New';
    await input.trigger('input');
    await input.trigger('keydown', { key: 'Enter' });
    await wrapper.get('[data-testid="eq-preset-name"]').trigger('keydown', { key: 'Escape' });
    await wrapper.get('[data-testid="eq-preset-name-confirm"]').trigger('click');
    await wrapper.get('[data-testid="eq-preset-name-cancel"]').trigger('click');

    expect(wrapper.emitted('select')).toEqual([['flat'], ['Mine']]);
    expect(wrapper.emitted('delete')).toEqual([['Mine']]);
    expect(wrapper.emitted('save')).toHaveLength(1);
    expect(wrapper.emitted('export')).toHaveLength(1);
    expect(wrapper.emitted('import')).toHaveLength(1);
    expect(wrapper.emitted('preset-name')).toEqual([['New']]);
    expect(wrapper.emitted('confirm-save')).toHaveLength(2);
    expect(wrapper.emitted('cancel-save')).toHaveLength(2);
  });

  it('shows the custom badge and hides naming when inactive', () => {
    wrapper = mountPresets('custom', false);

    expect(wrapper.find('[data-testid="eq-preset-custom"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="eq-preset-name"]').exists()).toBe(false);
  });
});

describe('EqualizerCurve', () => {
  function mountCurve(over: Record<string, unknown> = {}) {
    return mount(EqualizerCurve, {
      props: {
        bands: [band(), band({ frequency: 2000, enabled: false })],
        bandTypes: ['peaking', 'lowshelf'],
        color: (index: number) => `color-${index}`,
        typeLabel: (type: string) => `type:${type}`,
        preamp: 2,
        curvePath: 'M0 0',
        zeroLineY: 50,
        spectrumPath: '',
        hoverBand: 0,
        draggingBand: 0,
        menuBand: 0,
        menuBelow: false,
        ...over
      },
      global
    });
  }

  it('renders the menu, emits type/remove and reports its root element', async () => {
    wrapper = mountCurve();
    await wrapper.vm.$nextTick();

    const ready = wrapper.emitted('ready') as [[HTMLElement | null]][];
    expect(ready).toHaveLength(1);
    expect(ready[0]![0]).toBe(wrapper.find('[data-testid="eq-curve"]').element);

    const typeButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().startsWith('type:'));
    await typeButtons[1]!.trigger('click');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'equalizer.removeBand')!
      .trigger('click');

    expect(wrapper.emitted('set-type')).toEqual([[0, 'lowshelf']]);
    expect(wrapper.emitted('remove')).toEqual([[0]]);
    expect(wrapper.findAll('.w-5.h-5')).toHaveLength(2);
    expect(wrapper.html()).toContain('opacity: 0.35');
  });

  it('positions the menu below when there is room', async () => {
    wrapper = mountCurve({ menuBelow: true });
    await wrapper.vm.$nextTick();

    const menu = wrapper.findAll('div').find((node) => node.classes().includes('w-36'))!;
    expect(menu.attributes('style')).toContain('translate(-50%, 14px)');
  });

  it('handles a null menu, a missing band and unmount cleanup', () => {
    wrapper = mountCurve({
      menuBand: null,
      spectrumPath: 'M1 1',
      hoverBand: null,
      draggingBand: null
    });
    expect(wrapper.find('[data-testid="eq-curve"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('equalizer.removeBand');

    wrapper.unmount();
    wrapper = null;

    wrapper = mountCurve({ menuBand: 0, bands: [] });
    expect(wrapper.text()).not.toContain('equalizer.removeBand');
  });

  it('forwards pointer, double click and context events', async () => {
    wrapper = mountCurve({ menuBand: null });
    const marker = wrapper.findAll('.w-5.h-5')[0]!;

    await marker.trigger('pointerdown');
    await marker.trigger('pointermove');
    await marker.trigger('pointerup');
    await marker.trigger('pointercancel');
    await marker.trigger('dblclick');
    await marker.trigger('contextmenu');
    await wrapper.get('[data-testid="eq-curve"]').trigger('dblclick');

    expect(wrapper.emitted('marker-down')).toHaveLength(1);
    expect(wrapper.emitted('marker-move')).toHaveLength(1);
    expect(wrapper.emitted('marker-up')).toHaveLength(2);
    expect(wrapper.emitted('marker-dblclick')).toEqual([[0]]);
    expect(wrapper.emitted('marker-context')).toHaveLength(1);
    expect(wrapper.emitted('curve-dblclick')).toHaveLength(1);
  });
});
