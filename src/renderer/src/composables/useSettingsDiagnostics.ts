import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type {
  AppCacheClearResult,
  AppInfo,
  DepSource,
  DepToolPaths,
  IpcPerfSnapshot,
  IpcWarningEntry
} from '@shared/types/ipc';
import { logger } from '@shared/logger';
import { formatBytes } from '@shared/formatBytes';
import { getRendererBootMetrics } from '@renderer/utils/bootMetrics';
import { useUIStore } from '@renderer/stores/ui';
import { usePromptDialog } from '@renderer/composables/usePromptDialog';

/** Stan i akcje karty Diagnostyka w Ustawieniach (dane runtime, logi, cache, reset). */
export function useSettingsDiagnostics() {
  const { t } = useI18n();
  const ui = useUIStore();
  const {
    promptVisible,
    promptIsConfirm,
    promptMessage,
    promptValue,
    showConfirm,
    promptConfirm,
    promptCancel
  } = usePromptDialog();
  const info = ref<AppInfo | null>(null);
  const logs = ref('');
  const resolver = ref<DepToolPaths>([]);
  const warnings = ref<IpcWarningEntry[]>([]);
  const busy = ref(false);
  const cacheBusy = ref(false);
  const lastClear = ref<AppCacheClearResult | null>(null);
  const resetBusy = ref(false);
  const resetting = ref(false);
  const perf = ref<IpcPerfSnapshot | null>(null);
  // Przechwycone raz: renderer oznacza gotowość przy montowaniu App, zanim otworzy się ten widok.
  const rendererBoot = getRendererBootMetrics();

  function bootBarWidth(ms: number): string {
    const max = Math.max(1, ...(perf.value?.phases.map((p) => p.ms) ?? [1]));
    return `${Math.max(2, Math.round((ms / max) * 100))}%`;
  }

  function rendererBarWidth(ms: number): string {
    const max = Math.max(1, ...rendererBoot.phases.map((p) => p.ms));
    return `${Math.max(2, Math.round((ms / max) * 100))}%`;
  }

  onMounted(() => loadAll());

  async function loadAll(): Promise<void> {
    try {
      const [i, l, r, w, p] = await Promise.all([
        window.api?.getAppInfo(),
        window.api?.readLogs(),
        window.api?.getDependencyPaths(),
        window.api?.getRecentWarnings(),
        window.api?.getPerfSnapshot()
      ]);
      if (i) info.value = i;
      if (l !== undefined) logs.value = l;
      if (r) resolver.value = r;
      if (w) warnings.value = w;
      if (p) perf.value = p;
    } catch (e) {
      logger.warn('diagnostics', 'load failed', e);
    }
  }

  function formatTime(at: number): string {
    return new Date(at).toLocaleTimeString();
  }

  function sourceLabel(source: DepSource | null): string {
    if (source === 'bundled') return t('settings.depBundled');
    if (source === 'managed') return t('settings.depManaged');
    if (source === 'system') return t('settings.depSystem');
    return t('settings.depMissing');
  }

  async function refresh(): Promise<void> {
    busy.value = true;
    await loadAll();
    busy.value = false;
  }

  async function onDownload(): Promise<void> {
    await window.api?.downloadLog();
  }

  async function onClear(): Promise<void> {
    if (!(await showConfirm(t('settings.clearLogsConfirm')))) return;
    const ok = await window.api?.clearLogs();
    if (ok) logs.value = '';
  }

  function cacheDetail(result: AppCacheClearResult): string {
    return t('settings.cacheClearedDetail', {
      files: result.filesRemoved,
      size: formatBytes(result.bytesFreed)
    });
  }

  async function onClearCache(): Promise<void> {
    if (cacheBusy.value) return;
    if (!(await showConfirm(t('settings.cacheClearConfirm')))) return;
    cacheBusy.value = true;
    try {
      const res = await window.api?.clearCache();
      if (res?.success) {
        lastClear.value = res;
        ui.notify('success', t('settings.cacheCleared'), cacheDetail(res));
      } else {
        ui.notify('error', t('settings.cacheClearError'), res?.error);
      }
    } catch (e) {
      logger.warn('diagnostics', 'clear cache failed', e);
      ui.notify('error', t('settings.cacheClearError'), String(e));
    } finally {
      cacheBusy.value = false;
    }
  }

  async function onFactoryReset(): Promise<void> {
    const ok = await showConfirm(t('settings.resetFactoryConfirm'));
    if (!ok) return;
    resetBusy.value = true;
    try {
      const res = await window.api?.factoryReset();
      if (res?.success) {
        // Main za chwilę zrestartuje aplikację — utrzymaj kartę w stanie
        // "restarting", zamiast udawać, że operacja jest zakończona.
        resetting.value = true;
        ui.notify('success', t('settings.resetFactoryRestarting'));
      } else {
        resetBusy.value = false;
        ui.notify('error', t('settings.resetFactoryError'), res?.error);
      }
    } catch (e) {
      resetBusy.value = false;
      logger.warn('diagnostics', 'factory reset failed', e);
      ui.notify('error', t('settings.resetFactoryError'), String(e));
    }
  }

  return {
    promptVisible,
    promptIsConfirm,
    promptMessage,
    promptValue,
    promptConfirm,
    promptCancel,
    info,
    logs,
    resolver,
    warnings,
    busy,
    cacheBusy,
    lastClear,
    resetBusy,
    resetting,
    perf,
    rendererBoot,
    bootBarWidth,
    rendererBarWidth,
    formatTime,
    sourceLabel,
    refresh,
    onDownload,
    onClear,
    cacheDetail,
    onClearCache,
    onFactoryReset
  };
}
