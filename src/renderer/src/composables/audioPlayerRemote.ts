import { computed, effectScope, watch } from 'vue';
import { audioEngine } from '@renderer/modules/audioEngine';
import { usePlayerStore } from '@renderer/stores/player';
import { useAudioFxStore } from '@renderer/stores/audioFx';
import { useSettingsStore } from '@renderer/stores/settings';
import { cloneEqBands, type EqBand } from '@renderer/utils/constants/audio';
import { logger } from '@shared/logger';
import { isCoreShell } from '@renderer/utils/runtimeMode';
import { coreState, initCoreClient, sendCoreCommand } from '@renderer/core/coreClient';
import { createVizShim } from '@renderer/utils/vizShim';
import { getPlayerVideoElement } from '@renderer/utils/playerVideoElement';
import {
  buffered,
  currentTime,
  duration,
  ensureAbLoopWatcher,
  error,
  isPlaying,
  isReady,
  isLoading,
  mediaEl,
  volume
} from './audioPlayerState';

let remoteInitialized = false;
const detachedWatchScope = effectScope(true);
const remoteViz = createVizShim(256);
let remoteVizActive = false;
// Kilku konsumentów (główny wizualizator + PiP audio) może potrzebować strumienia
// `core:viz` jednocześnie. Wysyłamy `active` dopiero przy przejściu 0→1 i 1→0.
let remoteVizConsumers = 0;
let sawCoreState = false;

function ensureRemoteModule(): void {
  if (remoteInitialized) return;
  remoteInitialized = true;
  ensureAbLoopWatcher();
  initCoreClient();
  logger.info('core-shell', 'remote audio player initialized');
  window.api?.on('core:viz', (raw) => {
    if (Array.isArray(raw)) remoteViz.setBins(raw as number[]);
  });
  // Po restarcie Core timer wizualizatora startuje od zera — ponów subskrypcję,
  // jeśli któryś konsument (główny viz/PiP) nadal jej potrzebuje.
  window.api?.on('core:ready', () => {
    sawCoreState = false;
    if (remoteVizActive) sendCoreCommand({ type: 'viz', active: true });
  });
  detachedWatchScope.run(() => {
    watch(
      coreState,
      (state) => {
        if (!state) {
          sawCoreState = false;
          return;
        }
        // Po restarcie Core licznik subskrypcji w shellu zostaje, ale timer w Core
        // wystartował od zera — ponów `viz` przy pierwszym stanie nowej sesji.
        if (!sawCoreState) {
          sawCoreState = true;
          if (remoteVizActive) sendCoreCommand({ type: 'viz', active: true });
        }
        // Wideo gra lokalnie w main shellu — refy czasu/duration karmi
        // `videoElementHandlers`, nie ticki audio z Core.
        if (state.current?.type === 'video') return;
        currentTime.value = state.currentTime;
        duration.value = state.duration;
        buffered.value = state.buffered;
        isPlaying.value = state.enginePlaying;
        volume.value = state.volume;
        isLoading.value = state.isLoading;
        error.value = state.error;
        isReady.value = !!state.current;
      },
      { immediate: true }
    );
  });
}

function isVideoMode(): boolean {
  return isCoreShell() && usePlayerStore().currentTrack?.type === 'video';
}

/**
 * Shell nie ma własnego AudioContext. Refy stanu są wspólne dla obu trybów,
 * więc wystarczy je karmić tickami z Core — reszta UI działa bez zmian.
 */
export function useRemoteAudioPlayer() {
  ensureRemoteModule();
  const settings = useSettingsStore();
  const fx = useAudioFxStore();
  const send = sendCoreCommand;

  return {
    currentTime,
    duration,
    buffered,
    isPlaying,
    volume,
    progress: computed(() => (duration.value > 0 ? currentTime.value / duration.value : 0)),
    mediaEl,
    isReady,
    isLoading,
    error,
    getAnalyserNode: (): AnalyserNode | null =>
      isVideoMode() ? audioEngine.getAnalyserNode() : remoteViz.node,
    setVizActive: (active: boolean) => {
      if (isVideoMode()) return;
      const delta = active ? 1 : -1;
      remoteVizConsumers = Math.max(0, remoteVizConsumers + delta);
      const next = remoteVizConsumers > 0;
      if (next === remoteVizActive) return;
      remoteVizActive = next;
      send({ type: 'viz', active: next });
    },
    play: () => {
      if (isVideoMode()) {
        usePlayerStore().play();
        return;
      }
      send({ type: 'play' });
    },
    pause: () => {
      if (isVideoMode()) {
        usePlayerStore().pause();
        return;
      }
      send({ type: 'pause' });
    },
    seek: (time: number) => {
      const value = Math.max(0, time);
      currentTime.value = value;
      if (isVideoMode()) {
        const video = getPlayerVideoElement();
        if (video) video.currentTime = value;
        usePlayerStore().currentTime = value;
        return;
      }
      send({ type: 'seek', time: value });
    },
    setVolume: (v: number) => {
      const value = Math.max(0, Math.min(1, v));
      volume.value = value;
      if (isVideoMode()) {
        usePlayerStore().setVolume(value);
        return;
      }
      send({ type: 'setVolume', value });
    },
    applyEqBands: (bands: EqBand[]) => {
      const copy = cloneEqBands(bands);
      fx.equalizerBands = copy;
      settings.updatePlayback({ equalizerBands: copy });
      if (isVideoMode()) audioEngine.setEqBands(copy);
      else send({ type: 'eqBands', bands: copy });
    },
    setEqEnabled: (enabled: boolean) => {
      fx.equalizerEnabled = enabled;
      settings.updatePlayback({ equalizerEnabled: enabled });
      if (isVideoMode()) audioEngine.setEqEnabled(enabled);
      else send({ type: 'eqEnabled', enabled });
    },
    setEqPreamp: (db: number) => {
      fx.equalizerPreamp = db;
      settings.updatePlayback({ equalizerPreamp: db });
      if (isVideoMode()) audioEngine.setEqPreamp(db);
      else send({ type: 'eqPreamp', db });
    },
    setEqUserPresets: (presets: Record<string, EqBand[]>) => {
      fx.equalizerUserPresets = presets;
      settings.updatePlayback({ equalizerUserPresets: presets });
    },
    setEqMulticolor: (on: boolean) => {
      fx.equalizerMulticolor = on;
      settings.updatePlayback({ equalizerMulticolor: on });
    },
    setEqSnap: (on: boolean) => {
      fx.equalizerSnap = on;
      settings.updatePlayback({ equalizerSnap: on });
    },
    applyEqGraph: (bands: EqBand[]) => {
      if (isVideoMode()) audioEngine.setEqBands(bands);
      else send({ type: 'applyEqGraph', bands });
    },
    setEqMono: (on: boolean) => {
      fx.equalizerMono = on;
      if (isVideoMode()) audioEngine.setEqMono(on);
      else send({ type: 'eqMono', on });
    },
    setNightMode: (on: boolean) => {
      fx.nightMode = on;
      settings.updatePlayback({ nightMode: on });
      if (isVideoMode()) audioEngine.setNightMode(on);
      else send({ type: 'nightMode', on });
    },
    setAudioDelay: (ms: number) => {
      const clamped = Math.max(0, Math.min(500, Math.round(ms) || 0));
      fx.audioDelayMs = clamped;
      settings.updatePlayback({ audioDelayMs: clamped });
      if (isVideoMode()) audioEngine.setAudioDelayMs(clamped);
      else send({ type: 'audioDelay', ms: clamped });
    },
    savePosition: () => {
      /* pozycję zapisuje Core (audio) lub videoElementHandlers (wideo) */
    },
    getAudioContext: (): AudioContext | null =>
      isVideoMode() ? audioEngine.getAudioContext() : null
  };
}
