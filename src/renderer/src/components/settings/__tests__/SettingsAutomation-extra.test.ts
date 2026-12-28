import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import SettingsAutomation from '../SettingsAutomation.vue';
import type { AutomationRule } from '@shared/types/automation';

const state = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key
  })
}));

const GroupStub = { template: '<div><slot /></div>' };

const alt: AutomationRule = {
  id: 'r2',
  name: 'Clean',
  enabled: false,
  trigger: 'daily',
  sourceFolder: 'C:/in',
  extensions: [],
  action: 'quarantine'
};

beforeEach(() => {
  (window as unknown as { api: unknown }).api = { invoke: state.invoke };
});

afterEach(() => {
  delete (window as { api?: unknown }).api;
});

describe('SettingsAutomation extra branches', () => {
  it('renders alternate rule fields and handles fallback responses', async () => {
    state.invoke.mockReset().mockImplementation(async (channel: string) => {
      if (channel === 'automation:list') return [alt];
      return undefined;
    });
    const wrapper = mount(SettingsAutomation, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();

    expect(wrapper.text()).toContain('automation.actionQuarantine');
    expect(wrapper.text()).toContain('automation.triggerDaily');
    expect(wrapper.text()).toContain('automation.enable');

    await wrapper.get('[data-testid="automation-trigger"]').setValue('manual');
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(false);
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Clean')!
      .trigger('click');
    expect(
      (wrapper.get('[data-testid="automation-trigger"]').element as HTMLSelectElement).value
    ).toBe('daily');

    await wrapper.get('[data-testid="automation-name"]').setValue('Alt');
    await wrapper.get('[data-testid="automation-source"]').setValue('C:/src');
    await wrapper.get('[data-testid="automation-save"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('automation.saved');

    await wrapper.get('[data-testid="automation-run"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('automation.runResult');

    await wrapper
      .findAll('button')
      .find((button) => button.text().includes('automation.enable'))!
      .trigger('click');
    await flushPromises();

    await wrapper
      .findAll('button')
      .find((button) => button.attributes('aria-label') === 'automation.delete')!
      .trigger('click');
    await flushPromises();
  });

  it('uses the empty list fallback when invoke returns undefined', async () => {
    state.invoke.mockReset().mockResolvedValue(undefined);
    const wrapper = mount(SettingsAutomation, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();
    expect(wrapper.text()).toContain('automation.empty');
  });
});
