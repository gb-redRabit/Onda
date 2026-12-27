import { computed, ref } from 'vue';
import type { useI18n } from 'vue-i18n';
import type { PluginUiInfo, usePluginsStore } from '@renderer/stores/plugins';
import type { useUIStore } from '@renderer/stores/ui';
import type { PluginPermissions, PluginSettingField } from '@shared/types/ipc';

interface SettingsPluginsOptions {
  t: ReturnType<typeof useI18n>['t'];
  store: ReturnType<typeof usePluginsStore>;
  ui: ReturnType<typeof useUIStore>;
}

/** Akcje i stan karty Pluginy w Ustawieniach (instalacja, zgody, logi, ustawienia). */
export function useSettingsPlugins(options: SettingsPluginsOptions) {
  const { t, store, ui } = options;
  const guideOpen = ref(false);
  const enableReviewPlugin = ref<PluginUiInfo | null>(null);
  const loading = computed(() => store.loading);

  const statusLabel = (status: string): string => {
    switch (status) {
      case 'loading':
      case 'loaded':
      case 'error':
      case 'new':
        return t(`plugins.status.${status}`);
      default:
        return status;
    }
  };

  const statusClass = (status: string): string => {
    switch (status) {
      case 'loaded':
        return 'bg-success/15 text-success';
      case 'error':
        return 'bg-error/15 text-error';
      case 'loading':
        return 'bg-info/15 text-info';
      default:
        return 'bg-base-content/10 text-base-content/60';
    }
  };

  function onToggle(plugin: PluginUiInfo): void {
    if (plugin.enabled) {
      void store.toggle(plugin.id);
      return;
    }
    enableReviewPlugin.value = plugin;
  }

  async function confirmEnable(): Promise<void> {
    const plugin = enableReviewPlugin.value!;
    enableReviewPlugin.value = null;
    const enabled = await store.approveAndEnable(plugin.id);
    if (!enabled) {
      ui.notify('error', t('plugins.enableFailed'), t('plugins.permissionChangedWarning'));
    }
  }

  async function onInstall(): Promise<void> {
    const result = await store.installFromFolder();
    if (result.success) {
      ui.notify('success', t('plugins.installSuccess'), t('plugins.installDisabledHint'));
    } else if (result.error !== 'cancelled') {
      ui.notify('error', t('plugins.installError'), result.error);
    }
  }

  function isInstalled(id: string): boolean {
    return store.plugins.some((p) => p.id === id);
  }

  function capabilityLabels(permissions: PluginPermissions): string[] {
    const labels: string[] = [];
    if (permissions.storage) labels.push(t('plugins.permissionStorage'));
    if (permissions.notifications) labels.push(t('plugins.permissionNotifications'));
    if (permissions.player) labels.push(t('plugins.permissionPlayer'));
    if (permissions.visual) labels.push(t('plugins.permissionVisual'));
    if (permissions.network?.allow.length) labels.push(t('plugins.permissionNetwork'));
    return labels;
  }

  async function onInstallExample(id: string): Promise<void> {
    const res = await store.installExample(id);
    if (res.success) {
      ui.notify('success', t('plugins.installSuccess'), t('plugins.installDisabledHint'));
    } else ui.notify('error', t('plugins.examplesError'), res.error);
  }

  async function onRefresh(): Promise<void> {
    await store.refresh();
  }

  async function onUninstall(id: string): Promise<void> {
    await store.uninstall(id);
  }

  const openLogs = ref<Set<string>>(new Set());

  function toggleLogs(id: string) {
    const next = new Set(openLogs.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    openLogs.value = next;
  }

  const logsFor = (id: string): string[] => store.logs[id] || [];

  const commandsFor = computed(() => store.commands);

  function testCommand(commandId: string): void {
    store.dispatchCommand(commandId);
  }

  const settingsValue = (pId: string, field: PluginSettingField): unknown => {
    const value = store.settingsOf(pId)[field.key];
    return value === undefined ? field.default : value;
  };

  async function onSettingChange(pId: string, key: string, value: unknown): Promise<void> {
    await store.saveSetting(pId, key, value);
  }

  return {
    guideOpen,
    enableReviewPlugin,
    loading,
    statusLabel,
    statusClass,
    onToggle,
    confirmEnable,
    onInstall,
    isInstalled,
    capabilityLabels,
    onInstallExample,
    onRefresh,
    onUninstall,
    openLogs,
    toggleLogs,
    logsFor,
    commandsFor,
    testCommand,
    settingsValue,
    onSettingChange
  };
}
