import { computed } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import { i18n } from '@renderer/i18n';
import {
  matchesShortcut,
  matchesPluginShortcut,
  navShortcutBindings
} from '@renderer/utils/shortcuts';
import { handlePlayerShortcutKeydown } from '@renderer/composables/playerShortcutHandler';
import type { useSettingsStore } from '@renderer/stores/settings';
import type { useUIStore } from '@renderer/stores/ui';
import type { usePluginsStore } from '@renderer/stores/plugins';
import type { usePlayerStore } from '@renderer/stores/player';

interface AppShortcutsOptions {
  settings: ReturnType<typeof useSettingsStore>;
  ui: ReturnType<typeof useUIStore>;
  pluginsStore: ReturnType<typeof usePluginsStore>;
  route: RouteLocationNormalizedLoaded;
  router: Router;
  player: ReturnType<typeof usePlayerStore>;
}

/** Globalne skr?ty aplikacji, zamykanie menu i autopauza po utracie fokusu. */
export function useAppShortcuts(options: AppShortcutsOptions) {
  const { settings, ui, pluginsStore, route, router, player } = options;

  // Przebudowywane tylko przy zmianie skrótów, nie przy każdym naciśnięciu klawisza.
  const NAV_ACTIONS: Record<string, string> = {
    settings: '/settings',
    explorer: '/explorer',
    library: '/library',
    home: '/'
  };
  const navBindings = computed(() => navShortcutBindings(settings.shortcuts, NAV_ACTIONS));

  function onGlobalKeydown(e: KeyboardEvent) {
    const searchShortcut = settings.shortcuts['search'];
    const viewSearchShortcut = settings.shortcuts['view-search'];
    if (searchShortcut && matchesShortcut(searchShortcut, e)) {
      e.preventDefault();
      if (!document.querySelector('input:focus, textarea:focus')) {
        ui.toggleGlobalSearch();
      }
      return;
    }
    if (viewSearchShortcut && matchesShortcut(viewSearchShortcut, e)) {
      const activeEl = document.activeElement as HTMLElement | null;
      const inInput = !!document.querySelector('input:focus, textarea:focus');
      if (!inInput) {
        e.preventDefault();
        if (['library', 'explorer', 'downloads'].includes(route.name as string)) {
          ui.toggleViewSearch();
        } else {
          // Strona główna / ustawienia nie mają wyszukiwania widoku — powiedz o tym zamiast to połykać.
          ui.notify('info', i18n.global.t('menu.viewSearchUnavailable'));
        }
      } else if (activeEl?.tagName === 'INPUT' && activeEl.closest('[data-app-search]')) {
        e.preventDefault();
        ui.openSearch('view');
      }
      return;
    }
    // Skróty nawigacji (ustawienia / eksplorator / biblioteka / strona główna) — powiązane z
    // ich edytowalnymi wpisami w Ustawienia → Skróty.
    if (!document.body.dataset.shortcutRecording) {
      for (const { shortcut, path } of navBindings.value) {
        if (matchesShortcut(shortcut, e)) {
          if (!document.querySelector('input:focus, textarea:focus')) {
            e.preventDefault();
            router.push(path);
          }
          return;
        }
      }
    }

    if (e.key === 'Escape') {
      ui.hideContextMenu();
      ui.closeSearch();
    }

    // Skróty komend pluginów (registerCommand({ shortcut })).
    if (!document.querySelector('input:focus, textarea:focus')) {
      const normalized = matchesPluginShortcut(e);
      if (normalized && pluginsStore.dispatchShortcut(normalized)) {
        e.preventDefault();
        return;
      }
    }

    // Skróty odtwarzania (widok /player). Nasłuch żyje tutaj — na poziomie aplikacji,
    // zarejestrowany raz — więc klawisze działają niezależnie od montowania/odmontowywania widoków;
    // PlayerView tylko użycza swojego kontekstu akcji przez setPlayerShortcutCtx().
    handlePlayerShortcutKeydown(e);
  }

  function onGlobalMouseDown(e: MouseEvent) {
    const target = e.target as Node;
    // Podmenu jest teleportowane do body i nie leży w `#context-menu`, więc
    // mousedown w jego pozycję nie może zamykać menu przed wykonaniem akcji.
    const inMenu = document.getElementById('context-menu')?.contains(target) ?? false;
    const inSubmenu = document.getElementById('context-submenu')?.contains(target) ?? false;
    if (!inMenu && !inSubmenu) ui.hideContextMenu();
  }

  function onWindowBlur() {
    if (settings.playback.autoPauseOnFocusLoss && player.isPlaying) {
      player.pause();
    }
  }

  return { onGlobalKeydown, onGlobalMouseDown, onWindowBlur };
}
