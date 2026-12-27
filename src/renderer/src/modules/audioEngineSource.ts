import { audioEvents } from '@renderer/utils/audioEvents';
import { logger } from '@shared/logger';
import { attachMediaElementListeners } from './audioEngineHelpers';

export type StreamMode = 'proxy' | 'direct' | null;

export interface AudioEngineListenerDeps {
  getActiveTrackPath(): string | null;
  clearSavedPosition(path: string): void;
  handleEnded(): void;
  handleStreamError(el: HTMLAudioElement): void;
  getLoadStartTs(): number;
  replayIfDesired(el: HTMLAudioElement): void;
  savePosition(): void;
  getLastSavedPosition(): number;
  setLastSavedPosition(value: number): void;
}

export interface AudioSourceLoadDeps {
  setStreamMode(mode: StreamMode): void;
  resetStreamAttempts(): void;
  disconnectSourceNode(): void;
  disconnectSecondary(): void;
  connectAudio(el: HTMLAudioElement): void;
  setGain(value: number): void;
}

export function createAudioElement(previous: HTMLAudioElement | null): HTMLAudioElement {
  if (previous) {
    previous.pause();
    previous.removeAttribute('src');
  }
  const el = new Audio();
  el.preload = 'auto';
  el.crossOrigin = 'anonymous';
  return el;
}

export function setupAudioElementListeners(
  el: HTMLAudioElement,
  deps: AudioEngineListenerDeps
): void {
  attachMediaElementListeners(el, {
    onEnded: () => {
      const path = deps.getActiveTrackPath();
      if (path) {
        deps.clearSavedPosition(path);
      }
      deps.handleEnded();
    },
    onError: (element) => deps.handleStreamError(element),
    loadStartTs: () => deps.getLoadStartTs(),
    onCanplay: (element) => deps.replayIfDesired(element),
    onPause: () => {
      deps.savePosition();
    },
    onTimeUpdate: (currentTime) => {
      if (Math.abs(currentTime - deps.getLastSavedPosition()) > 3) {
        deps.setLastSavedPosition(currentTime);
        deps.savePosition();
      }
    }
  });
}

export function loadAudioSourceElement(
  el: HTMLAudioElement,
  src: string,
  mode: StreamMode,
  effectiveVolume: number,
  deps: AudioSourceLoadDeps
): void {
  deps.setStreamMode(mode);
  if (!mode) deps.resetStreamAttempts();
  if (mode === 'direct') {
    // Odtwarzanie cross-origin bez CORS: brak atrybutu crossorigin (fetch w trybie CORS
    // zostałby zablokowany przez googlevideo, które nie wysyła nagłówków ACAO)
    // oraz brak połączenia MediaElementSource (skażony element byłby
    // cichy przez graf). Głośność jest stosowana na samym elemencie.
    el.crossOrigin = null;
    deps.disconnectSourceNode();
    deps.disconnectSecondary();
    el.volume = effectiveVolume;
  } else {
    el.crossOrigin = 'anonymous';
    el.volume = 1;
    deps.connectAudio(el);
    deps.setGain(effectiveVolume);
  }
  el.src = src;
  // Jawne load(): bez niego element nie przeładuje się, gdy nowy src
  // równa się bieżącemu (np. ponawianie zbuforowanego stream URL po
  // potknięciu upstreamu), zostawiając odtwarzanie w poprzednim stanie błędu.
  el.load();
  logger.info(
    'audioEngine',
    `loadSource${mode === 'direct' ? ' (direct)' : ''} src=${src.slice(0, 160)}`
  );
  audioEvents.emit('bufferChange', 0);
  audioEvents.emit('trackLoaded', undefined);
}

export function replayStreamIfDesired(
  el: HTMLAudioElement,
  streamMode: StreamMode,
  isPlaying: boolean,
  activeEl: HTMLAudioElement | null
): void {
  // Ponów odtwarzanie po późnym/ponowionym wczytaniu: resumeAndPlay odpala play() po +50ms,
  // co odrzuca, gdy element wciąż się ładuje lub ma błąd (np.
  // strumień wymagający ponowień proxy lub bezpośredniego fallbacku). Gdy media
  // są faktycznie gotowe, ponów play, jeśli użytkownik nadal chce odtwarzania.
  if (streamMode && isPlaying && activeEl && activeEl.paused) {
    el.play().catch(() => {
      /* best-effort */
    });
  }
}

export interface PreparedPreload {
  element: HTMLAudioElement;
  lastPath: string;
}

export function preparePreloadedAudio(
  currentEl: HTMLAudioElement | null,
  currentPath: string,
  nextPath: string,
  src: string
): PreparedPreload {
  // Ten sam utwór bywa preloadowany wielokrotnie (zmiany kolejki/ustawień) —
  // ponowne ustawienie `src`+`load()` marnowałoby pasmo i odrzucało bufor.
  if (currentEl && currentPath === nextPath) {
    return { element: currentEl, lastPath: currentPath };
  }
  let el = currentEl;
  if (!el) {
    el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
  }
  el.src = src;
  el.load();
  return { element: el, lastPath: nextPath };
}

export function releasePreloadElement(el: HTMLAudioElement | null): void {
  if (!el) return;
  el.pause();
  el.removeAttribute('src');
  el.load();
}
