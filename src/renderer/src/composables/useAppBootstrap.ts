import { nextTick, ref, type Ref } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import type { useSettingsStore } from '@renderer/stores/settings';
import type { usePlayerStore } from '@renderer/stores/player';
import type { useUIStore } from '@renderer/stores/ui';
import type { useLibraryStore } from '@renderer/stores/library';
import type { getThemeEngine } from '@renderer/composables/useTheme';
import type { useAudioPiP } from '@renderer/composables/useAudioPiP';
import type { useAlwaysOnTop } from '@renderer/composables/useAlwaysOnTop';
import { loadLocaleMessages } from '@renderer/i18n';
import { registerAppIpc } from '@renderer/composables/useAppIpcEvents';
import { moduleManager } from '@renderer/modules/ModuleManager';
import { audioEngine } from '@renderer/modules/audioEngine';
import { markRendererBootPhase, markRendererReady } from '@renderer/utils/bootMetrics';
import { guardBootStep } from '@renderer/utils/bootGuard';
import { isCoreShell } from '@renderer/utils/runtimeMode';
import { logger } from '@shared/logger';

interface AppBootstrapOptions {
  router: Router;
  route: RouteLocationNormalizedLoaded;
  settings: ReturnType<typeof useSettingsStore>;
  player: ReturnType<typeof usePlayerStore>;
  ui: ReturnType<typeof useUIStore>;
  library: ReturnType<typeof useLibraryStore>;
  theme: ReturnType<typeof getThemeEngine>;
  session: { restore: (router: Router) => unknown; persistNow: () => void };
  audioPip: ReturnType<typeof useAudioPiP>;
  alwaysOnTop: ReturnType<typeof useAlwaysOnTop>;
  isStandaloneWindow: Ref<boolean>;
  standaloneShell: boolean;
}

/**
 * Start aplikacji: pasek okna (maksymalizacja), handoff sesji do compactu,
 * kroki bootstrapu chronione `guardBootStep`, rejestracja IPC, gotowość
 * renderera, biblioteka, moduły, rozgrzanie audio, przywracanie sesji i kreator.
 */
export function useAppBootstrap(options: AppBootstrapOptions) {
  const {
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
  } = options;
  const isWinMaximized = ref(false);
  let offMaximized: (() => void) | null = null;
  let offSessionHandoff: (() => void) | null = null;
  let unregisterAppIpc: (() => void) | null = null;

  // Jednorazowa zmiana domyślnej wizualizacji na splash (nowy znak aplikacji).
  // Flaga w localStorage sprawia, że późniejszy świadomy wybór „circle" zostaje uszanowany.
  function migrateSplashDefault(): void {
    const key = 'onda.viz.splash-default-v1';
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    if (settings.playback.visualization.mode === 'circle') {
      settings.updatePlayback({
        visualization: { ...settings.playback.visualization, mode: 'splash' }
      });
      // Nie czekaj na debounce — flaga w localStorage już jest, więc przerwany start
      // nie może zostawić starego trybu na stałe.
      settings.saveImmediate();
    }
  }

  async function start(): Promise<void> {
    offMaximized =
      window.api?.on('window:maximized', (val: unknown) => {
        isWinMaximized.value = !!val;
      }) ?? null;
    // Przed automatycznym restartem do compactu main czeka na synchroniczny zapis
    // sesji (utwór + kolejka), żeby nowy proces mógł ją odtworzyć.
    offSessionHandoff =
      window.api?.on('app:prepare-session-handoff', () => {
        session.persistNow();
        window.api?.send('app:session-handoff-ready');
      }) ?? null;
    // Ustawienia mogą już się ładować (uruchomione w main.ts przed mountem). Każdy
    // krok jest chroniony, żeby pojedyncza awaria nie powstrzymała renderera przed
    // osiągnięciem `app:rendererReady` (main trzyma splash do 30-sekundowego watchdoga).
    const onBootStepError = (e: unknown): void =>
      logger.error('App', 'boot step failed — continuing with defaults', e);
    await guardBootStep(async () => {
      if (!settings.isLoaded) await settings.load();
    }, onBootStepError);
    await guardBootStep(migrateSplashDefault, onBootStepError);
    await guardBootStep(() => theme.applyTheme(), onBootStepError);
    await guardBootStep(async () => {
      if (!isStandaloneWindow.value) await alwaysOnTop.init();
    }, onBootStepError);
    await guardBootStep(() => loadLocaleMessages(settings.appearance.locale), onBootStepError);
    markRendererBootPhase('renderer: settings and locale ready');
    // Biblioteka nie może wstrzymywać splashu: odczyt startuje równolegle z resztą
    // bootstrapu, a wynik jest oczekiwany dopiero po zgłoszeniu gotowości (main zamyka
    // splash wcześniej). Czas startu nie rośnie już liniowo z rozmiarem biblioteki.
    const libraryReady = standaloneShell
      ? Promise.resolve()
      : library.loadFromDisk().catch(onBootStepError);
    // Ustawienia → Odtwarzanie → domyślna głośność to głośność, z którą startuje aplikacja.
    await guardBootStep(() => player.setVolume(settings.playback.defaultVolume), onBootStepError);
    await guardBootStep(() => {
      audioPip.dock.value = settings.appearance.audioPipDock;
      audioPip.setAutoShow(settings.appearance.audioPipAutoShow);
    }, onBootStepError);

    // Zarejestruj globalne nasłuchy IPC ZANIM zgłosimy gotowość i pokażemy okno.
    // Wcześniej działo się to dopiero po `await libraryReady`, więc przy dużej
    // bibliotece klawisze mediów i akcje z tray nie reagowały przez kilka sekund po
    // pokazaniu okna (wyglądało to jak awaria).
    unregisterAppIpc = registerAppIpc({ player, router, route });

    // Zgłoś gotowość, gdy tylko powłoka jest wystrojona, zlokalizowana i namalowana —
    // main zamyka wtedy splash i pokazuje okno. Aktywacja modułów, rozgrzewanie audio,
    // przywracanie sesji i kreator pierwszego uruchomienia nie mogą go wstrzymywać.
    await nextTick();
    markRendererBootPhase('renderer: UI ready');
    markRendererReady();
    // Poczekaj na skomponowaną klatkę: okno jest przezroczyste (+ akryl na
    // Windows), więc pokazanie go przed pierwszym malowaniem błyska rozmytym pulpitem.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    void window.api?.invoke('app:rendererReady').catch(onBootStepError);
    // Czekamy na bibliotekę dopiero teraz — splash i pierwsze malowanie już nie czekają.
    await libraryReady;
    markRendererBootPhase('renderer: library ready');

    if (!moduleManager.getActive()) {
      await moduleManager.switchTo('home');
    }
    markRendererBootPhase('renderer: modules ready');

    // Utwórz AudioContext z wyprzedzeniem w czasie bezczynności, żeby pierwszego kliknięcia play nie
    // blokował jednorazowy koszt tworzenia kontekstu.
    if (!isCoreShell() && !standaloneShell) {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => audioEngine.warmUp(), { timeout: 2000 });
      } else {
        setTimeout(() => audioEngine.warmUp(), 1000);
      }
    }

    // Przywróć ostatnio odtwarzany utwór + kolejkę (opcjonalnie przez ustawienia).
    if (!isStandaloneWindow.value && settings.general.restoreSession) {
      void session.restore(router);
    }

    // Kreator pierwszego uruchomienia (jednorazowo). Można go powtórzyć z Ustawień / wyszukiwania. Flaga
    // żyje teraz w ustawieniach, więc jest objęta eksportem/importem; zmigruj jednorazowo
    // starą wartość localStorage, żeby istniejące profile nie zobaczyły kreatora ponownie.
    try {
      if (!settings.general.firstRunDone && localStorage.getItem('onda-first-run-done')) {
        settings.updateGeneral({ firstRunDone: true });
      }
    } catch {
      /* pamięć niedostępna */
    }
    if (!settings.general.firstRunDone) ui.openSetupWizard();
  }

  function cleanup(): void {
    offMaximized?.();
    offSessionHandoff?.();
    unregisterAppIpc?.();
  }

  return { isWinMaximized, start, cleanup };
}
