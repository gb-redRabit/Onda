import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import SettingsQuarantine from '../SettingsQuarantine.vue';

const state = vi.hoisted(() => ({
  invoke: vi.fn(),
  settings: null as any
}));

vi.mock('@renderer/stores/settings', () => ({ useSettingsStore: () => state.settings }));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const GroupStub = { template: '<div><slot /></div>' };

const item = {
  id: 'q1',
  originalPath: 'C:/music/a.mp3',
  name: 'a.mp3',
  size: 1024,
  quarantinedAt: 1700000000000
};

beforeEach(() => {
  state.settings = { general: { quarantineRetentionDays: 30 }, updateGeneral: vi.fn() };
  state.invoke.mockReset().mockImplementation(async (channel: string) => {
    if (channel === 'fs:quarantine:list') return [item];
    if (channel === 'fs:quarantine:restore') return { success: true, path: item.originalPath };
    if (channel === 'fs:quarantine:purge') return true;
    return null;
  });
  (window as unknown as { api: unknown }).api = { invoke: state.invoke };
});

afterEach(() => {
  delete (window as { api?: unknown }).api;
});

describe('SettingsQuarantine', () => {
  it('lists items, restores and purges them', async () => {
    const wrapper = mount(SettingsQuarantine, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();

    expect(wrapper.text()).toContain('a.mp3');
    expect(wrapper.text()).toContain('C:/music/a.mp3');

    await wrapper.get('[data-testid="quarantine-restore"]').trigger('click');
    await flushPromises();
    expect(state.invoke).toHaveBeenCalledWith('fs:quarantine:restore', 'q1');
    expect(state.invoke).toHaveBeenCalledWith('fs:quarantine:list');

    await wrapper.get('[data-testid="quarantine-purge"]').trigger('click');
    await flushPromises();
    expect(state.invoke).toHaveBeenCalledWith('fs:quarantine:purge', 'q1');

    await wrapper.get('[data-testid="quarantine-refresh"]').trigger('click');
    await flushPromises();
    expect(
      state.invoke.mock.calls.filter((call) => call[0] === 'fs:quarantine:list').length
    ).toBeGreaterThan(1);
  });

  it('keeps the list when restore fails or is cancelled', async () => {
    state.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'fs:quarantine:list') return [item];
      if (channel === 'fs:quarantine:restore') return { success: false };
      if (channel === 'fs:quarantine:purge') return false;
      return null;
    });
    const wrapper = mount(SettingsQuarantine, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();
    await wrapper.get('[data-testid="quarantine-restore"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="quarantine-purge"]').trigger('click');
    await flushPromises();
    const listCalls = state.invoke.mock.calls.filter((call) => call[0] === 'fs:quarantine:list');
    expect(listCalls).toHaveLength(1);
  });

  it('shows the empty state when no items are stored', async () => {
    state.invoke.mockResolvedValueOnce([]);
    const wrapper = mount(SettingsQuarantine, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();
    expect(wrapper.find('[data-testid="quarantine-empty"]').exists()).toBe(true);

    state.invoke.mockResolvedValueOnce(undefined);
    await wrapper.get('[data-testid="quarantine-refresh"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="quarantine-empty"]').exists()).toBe(true);
  });
  it('asks for confirmation before permanently deleting an item', async () => {
    const showConfirm = vi.fn(async () => false);
    const wrapper = mount(SettingsQuarantine, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { SettingsGroup: GroupStub },
        provide: { showConfirm }
      }
    });
    await flushPromises();

    await wrapper.get('[data-testid="quarantine-purge"]').trigger('click');
    await flushPromises();

    expect(showConfirm).toHaveBeenCalledWith('quarantine.purgeConfirm');
    expect(state.invoke).not.toHaveBeenCalledWith('fs:quarantine:purge', 'q1');
  });

  it('updates the retention days setting and clamps invalid input', async () => {
    const wrapper = mount(SettingsQuarantine, {
      global: { mocks: { $t: (key: string) => key }, stubs: { SettingsGroup: GroupStub } }
    });
    await flushPromises();
    const input = wrapper.get('[data-testid="quarantine-retention"]');
    await input.setValue('14');
    await input.trigger('change');
    expect(state.settings.updateGeneral).toHaveBeenCalledWith({ quarantineRetentionDays: 14 });
    await input.setValue('999');
    await input.trigger('change');
    expect(state.settings.updateGeneral).toHaveBeenLastCalledWith({ quarantineRetentionDays: 365 });
    await input.setValue('');
    await input.trigger('change');
    expect(state.settings.updateGeneral).toHaveBeenLastCalledWith({ quarantineRetentionDays: 30 });
  });
});
