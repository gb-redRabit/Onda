import { logger } from '@shared/logger';
import { RESUME_MIN_SECONDS } from '@shared/constants';

// Zapamiętywanie/wznawianie pozycji odtwarzania per utwór, wyodrębnione z
// `audioEngine.ts`. Trzyma mapę w pamięci (sesyjną) i mostkuje do store procesu
// głównego (pozycje z wcześniejszych sesji). Nie zna elementu audio ani grafu —
// stosowanie pozycji robi fasadą silnika, która ma dostęp do `HTMLAudioElement`.

export class AudioEnginePositions {
  private readonly positions = new Map<string, number>();

  /** Zapisana pozycja z tej sesji (mapa w pamięci) lub 0. */
  get(path: string): number {
    return this.positions.get(path) ?? 0;
  }

  /** Usuwa pozycję z mapy i ze store (best-effort). */
  clear(path: string): void {
    this.positions.delete(path);
    if (window.api?.clearPlaybackPosition) {
      void window.api.clearPlaybackPosition(path);
    } else {
      void window.api?.invoke('playback:clearPosition', path);
    }
  }

  clearAll(): void {
    this.positions.clear();
  }

  /** Trwale zapisuje pozycję (mapa + store). Wywoływane przy pauzie/postępie/zmianie. */
  persist(path: string, position: number): void {
    if (position <= RESUME_MIN_SECONDS) return;
    this.positions.set(path, position);
    if (window.api?.setPlaybackPosition) {
      void window.api.setPlaybackPosition(path, position);
    } else {
      void window.api?.invoke('playback:setPosition', path, position);
    }
  }

  /** Odczytuje zapisaną pozycję ze store i zapamiętuje ją w mapie sesyjnej. */
  async restore(path: string): Promise<number> {
    try {
      const position = (await window.api?.getPlaybackPosition(path)) || 0;
      if (position > 0) this.positions.set(path, position);
      return position;
    } catch (e) {
      logger.warn('audio', 'restore saved position failed', e);
      return 0;
    }
  }
}

// Przewija do `position`, gdy metadane są dostępne, ale tylko dopóki `path` to
// wciąż wczytany utwór (zabezpiecza przed wolnym fetchem lądującym po tym, jak użytkownik
// już przełączył) i odtwarzanie nie poszło dalej.
export function applySavedPositionWhenReady(
  currentEl: HTMLAudioElement | null,
  path: string,
  position: number,
  getElement: () => HTMLAudioElement | null,
  getActiveTrackPath: () => string | null
): void {
  if (!currentEl) return;
  const apply = (): void => {
    const el = getElement();
    if (!el) return;
    if (getActiveTrackPath() !== path) return;
    if (el.currentTime < 3) el.currentTime = position;
  };
  // Szybkie lokalne pliki mogą skończyć ładowanie przed tym wywołaniem — przewiń natychmiast.
  if (currentEl.readyState >= 1) {
    apply();
    return;
  }
  currentEl.addEventListener('loadedmetadata', apply, { once: true });
}
