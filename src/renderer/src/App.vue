<script setup lang="ts">
import {
  onMounted,
  onBeforeUnmount,
  watch,
  computed,
  defineAsyncComponent,
  ref,
  nextTick
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { i18n, loadLocaleMessages } from './i18n';
import { useSettingsStore } from './stores/settings';
import { usePlayerStore } from './stores/player';
import { useAudioFxStore } from './stores/audioFx';
import { useUIStore } from './stores/ui';
import { useLibraryStore } from './stores/library';
import { matchesShortcut, matchesPluginShortcut, navShortcutBindings } from './utils/shortcuts';
import { useDiscordPresence } from './composables/useDiscordPresence';
import { useCoreSync } from './composables/useCoreSync';
import { isCoreShell, isStandaloneWindowRoute } from './utils/runtimeMode';
import { handlePlayerShortcutKeydown } from './composables/playerShortcutHandler';
import { moduleManager } from './modules/ModuleManager';
import { useAudioPiP } from './composables/useAudioPiP';
import { storeToRefs } from 'pinia';
import { usePluginsStore } from './stores/plugins';
import { getThemeEngine } from './composables/useTheme';
import { useNewVideoNotifications } from './composables/useNewVideoNotifications';
import { useUpdater } from './composables/useUpdater';
import { useMediaSession } from './composables/useMediaSession';
import { useScrobbling } from './composables/useScrobbling';
import { useToolMessages } from './composables/useToolMessages';
import { useSessionPersistence } from './composables/useSessionPersistence';
import { useExternalFileDrop } from './composables/useExternalFileDrop';
import { useAlwaysOnTop } from './composables/useAlwaysOnTop';
import { useAppBootstrap } from './composables/useAppBootstrap';
import { supportsViewTransitions, useViewTransitions } from './composables/useViewTransitions';
import AppMenu from './components/layout/AppMenu.vue';
import DependencyBanner from './components/layout/DependencyBanner.vue';
import UpdateBanner from './components/layout/UpdateBanner.vue';
import Sidebar from './components/layout/Sidebar.vue';
import PlayerBar from './components/layout/PlayerBar.vue';
import StatusBar from './components/layout/StatusBar.vue';
import ErrorBoundary from './components/ErrorBoundary.vue';

const FirstRunWizard = defineAsyncComponent(() => import('./components/FirstRunWizard.vue'));
const QueuePanel = defineAsyncComponent(() => import('./components/player/QueuePanel.vue'));
const SubtitlePanel = defineAsyncComponent(() => import('./components/player/SubtitlePanel.vue'));
const Equalizer = defineAsyncComponent(() => import('./components/player/Equalizer.vue'));
const AppSearch = defineAsyncComponent(() => import('./components/layout/AppSearch.vue'));
const ToastNotification = defineAsyncComponent(() => import('./components/ToastNotification.vue'));
const ContextMenu = defineAsyncComponent(() => import('./components/ContextMenu.vue'));

const settings = useSettingsStore();
const player = usePlayerStore();
const fx = useAudioFxStore();
const ui = useUIStore();
const library = useLibraryStore();
const pluginsStore = usePluginsStore();
const route = useRoute();
const router = useRouter();
// Okna narzędzi/Eksploratora nie potrzebują globalnych efektów aplikacji.
const standaloneShell = isStandaloneWindowRoute();
const audioPip = useAudioPiP({ prewarm: 'track' });
if (!standaloneShell) {
  useNewVideoNotifications();
  useUpdater();
  useScrobbling();
  useDiscordPresence();
}
const mediaSession = standaloneShell ? { dispose: () => {} } : useMediaSession();
if (isCoreShell()) useCoreSync();
useToolMessages();
useViewTransitions(router);
const session = standaloneShell
  ? { restore: async (_router: unknown) => {}, persistNow: () => {} }
  : useSessionPersistence();
const alwaysOnTop = useAlwaysOnTop();
const glassOn = computed(() => (settings.appearance.glassAlpha ?? 100) < 100);
const isNarrowLayout = ref(window.innerWidth < 1200);
// Z View Transitions <transition> Vue jest zbędne (i dublowałoby animację).
const pageTransitionCss = !supportsViewTransitions();

function applyNarrowLayout(width: number): void {
  isNarrowLayout.value = width < 1200;
}

// Okna pomocnicze (eksplorator, podgląd zdjęć) ładują ten sam App.vue, ale nie mogą
// renderować chromu głównego okna (menu, pasek boczny, player) — w przeciwnym razie
// pełnoekranowy lightbox zdjęć otaczał się menu aplikacji.
const isStandaloneWindow = computed(
  () =>
    route.name === 'explorer-window' ||
    route.name === 'image-viewer' ||
    String(route.name ?? '').startsWith('tool-')
);

// Drag&drop z systemu jest globalny, ale okna pomocnicze mają własne strefy.
const { active: externalDropActive } = useExternalFileDrop({
  enabled: () => !isStandaloneWindow.value,
  router
});

// Pin okna to ustawienie globalne, ale okna pomocnicze (eksplorator, podgląd zdjęć)
// nie powinny dziedziczyć przypięcia głównego okna.
watch(
  () => settings.appearance.alwaysOnTop,
  (flag) => {
    if (!isStandaloneWindow.value) void alwaysOnTop.apply(flag);
  }
);

const mainRef = ref<HTMLElement | null>(null);
// Po zmianie trasy przenieś fokus do treści — inaczej klawiatura i czytnik ekranu
// zostają w menu bocznym po nawigacji (WCAG 2.4.3).
watch(
  () => route.name,
  () => {
    void nextTick(() => mainRef.value?.focus());
  }
);

// Przebudowywane tylko przy zmianie skrótów, nie przy każdym naciśnięciu klawisza.
const NAV_ACTIONS: Record<string, string> = {
  settings: '/settings',
  explorer: '/explorer',
  library: '/library',
  home: '/'
};
const navBindings = computed(() => navShortcutBindings(settings.shortcuts, NAV_ACTIONS));

const { appearance: appearanceRef } = storeToRefs(settings);
const theme = getThemeEngine(appearanceRef);

const {
  isWinMaximized,
  start: startBootstrap,
  cleanup: cleanupBootstrap
} = useAppBootstrap({
  router,
  route,
  settings,
  player,
  ui,
  library,
  theme,
  session,
  audioPip,
  alwaysOnTop,
  isStandaloneWindow,
  standaloneShell
});

onMounted(async () => {
  window.addEventListener('resize', onAppResize);
  document.addEventListener('keydown', onGlobalKeydown);
  document.addEventListener('mousedown', onGlobalMouseDown);
  window.addEventListener('blur', onWindowBlur);
  await startBootstrap();
});

onBeforeUnmount(() => {
  moduleManager.deactivateAll();
  mediaSession.dispose();
  theme.dispose();
  document.removeEventListener('keydown', onGlobalKeydown);
  document.removeEventListener('mousedown', onGlobalMouseDown);
  window.removeEventListener('blur', onWindowBlur);
  window.removeEventListener('resize', onAppResize);
  cleanupBootstrap();
});

// Układ wąski zależy od szerokości okna, więc każdy resize przelicza próg.
function onAppResize(): void {
  applyNarrowLayout(window.innerWidth);
}

watch(
  () => settings.appearance.locale,
  async (loc) => {
    await loadLocaleMessages(loc);
    window.api?.send('pip:locale', loc);
    try {
      localStorage.setItem('onda-locale', loc);
    } catch {
      /* noop */
    }
  }
);

watch(
  () => settings.playback.defaultVolume,
  (volume) => player.setVolume(volume)
);

watch(
  () => player.currentTrack,
  (track) => {
    if (!isStandaloneWindow.value && track?.type === 'video' && route.name !== 'player') {
      router.push('/player');
    }
  }
);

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
</script>

<template>
  <div
    data-testid="app-root"
    class="app-root relative flex flex-col h-full w-full overflow-hidden border border-hairline bg-base-200/(--glass-alpha)"
    :class="{ 'is-maximized': isWinMaximized, 'app-root-glass': glassOn }"
  >
    <AppMenu v-if="!isStandaloneWindow" />
    <!-- Ostrzegaj przy każdym uruchomieniu o zależnościach, bez których Onda nie działa.
         Ukryte, gdy kreator jest otwarty (oferuje te same instalacje). -->
    <DependencyBanner v-if="!isStandaloneWindow && !ui.setupWizardVisible" />
    <UpdateBanner v-if="!isStandaloneWindow && !ui.setupWizardVisible" />
    <a
      v-if="!isStandaloneWindow"
      href="#main-content"
      class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-100 focus:px-3 focus:py-2 focus:rounded-field focus:bg-primary focus:text-primary-content"
      >{{ $t('common.skipToContent') }}</a
    >
    <div class="relative flex flex-1 min-h-0">
      <Sidebar v-if="!isStandaloneWindow && settings.appearance.sidebarPosition === 'left'" />
      <main
        id="main-content"
        ref="mainRef"
        tabindex="-1"
        :data-route="route.name"
        class="flex-1 min-w-0 relative overflow-auto flex flex-col outline-hidden"
      >
        <router-view v-slot="{ Component }">
          <transition name="page" mode="out-in" :css="pageTransitionCss">
            <ErrorBoundary>
              <component :is="Component" />
            </ErrorBoundary>
          </transition>
        </router-view>
      </main>
      <!-- Jedna instancja między układami: przełączanie między szerokim a wąskim nie może
           jej odmontować, bo pozycja przewinięcia kolejki zostanie utracona. -->
      <QueuePanel
        v-if="!isStandaloneWindow && player.queueVisible"
        :class="
          isNarrowLayout
            ? 'absolute inset-y-0 right-0 z-30 w-80 max-w-[90vw] fx-depth'
            : 'w-75 shrink-0'
        "
      />
      <SubtitlePanel
        v-if="!isStandaloneWindow && player.subtitlePanelVisible"
        :class="
          isNarrowLayout
            ? 'absolute inset-y-0 right-0 z-30 w-80 max-w-[90vw] fx-depth'
            : 'w-75 shrink-0'
        "
      />
      <Sidebar v-if="!isStandaloneWindow && settings.appearance.sidebarPosition === 'right'" />
      <div v-if="!isStandaloneWindow && fx.equalizerVisible" class="fixed bottom-24 right-6 z-40">
        <Equalizer />
      </div>
      <div
        v-if="!isStandaloneWindow && player.queueVisible && isNarrowLayout"
        class="absolute inset-0 z-20 bg-neutral/35"
        @click.self="player.toggleQueue"
      />
      <div
        v-if="!isStandaloneWindow && player.subtitlePanelVisible && isNarrowLayout"
        class="absolute inset-0 z-20 bg-neutral/35"
        @click.self="player.toggleSubtitlePanel"
      />
    </div>
    <PlayerBar
      v-if="
        !isStandaloneWindow &&
        (player.currentTrack?.type === 'audio' ||
          player.currentTrack?.type === 'stream' ||
          player.streamPending?.type === 'stream') &&
        route.name !== 'player' &&
        route.name !== 'audio'
      "
    />
    <!-- Widoczność należy do settings.statusBar.visible, które StatusBar odczytuje
         sam. To była druga brama, której nic nigdy nie zmieniało. -->
    <StatusBar v-if="!isStandaloneWindow" />

    <AppSearch />
    <ContextMenu />
    <ToastNotification />
    <FirstRunWizard
      v-if="!standaloneShell && ui.setupWizardVisible"
      @close="ui.closeSetupWizard()"
    />

    <!-- Overlay tylko wizualny; przechwytywanie dropu jest na `window`. -->
    <div
      v-if="externalDropActive && !isStandaloneWindow"
      data-testid="external-drop-overlay"
      class="pointer-events-none fixed inset-0 z-200 flex items-center justify-center bg-primary/10 backdrop-blur-sm"
    >
      <div
        class="rounded-box border-2 border-dashed border-primary bg-base-100/85 px-8 py-6 text-center shadow-2xl"
      >
        <p class="text-lg font-semibold text-base-content">{{ $t('common.dropFiles') }}</p>
        <p class="text-xs text-base-content/60 mt-1">{{ $t('common.dropFilesHint') }}</p>
      </div>
    </div>
  </div>
</template>

<style>
.page-enter-active,
.page-leave-active {
  transition: opacity 0.12s ease;
}
.page-enter-from,
.page-leave-to {
  opacity: 0;
}
</style>
