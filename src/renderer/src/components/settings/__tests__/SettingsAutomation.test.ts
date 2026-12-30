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

const rule: AutomationRule = {
  id: 'r1',
  name: 'Move files',
  enabled: true,
  trigger: 'manual',
  sourceFolder: 'C:/in',
  extensions: ['mp3'],
  action: 'move',
  targetFolder: 'C:/out'
};

beforeEach(() => {
  state.invoke.mockReset().mockImplementation(async (channel: string) => {
    if (channel === 'automation:list') return [rule];
    if (channel === 'automation:save') return [rule];
    if (channel === 'automation:delete') return [];
    if (channel === 'automation:run') return { matched: 2, moved: 2, failed: 0, errors: [] };
    return [];
  });
  (window as unknown as { api: unknown }).api = { invoke: state.invoke };
});

afterEach(() => {
  delete (window as { api?: unknown }).api;
});

describe('SettingsAutomation', () => {
  it('creates, edits, toggles, runs and deletes rules', async () => {
    const wrapper = mount(SettingsAutomation, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();
    expect(wrapper.text()).toContain('Move files');
    expect(wrapper.text()).toContain('mp3');

    // Empty draft cannot be saved.
    await wrapper.get('[data-testid="automation-save"]').trigger('click');
    expect(state.invoke).not.toHaveBeenCalledWith('automation:save', expect.anything());

    await wrapper.get('[data-testid="automation-name"]').setValue('Rule A');
    await wrapper.get('[data-testid="automation-source"]').setValue('C:/src');
    await wrapper.get('[data-testid="automation-extensions"]').setValue('.mp3, flac');
    await wrapper.get('[data-testid="automation-target"]').setValue('C:/dst');
    await wrapper.get('[data-testid="automation-save"]').trigger('click');
    await flushPromises();
    expect(state.invoke).toHaveBeenCalledWith(
      'automation:save',
      expect.objectContaining({
        name: 'Rule A',
        sourceFolder: 'C:/src',
        targetFolder: 'C:/dst',
        extensions: ['.mp3', 'flac']
      })
    );

    // Quarantine action hides the target folder field and works without it.
    await wrapper.get('[data-testid="automation-name"]').setValue('Quarantine');
    await wrapper.get('[data-testid="automation-source"]').setValue('C:/src');
    await wrapper.get('[data-testid="automation-action"]').setValue('quarantine');
    expect(wrapper.find('[data-testid="automation-target"]').exists()).toBe(false);
    await wrapper.get('[data-testid="automation-save"]').trigger('click');
    await flushPromises();
    expect(state.invoke).toHaveBeenCalledWith(
      'automation:save',
      expect.objectContaining({ action: 'quarantine' })
    );

    // Edit loads the rule into the form.
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Move files')!
      .trigger('click');
    expect((wrapper.get('[data-testid="automation-name"]').element as HTMLInputElement).value).toBe(
      'Move files'
    );

    // Clear reset.
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('automation.clear'))!
      .trigger('click');
    expect((wrapper.get('[data-testid="automation-name"]').element as HTMLInputElement).value).toBe(
      ''
    );

    // Enable/disable, run and delete existing rule.
    const disable = wrapper.findAll('button').find((b) => b.text().includes('automation.disable'))!;
    await disable.trigger('click');
    await flushPromises();
    expect(state.invoke).toHaveBeenCalledWith('automation:save', { ...rule, enabled: false });

    await wrapper.get('[data-testid="automation-run"]').trigger('click');
    await flushPromises();
    expect(state.invoke).toHaveBeenCalledWith('automation:run', 'r1');
    expect(wrapper.text()).toContain('automation.runResult');

    const removeButton = wrapper
      .findAll('button')
      .find((b) => b.attributes('aria-label') === 'automation.delete')!;
    await removeButton.trigger('click');
    await flushPromises();
    expect(state.invoke).toHaveBeenCalledWith('automation:delete', 'r1');
  });

  it('reports rejected rules and asks before deleting a rule', async () => {
    const showConfirm = vi.fn(async () => false);
    const wrapper = mount(SettingsAutomation, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { SettingsGroup: GroupStub },
        provide: { showConfirm }
      }
    });
    await flushPromises();

    await wrapper.get('[data-testid="automation-name"]').setValue('Bad');
    await wrapper.get('[data-testid="automation-source"]').setValue('C:/src');
    await wrapper.get('[data-testid="automation-target"]').setValue('C:/dst');
    await wrapper.get('[data-testid="automation-save"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('automation.invalidFolder');

    const removeButton = wrapper
      .findAll('button')
      .find((button) => button.attributes('aria-label') === 'automation.delete')!;
    await removeButton.trigger('click');
    await flushPromises();
    expect(showConfirm).toHaveBeenCalledWith(expect.stringContaining('automation.deleteConfirm'));
    expect(state.invoke).not.toHaveBeenCalledWith('automation:delete', 'r1');
  });

  it('shows save/run failures and the empty state', async () => {
    state.invoke.mockReset().mockImplementation(async (channel: string) => {
      if (channel === 'automation:list') return [];
      if (channel === 'automation:save') throw new Error('nope');
      if (channel === 'automation:run') throw new Error('nope');
      return [];
    });
    const wrapper = mount(SettingsAutomation, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();
    expect(wrapper.text()).toContain('automation.empty');

    await wrapper.get('[data-testid="automation-name"]').setValue('Bad');
    await wrapper.get('[data-testid="automation-source"]').setValue('C:/src');
    await wrapper.get('[data-testid="automation-save"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('automation.failed');

    state.invoke.mockImplementationOnce(async () => [rule]);
    const second = mount(SettingsAutomation, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();
    state.invoke.mockRejectedValueOnce(new Error('run failed'));
    await second.get('[data-testid="automation-run"]').trigger('click');
    await flushPromises();
    expect(second.text()).toContain('automation.failed');
  });
});
