import { computed, watch, effectScope } from 'vue';
import { audioEngine } from '@renderer/modules/audioEngine';
import { usePlayerStore } from '@renderer/stores/player';
import { useAudioFxStore } from '@renderer/stores/audioFx';
import { useSettingsStore } from '@renderer/stores/settings';
import { cloneEqBands, type EqBand } from '@renderer/utils/constants/audio';
import { subtitleDelayMs } from './subtitleDelay';
import { logger } from '@shared/logger';
import { wireAudioEvents } from './audioPlayerEvents';
import { isCoreShell } from '@renderer/utils/runtimeMode';
import {
  currentTime,
  duration,
  buffered,
  isPlaying,
  volume,
  mediaEl,
  isReady,
  error,
  isLoading,
  ensureAbLoopWatcher
} from './audioPlayerState';
import { useRemoteAudioPlayer } from './audioPlayerRemote';

export { currentTime, duration, buffered, isPlaying } from './audioPlayerState';

let resumeTimer: ReturnType<typeof setTimeout> | null = null;

function resumeAndPlay() {
  audioEngine.resume();
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    resumeTimer = null;
    audioEngine.play();
  }, 50);
}

function cancelPendingResume(): void {
  if (!resumeTimer) return;
  clearTimeout(resumeTimer);
  resumeTimer = null;
}

let moduleInitialized = false;
let eqGraphTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleEqGraph(bands: EqBand[]): void {
  if (eqGraphTimer) clearTimeout(eqGraphTimer);
  eqGraphTimer = setTimeout(() => {
    eqGraphTimer = null;
    audioEngine.setEqBands(bands);
  }, 120);
}

function ensureModule() {
  if (moduleInitialized) return;
  moduleInitialized = true;
  ensureAbLoopWatcher();
  wireAudioEvents({
    currentTime,
    duration,
    isPlaying,
    mediaEl,
    isReady,
    error,
    isLoading,
    buffered
  });

  const player = usePlayerStore();
  const fx = useAudioFxStore();
  const settings = useSettingsStore();

  audioEngine.setStateProvider({
    getCurrentTrackPath: () => player.currentTrack?.path ?? null,
    getCurrentTrack: () => player.currentTrack,
    isMuted: () => player.isMuted,
    getVolume: () => player.volume,
    isPlaying: () => player.isPlaying
  });
  audioEngine.setReplayGainMode(settings.playback.replayGainMode ?? 'off');
  audioEngine.setRememberPosition(settings.playback.rememberPosition);
  // Zapisany korektor parametryczny: nałóż na store + silnik (graf zastosuje przy tworzeniu kontekstu).
  const savedEq = settings.playback.equalizerBands;
  if (savedEq?.length) {
    fx.equalizerBands = cloneEqBands(savedEq);
    audioEngine.setEqBands(fx.equalizerBands);
  }
  if (settings.playback.equalizerEnabled === false) {
    fx.equalizerEnabled = false;
    audioEngine.setEqEnabled(false);
  }
  const preamp = settings.playback.equalizerPreamp ?? 0;
  fx.equalizerPreamp = preamp;
  audioEngine.setEqPreamp(preamp);
  fx.equalizerUserPresets = settings.playback.equalizerUserPresets ?? {};
  fx.equalizerMulticolor = settings.playback.equalizerMulticolor === true;
  fx.equalizerSnap = settings.playback.equalizerSnap !== false;
  fx.nightMode = settings.playback.nightMode === true;
  audioEngine.setNightMode(fx.nightMode);
  fx.audioDelayMs = settings.playback.audioDelayMs ?? 0;
  audioEngine.setAudioDelayMs(fx.audioDelayMs);
  // Opóźnienie napisów zapisujemy w tych samych ustawieniach odtwarzania co dźwięk.
  subtitleDelayMs.value = settings.playback.subtitleDelayMs ?? 0;

  const scope = effectScope(true);

  scope.run(() => {
    watch(
      () => settings.playback.replayGainMode,
      (mode) => audioEngine.setReplayGainMode(mode ?? 'off')
    );
    watch(
      () => settings.playback.rememberPosition,
      (rem) => audioEngine.setRememberPosition(rem)
    );

    // Regulacja skrótami/UI zmienia ref — tu jest jedyne miejsce zapisu do ustawień.
    watch(subtitleDelayMs, (ms) => useSettingsStore().updatePlayback({ subtitleDelayMs: ms }));

    watch(
      () => player.currentTrack?.path ?? null,
      (path, _oldPath) => {
        const track = player.currentTrack;
        // W trybie shellu lokalny silnik obsługuje wyłącznie wideo; audio gra w Core.
        if (isCoreShell() && track?.type !== 'video') return;
        logger.info(
          'audioPlayer',
          `currentTrack watch type=${track?.type ?? 'none'} path=${(path ?? '').slice(0, 60)}`
        );
        if (!track || !path) {
          if (!isCoreShell()) audioEngine.pause();
          return;
        }
        if (track.type === 'video') {
          audioEngine.pause();
        } else if (track.type === 'stream') {
          audioEngine.loadRemote(track.path);
          resumeAndPlay();
          player.enrichPendingQueue();
        } else if (track.type === 'audio') {
          audioEngine.loadTrack(track, { resume: player.consumeResumeIntent(track.path) });
          resumeAndPlay();
          player.enrichPendingQueue();
          if (settings.playback.gaplessPlayback) {
            const next = player.pendingQueue[0] ?? player.queue[0];
            if (next && next.type === 'audio') audioEngine.preloadNext(next);
          }
        }
      }
    );

    watch(
      () => player.isPlaying,
      (playing, _wasPlaying) => {
        const trackType = player.currentTrack?.type;
        if (isCoreShell() && trackType !== 'video') return;
        if (trackType === 'video') return;
        if (playing) {
          resumeAndPlay();
        } else {
          cancelPendingResume();
          audioEngine.pause();
          // Element mógł jeszcze nie wystartować (pauza w trakcie ładowania) —
          // wtedy `pause()` nie emituje zdarzenia i ref zostałby z wartością true.
          isPlaying.value = false;
        }
      }
    );

    watch(
      () => player.isMuted,
      (muted) => {
        if (isCoreShell()) return;
        audioEngine.setMuted(muted);
      }
    );

    watch(
      () => player.volume,
      (v) => {
        if (isCoreShell()) return;
        audioEngine.setVolume(v);
      }
    );
  });

  const existingTrack = player.currentTrack;
  // Shell nie ładuje audio do lokalnego silnika — tylko wideo ma tu swój graf.
  if (!isCoreShell()) {
    if (existingTrack?.type === 'audio') {
      audioEngine.loadTrack(existingTrack, {
        resume: player.consumeResumeIntent(existingTrack.path)
      });
      if (player.isPlaying) {
        resumeAndPlay();
      }
    } else if (existingTrack?.type === 'stream') {
      audioEngine.loadRemote(existingTrack.path);
      if (player.isPlaying) {
        resumeAndPlay();
      }
      player.enrichPendingQueue();
    }
  }

  volume.value = player.volume;
}

/** Wideo w shellu potrzebuje lokalnego grafu (EQ/volume), ale nie lokalnego audio. */
export function ensureLocalVideoAudio(): void {
  if (!isCoreShell()) return;
  ensureModule();
}

export function useAudioPlayer() {
  if (isCoreShell()) return useRemoteAudioPlayer();
  ensureModule();

  const progress = computed(() => (duration.value > 0 ? currentTime.value / duration.value : 0));

  return {
    currentTime,
    duration,
    buffered,
    isPlaying,
    volume,
    progress,
    mediaEl,
    isReady,
    isLoading,
    error,
    // Getter, nie wartość: w chwili tworzenia komponentu kontekst audio może nie być
    // jeszcze rozgrzany, więc zamrożony `null` na zawsze psuł wizualizację.
    getAnalyserNode: () => audioEngine.getAnalyserNode(),
    setVizActive: (_active: boolean) => {
      /* lokalny analizator jest zawsze dostępny */
    },
    play: () => resumeAndPlay(),
    pause: () => audioEngine.pause(),
    seek: (time: number) => audioEngine.seek(time),
    setVolume: (v: number) => {
      volume.value = v;
      usePlayerStore().setVolume(v);
      audioEngine.setVolume(usePlayerStore().isMuted ? 0 : v);
    },
    applyEqBands: (bands: EqBand[]) => {
      const fx = useAudioFxStore();
      fx.equalizerBands = cloneEqBands(bands);
      useSettingsStore().updatePlayback({ equalizerBands: cloneEqBands(bands) });
      // Graf przebudowujemy dopiero po chwili bez zmian — IIR ma stałe współczynniki,
      // więc każda zmiana rozłącza łańcuch (podczas kręcenia dawałoby to dropy/trzaski).
      scheduleEqGraph(fx.equalizerBands);
    },
    setEqEnabled: (enabled: boolean) => {
      useAudioFxStore().equalizerEnabled = enabled;
      audioEngine.setEqEnabled(enabled);
      useSettingsStore().updatePlayback({ equalizerEnabled: enabled });
    },
    setEqPreamp: (db: number) => {
      useAudioFxStore().equalizerPreamp = db;
      audioEngine.setEqPreamp(db);
      useSettingsStore().updatePlayback({ equalizerPreamp: db });
    },
    setEqUserPresets: (presets: Record<string, EqBand[]>) => {
      useAudioFxStore().equalizerUserPresets = presets;
      useSettingsStore().updatePlayback({ equalizerUserPresets: presets });
    },
    setEqMulticolor: (on: boolean) => {
      useAudioFxStore().equalizerMulticolor = on;
      useSettingsStore().updatePlayback({ equalizerMulticolor: on });
    },
    setEqSnap: (on: boolean) => {
      useAudioFxStore().equalizerSnap = on;
      useSettingsStore().updatePlayback({ equalizerSnap: on });
    },
    /** Nakłada pasma TYLKO na graf (bez zapisu) — np. do „solo". */
    applyEqGraph: (bands: EqBand[]) => {
      audioEngine.setEqBands(bands);
    },
    /** Odsłuch mono (kontrola fazy) — tylko na graf, bez zapisu. */
    setEqMono: (on: boolean) => {
      useAudioFxStore().equalizerMono = on;
      audioEngine.setEqMono(on);
    },
    /** Tryb nocny: kompresja dynamiki + podbicie dialogów. */
    setNightMode: (on: boolean) => {
      useAudioFxStore().nightMode = on;
      audioEngine.setNightMode(on);
      useSettingsStore().updatePlayback({ nightMode: on });
    },
    /** Kompensacja opóźnienia dźwięku (ms) względem obrazu. */
    setAudioDelay: (ms: number) => {
      const clamped = Math.max(0, Math.min(500, Math.round(ms) || 0));
      useAudioFxStore().audioDelayMs = clamped;
      audioEngine.setAudioDelayMs(clamped);
      useSettingsStore().updatePlayback({ audioDelayMs: clamped });
    },
    savePosition: () => audioEngine.savePosition(),
    getAudioContext: () => audioEngine.getAudioContext()
  };
}
