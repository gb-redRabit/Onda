import { app, globalShortcut } from 'electron';
import { logger } from '../../shared/logger';
import { getStore } from '../ipc/cover/cover-cache';
import { getExtraRoots } from '../media/media-server';
import { closeLoginWindow } from '../youtube/youtube-auth';
import { cleanupAllYtAuthTemp } from '../youtube/youtube-auth-session';
import { closeProviderLoginWindow } from '../ipc/providers/provider-login';
import { stopSubscriptionChecker } from '../ipc/subscriptions/subscription-checker';
import { stopLinkSubsChecker } from '../ipc/providers/remote-subs-checker';
import { flushLogWrites } from '../log-file';
import { flushLibraryScanned, flushStats } from '../ipc/library/library-store';
import { flushPlaylists } from '../ipc/library/playlist-store';
import { flushPlaybackPositions } from '../ipc/playback-handlers';
import { flushQueueNow } from '../downloads/download-manager';
import { flushProviderCache } from '../ipc/providers/provider-cache';
import { flushCoverMapWrite } from '../ipc/cover/cover-map';
import { flushStreamCache } from '../ipc/youtube/youtube-stream-cache';
import { stopLibraryWatcher } from '../ipc/library/library-watcher';
import { cancelLibraryLoudness } from '../ipc/library/library-handlers';
import { cancelAllMediaConvert } from '../tools/media-convert';
import { cancelAllMediaJobs } from '../tools/video-clip-job';
import { cancelAllBatchImages } from '../tools/batch-images';
import { cancelAllWaveformDecodes } from '../ipc/media/waveform';
import { abortAllDependencies } from '../ipc/dependency/dependency-download';
import { jobs, jobAbortControllers } from '../downloads/download-state';
import { killDownloadProcess } from '../downloads/kill-download-process';
import { killActiveChildren } from '../utils/exec';
import { shutdownDiscord } from '../discord/rich-presence';

// Górny limit opróżniania persystencji przy wyjściu. Bez niego zawieszony flush
// (np. niedostępny dysk sieciowy) blokowałby `app.quit()` na zawsze, zostawiając
// proces-widmo w tle.
const SHUTDOWN_FLUSH_TIMEOUT_MS = 5000;

export interface ShutdownDeps {
  /** Zamknięcie serwera mediów; `null`, gdy nie został utworzony. */
  getMediaServer: () => { close: () => void } | null;
  /** Prosi renderer o `app:stop` wszystkich wtyczek i czeka na potwierdzenie. */
  requestPluginShutdown?: () => Promise<void>;
}

/**
 * Łagodne wyłączanie. `will-quit` jest synchroniczne: pętla zdarzeń Node jest
 * rozbierana, gdy tylko listener zwróci, więc asynchroniczne opróżnienia
 * rozpoczęte tam nigdy się nie kończą — ostatnie debounce'owane zapisy przepadają,
 * pliki .tmp mogą zostać, a pliki biblioteki/statystyk mogą pozostać w połowie
 * zapisane. Opóźnij wyjście raz na `before-quit`, zaczekaj na każde opróżnienie,
 * potem wyjdź naprawdę.
 */
export async function performShutdownTasks(deps: ShutdownDeps): Promise<void> {
  try {
    // Najpierw pozwól wtyczkom odkręcić skutki uboczne (np. głośność po
    // wyciszaniu), zanim zamkniemy serwer mediów i opróżnimy persystencję.
    if (deps.requestPluginShutdown) {
      try {
        await deps.requestPluginShutdown();
      } catch (e) {
        logger.warn('main', 'plugin shutdown failed', e);
      }
    }
    globalShortcut.unregisterAll();
    // Zatrzymaj harmonogramy w tle, aby żadne przeglądanie yt-dlp/sieci nie zaczęło się podczas wyjścia.
    stopSubscriptionChecker();
    stopLinkSubsChecker();
    // Zatrzymaj watcher biblioteki i analizę głośności, zanim zaczniemy
    // opróżniać persystencję.
    stopLibraryWatcher();
    cancelLibraryLoudness();
    cancelAllMediaConvert();
    cancelAllMediaJobs();
    cancelAllBatchImages();
    cancelAllWaveformDecodes();
    abortAllDependencies();
    // Procesy spoza kolejki pobrań (analiza głośności, napisy, miniatury, ffprobe)
    // też muszą zginąć przed opróżnianiem plików.
    killActiveChildren();
    // Cache strumieni jest zapisywany synchronicznie; mapa okładek ma
    // debounce, więc trafia do `flushes` niżej.
    flushStreamCache();
    deps.getMediaServer()?.close();
    closeLoginWindow();
    closeProviderLoginWindow();
    shutdownDiscord();
    // Najpierw zatrzymaj pracę: procesy potomne yt-dlp/ffmpeg i strumienie HTTP
    // inaczej piszą do plików w trakcie opróżniania persystencji (i przeżywają
    // zamknięcie aplikacji).
    for (const job of jobs.values()) {
      if (job.status !== 'downloading') continue;
      if (job.child) {
        try {
          killDownloadProcess(job.child);
        } catch {
          /* już nie istnieje */
        }
      } else {
        jobAbortControllers.get(job.id)?.abort();
      }
    }
    // Opróżnij debounce'owaną persystencję, aby ostatnie zmiany nie przepadły.
    // Limit czasu gwarantuje, że zamknięcie zawsze się kończy.
    const flushes = Promise.allSettled([
      // Linie zapisane podczas zamykania są tymi, które warto mieć, gdy
      // doprowadziła nas tu awaria.
      flushLogWrites(),
      // Plaintextowe pliki cookies dla yt-dlp nie mogą zostać w katalogu tymczasowym.
      cleanupAllYtAuthTemp(),
      flushLibraryScanned(),
      flushPlaylists(),
      // Statystyki odtwarzania są debounce'owane (400 ms); opróżnij je, inaczej ostatnie odtworzenia przepadną.
      flushStats(),
      // Pozycje odtwarzania są debounce'owane (15 s) — bez tego ostatnie ~15 s przepada.
      flushPlaybackPositions(),
      // Kolejka pobierania jest debounce'owana (400 ms) — bez awaitowania
      // ostatni zapis mógł przepaść.
      flushQueueNow(),
      // Cache providerów (foldery) jest debounce'owany — opróżnij przy wyjściu.
      flushProviderCache(),
      flushCoverMapWrite(),
      getStore().then((s) => s.set('mediaRoots', getExtraRoots()))
    ]);
    const shutdownTimeout = new Promise<'timeout'>((r) =>
      setTimeout(() => r('timeout'), SHUTDOWN_FLUSH_TIMEOUT_MS)
    );
    if ((await Promise.race([flushes, shutdownTimeout])) === 'timeout') {
      logger.warn(
        'main',
        `graceful shutdown flush exceeded ${SHUTDOWN_FLUSH_TIMEOUT_MS}ms — quitting anyway`
      );
    }
  } catch (e) {
    logger.error('main', 'graceful shutdown failed', e);
  }
}

export function installGracefulShutdown(deps: ShutdownDeps): void {
  let quitting = false;
  app.on('before-quit', (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    void (async () => {
      await performShutdownTasks(deps);
      app.quit();
    })();
  });
}
