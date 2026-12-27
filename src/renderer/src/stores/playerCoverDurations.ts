import type { MediaFile } from '@renderer/types/media';
import { useLibraryStore } from './library';

/**
 * Mikro-wsadowe odpytywanie czasu trwania: masowe kolejkowanie odpalało kiedyś
 * jedno wywołanie IPC na utwór. Zbierz ścieżki przez ~50 ms i rozwiąż je jednym
 * wywołaniem `media:batchDurations` (wraca do getDuration gdy niedostępne).
 */
export function createDurationBatcher() {
  const pendingDuration = new Map<string, { track: MediaFile; resolve: () => void }>();
  let durationTimer: ReturnType<typeof setTimeout> | null = null;

  async function flushDurations(): Promise<void> {
    durationTimer = null;
    const batch = [...pendingDuration.values()];
    pendingDuration.clear();
    const paths = batch.map((b) => b.track.path);
    const results: Record<string, number> = {};
    try {
      if (window.api?.getDurations) {
        Object.assign(results, (await window.api.getDurations(paths)) || {});
      } else {
        await Promise.all(
          paths.map(async (p) => {
            try {
              results[p] = (await window.api?.getDuration(p)) || 0;
            } catch {
              results[p] = 0;
            }
          })
        );
      }
    } catch {
      /* zostaw zera */
    }
    const updates: Array<{ path: string; updater: (track: MediaFile) => void }> = [];
    for (const b of batch) {
      const dur = results[b.track.path] ?? 0;
      if (dur > 0) {
        // Ustawiamy także sam obiekt utworu: część utworów (np. z kolejki)
        // nie należy do biblioteki i bez tego zostawała z duration = 0.
        b.track.duration = dur;
        updates.push({
          path: b.track.path,
          updater: (t) => {
            t.duration = dur;
          }
        });
      }
      b.resolve();
    }
    if (updates.length) useLibraryStore().updateTracksBatch(updates);
  }

  async function ensureDuration(track: MediaFile): Promise<void> {
    if (track.duration || pendingDuration.has(track.path)) return;
    await new Promise<void>((resolve) => {
      pendingDuration.set(track.path, { track, resolve });
      if (!durationTimer) {
        durationTimer = setTimeout(() => {
          void flushDurations();
        }, 50);
      }
    });
  }

  return { ensureDuration };
}
