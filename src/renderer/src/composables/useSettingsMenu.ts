import { nextTick, ref, watch } from 'vue';
import type { useSettingsStore } from '@renderer/stores/settings';
import type { useUIStore } from '@renderer/stores/ui';
import { logger } from '@shared/logger';

interface SettingsMenuOptions {
  settings: ReturnType<typeof useSettingsStore>;
  ui: ReturnType<typeof useUIStore>;
  showConfirm: (message: string) => Promise<boolean>;
  t: (key: string) => string;
}

/**
 * Menu „more" w nagłówku ustawień (WAI-ARIA: fokus, strzałki, Home/End, Esc,
 * zamykanie poza menu) oraz akcje eksportu/importu/resetu ustawień.
 */
export function useSettingsMenu(options: SettingsMenuOptions) {
  const { settings, ui, showConfirm, t } = options;
  const menuOpen = ref(false);
  const menuRef = ref<HTMLElement | null>(null);

  function onMenuDocClick(e: MouseEvent): void {
    if (!menuOpen.value) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-testid="settings-more"], [data-testid="settings-menu"]')) return;
    menuOpen.value = false;
  }

  function onMenuDocKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && menuOpen.value) menuOpen.value = false;
  }

  watch(menuOpen, async (open) => {
    if (!open) return;
    await nextTick();
    menuRef.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  });

  function onMenuKeydown(e: KeyboardEvent): void {
    const menu = menuRef.value;
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      menuOpen.value = false;
    }
  }

  async function onReset(): Promise<void> {
    const ok = await showConfirm(t('settings.resetConfirm'));
    if (!ok) return;
    settings.resetToDefaults();
    ui.notify('success', t('settings.reset'), t('settings.importSuccess'));
  }

  async function onExport(): Promise<void> {
    try {
      const result = await window.api?.invoke('settings:export');
      if (result?.success) {
        ui.notify('success', t('settings.exportSuccess'));
      } else if (result && !result.canceled) {
        ui.notify('error', t('settings.exportError'), result.error);
      }
    } catch (e) {
      logger.error('Settings', 'export failed', e);
      ui.notify('error', t('settings.exportError'));
    }
  }

  async function onImport(): Promise<void> {
    try {
      const result = await window.api?.invoke('settings:import');
      if (result?.success && result.data) {
        settings.applyImported(result.data);
        ui.notify('success', t('settings.importSuccess'));
      } else if (result && !result.canceled) {
        ui.notify('error', t('settings.importError'), result.error);
      }
    } catch (e) {
      logger.error('Settings', 'import failed', e);
      ui.notify('error', t('settings.importError'));
    }
  }

  function onMenuAction(action: 'export' | 'import' | 'reset'): void {
    menuOpen.value = false;
    if (action === 'export') void onExport();
    else if (action === 'import') void onImport();
    else void onReset();
  }

  return {
    menuOpen,
    menuRef,
    onMenuDocClick,
    onMenuDocKeydown,
    onMenuKeydown,
    onMenuAction,
    onReset
  };
}
