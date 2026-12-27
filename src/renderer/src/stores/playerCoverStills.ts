import { shallowRef, triggerRef } from 'vue';
import { captureVideoFrame, type CoverResult } from '@renderer/utils/videoFrameCapture';
import { coverKey, coverRequestSize } from './playerCoverKeys';

export interface StillFrameJob {
  key: string;
  path: string;
  size?: number;
  videoPath: string;
}

const STILL_CONCURRENCY = 2;
const STILL_CACHE_MAX = 2000;
// Limit bajtów obok limitu wpisów: 2000 okładek po ~50 KB to ~100 MB, a wpisy
// bez okładki (null) nie powinny wypychać tych z danymi. 48 MB pokrywa kilka
// ekranów siatek i zostawia miejsce na resztę UI.
const STILL_CACHE_MAX_BYTES = 48 * 1024 * 1024;
// Main extrahuje klatkę ffmpeg-iem; na uszkodzonym pliku potrafi to wisieć.
// Bez limitu dwa zawieszone zadania blokują całą kolejkę i żadna okładka
// (także na Stronie głównej) już się nie pojawia.
const STILL_WAIT_MS = 10_000;

function coverSize(value: CoverResult | undefined): number {
  return value?.data?.length ?? 0;
}

function waitOrNull<T>(promise: Promise<T> | undefined, ms: number): Promise<T | null> {
  if (!promise) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      }
    );
  });
}

/**
 * Nieruchome klatki okładek-wideo dla statycznych siatek (biblioteka, półki).
 * Compact i odtwarzacz nadal dostają `<video>` z `coverCache` i mogą je animować.
 * Ekstrakcja jest kolejkowana (2 równolegle), bo skok na koniec listy montował
 * wcześniej dziesiątki `<video>` naraz i zamrażał UI.
 */
export function createCoverStillCache() {
  const coverStillCache = shallowRef<Record<string, CoverResult>>({});
  const stillScheduled = new Set<string>();
  const stillQueue: StillFrameJob[] = [];
  // Widoczne klatki nie mogą wypadać z cache tylko dlatego, że dalej wczytały
  // się kafelki z dołu listy — `MediaCover` pinuje to, co jest w viewporcie.
  const pinnedStills = new Map<string, number>();
  let stillActive = 0;
  let coverStillCacheBytes = 0;

  function setStillEntry(key: string, value: CoverResult): void {
    const previous = coverStillCache.value[key];
    if (previous) coverStillCacheBytes -= coverSize(previous);
    coverStillCache.value[key] = value;
    coverStillCacheBytes += coverSize(value);
  }

  function deleteStillEntry(key: string): void {
    if (!Object.prototype.hasOwnProperty.call(coverStillCache.value, key)) return;
    coverStillCacheBytes -= coverSize(coverStillCache.value[key]);
    delete coverStillCache.value[key];
  }

  function getCoverStill(filePath: string, size?: number): CoverResult | null {
    return coverStillCache.value[coverKey(filePath, size)] ?? null;
  }

  function pinCoverStill(filePath: string, size?: number): void {
    const key = coverKey(filePath, size);
    pinnedStills.set(key, (pinnedStills.get(key) ?? 0) + 1);
  }

  function unpinCoverStill(filePath: string, size?: number): void {
    const key = coverKey(filePath, size);
    const count = pinnedStills.get(key) ?? 0;
    if (count <= 1) pinnedStills.delete(key);
    else pinnedStills.set(key, count - 1);
  }

  function evictStills(): void {
    const keys = Object.keys(coverStillCache.value);
    if (keys.length <= STILL_CACHE_MAX && coverStillCacheBytes <= STILL_CACHE_MAX_BYTES) return;
    const next = { ...coverStillCache.value };
    let remaining = keys.length;
    for (const key of keys) {
      if (remaining <= STILL_CACHE_MAX && coverStillCacheBytes <= STILL_CACHE_MAX_BYTES) break;
      if (pinnedStills.has(key)) continue;
      coverStillCacheBytes -= coverSize(next[key]);
      delete next[key];
      // Po eviction musi wrócić możliwość ponownego załadowania klatki.
      stillScheduled.delete(key);
      remaining--;
    }
    coverStillCache.value = next;
  }

  function pumpStillQueue(): void {
    while (stillActive < STILL_CONCURRENCY && stillQueue.length > 0) {
      const job = stillQueue.shift()!;
      stillActive++;
      void (async () => {
        try {
          // Najpierw trwały cache main (ffmpeg + dysk), więc po restarcie nie ma
          // ponownej ekstrakcji; canvas zostaje jako fallback bez ffmpeg.
          const fromMain = await waitOrNull(
            window.api?.getCoverStill?.(job.path, job.size),
            STILL_WAIT_MS
          );
          let frame: CoverResult | null =
            fromMain?.data != null ? { type: 'image', data: fromMain.data } : null;
          if (!frame?.data) frame = await captureVideoFrame(job.videoPath);
          if (!frame?.data) {
            stillScheduled.delete(job.key);
            return;
          }
          setStillEntry(job.key, frame);
          evictStills();
          triggerRef(coverStillCache);
        } finally {
          stillActive--;
          pumpStillQueue();
        }
      })();
    }
  }

  function loadCoverStill(filePath: string, videoPath: string, size?: number): void {
    const key = coverKey(filePath, size);
    if (stillScheduled.has(key) || coverStillCache.value[key]?.data) return;
    stillScheduled.add(key);
    stillQueue.push({ key, path: filePath, size: coverRequestSize(size), videoPath });
    pumpStillQueue();
  }

  function invalidateStillCache(filePath: string): void {
    const prefix = `${filePath}|`;
    for (const key of Object.keys(coverStillCache.value)) {
      if (key !== filePath && !key.startsWith(prefix)) continue;
      deleteStillEntry(key);
      stillScheduled.delete(key);
    }
    triggerRef(coverStillCache);
  }

  return {
    getCoverStill,
    loadCoverStill,
    pinCoverStill,
    unpinCoverStill,
    invalidateStillCache
  };
}
