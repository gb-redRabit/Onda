import { shallowRef, triggerRef } from 'vue';
import type { MediaFile } from '@renderer/types/media';
import { captureVideoFrame, type CoverResult } from '@renderer/utils/videoFrameCapture';
import { DEFAULT_COVER_SIZE, normaliseCoverSize } from '@shared/constants';
import { useLibraryStore } from './library';
import { useSettingsStore } from './settings';

export type { CoverResult };

// Utwory strumieniowe (YouTube/SoundCloud/radio) używają zdalnych URL-i http(s) jako
// ścieżki — main odrzuca je jako "unsafe path" w media:getCover, a prawdziwą okładkę
// dostają wyłącznie przez seedowanie miniatury w enrichTrack. Nigdy nie kolejkuj
// ich ani nie wysyłaj przez IPC; pudło w cache degraduje się do zastępczej ikony.
function isRemoteUrl(filePath: string): boolean {
  return /^https?:\/\//i.test(filePath) || filePath.startsWith('//');
}

interface CoverJob {
  path: string;
  size?: number;
  key: string;
}

// Klucz cache: rozmiar jest kwantyzowany do wspólnych kubełków, więc 132 i 160 px
// dzielą jeden wariant, a domyślne 500 px zostaje pod samą ścieżką (zgodnie z
// innymi wywołaniami `getCover(path)` bez rozmiaru).
function coverKey(filePath: string, size?: number): string {
  const bucket = normaliseCoverSize(size);
  return bucket === DEFAULT_COVER_SIZE ? filePath : `${filePath}|${bucket}`;
}

function coverRequestSize(size?: number): number | undefined {
  const bucket = normaliseCoverSize(size);
  return bucket === DEFAULT_COVER_SIZE ? undefined : bucket;
}

export function usePlayerCover() {
  const coverCache = shallowRef<Record<string, CoverResult>>({});
  const coverQueue: CoverJob[] = [];
  const queuedCoverKeys = new Set<string>();
  const inFlightCovers = new Set<string>();
  // Widoczne okładki są pinowane przez `MediaCover`; eviction ich nie usuwa.
  const pinnedCovers = new Map<string, number>();
  const coverSealedAt = new Map<string, number>();
  // Kolejność ostatniego dostępu do wpisu cache — eviction usuwa NAJMNIEJ ostatnio
  // używane, a nie najstarsze wstawione (FIFO wyrzucało często oglądane okładki,
  // trzymając nieaktualne).
  const coverLastUsed = new Map<string, number>();
  let coverAccessClock = 0;
  // Bieżące zużycie pamięci cache (suma długości data URL) — dzięki licznikom
  // eviction nie sumuje wszystkich wpisów przy każdym wstawieniu okładki.
  let coverCacheBytes = 0;
  let coverStillCacheBytes = 0;
  function coverSize(value: CoverResult | undefined): number {
    return value?.data?.length ?? 0;
  }
  function setCoverEntry(key: string, value: CoverResult): void {
    const previous = coverCache.value[key];
    if (previous) coverCacheBytes -= coverSize(previous);
    coverCache.value[key] = value;
    coverCacheBytes += coverSize(value);
  }
  function deleteCoverEntry(key: string): void {
    if (!Object.prototype.hasOwnProperty.call(coverCache.value, key)) return;
    coverCacheBytes -= coverSize(coverCache.value[key]);
    delete coverCache.value[key];
  }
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
  function touchCover(path: string): void {
    // Kolejność Map = kolejność użycia (LRU); delete+set przenosi wpis na koniec.
    coverLastUsed.delete(path);
    coverLastUsed.set(path, ++coverAccessClock);
  }

  // Nieruchome klatki okładek-wideo dla statycznych siatek (biblioteka, półki).
  // Compact i odtwarzacz nadal dostają `<video>` z `coverCache` i mogą je animować.
  // Ekstrakcja jest kolejkowana (2 równolegle), bo skok na koniec listy montował
  // wcześniej dziesiątki `<video>` naraz i zamrażał UI.
  const coverStillCache = shallowRef<Record<string, CoverResult>>({});
  const stillScheduled = new Set<string>();
  const stillQueue: Array<{ key: string; path: string; size?: number; videoPath: string }> = [];
  // Widoczne klatki nie mogą wypadać z cache tylko dlatego, że dalej wczytały
  // się kafelki z dołu listy — `MediaCover` pinuje to, co jest w viewporcie.
  const pinnedStills = new Map<string, number>();
  let stillActive = 0;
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
  let coverFlushScheduled = false;
  let coverProcessing = false;
  const COVER_CACHE_MAX = 2000;
  // Okładki 160 px ważą kilkanaście KB, więc 96 MB pokrywa tysiące kafelków.
  const COVER_CACHE_MAX_BYTES = 96 * 1024 * 1024;
  // Kolejka to bezpiecznik na szybki scroll: wpisy spoza viewportu są anulowane,
  // a nadmiar (np. po skoku na koniec listy) nie może rosnąć bez końca.
  const COVER_QUEUE_MAX = 400;
  // Zapieczętowane puste wyniki żyją poza eviction, żeby pliki bez okładki nie
  // były odpytywane w kółko; limit chroni pamięć przy ogromnych bibliotekach.
  const COVER_SEALED_MAX = 4000;
  // Wynik "brak okładki" jest buforowany krótko (tanio — main zwraca natychmiast z
  // własnego cache w pamięci) i sondowany ponownie później, więc przejściowy błąd IPC lub
  // plik chwilowo nieobecny nigdy nie zatrują cache.
  const NULL_COVER_TTL_MS = 30_000;

  function isSealed(key: string): boolean {
    const sealedAt = coverSealedAt.get(key) ?? 0;
    return Date.now() - sealedAt < NULL_COVER_TTL_MS;
  }

  function sealCover(key: string): void {
    coverSealedAt.set(key, Date.now());
    while (coverSealedAt.size > COVER_SEALED_MAX) {
      coverSealedAt.delete(coverSealedAt.keys().next().value as string);
    }
  }

  function enqueueCover(job: CoverJob): void {
    if (queuedCoverKeys.has(job.key) || inFlightCovers.has(job.key)) return;
    queuedCoverKeys.add(job.key);
    coverQueue.push(job);
    while (coverQueue.length > COVER_QUEUE_MAX) {
      // Kolejka jest niepusta, bo właśnie przekroczyła limit.
      const dropped = coverQueue.shift()!;
      queuedCoverKeys.delete(dropped.key);
    }
  }

  function cancelCoverLoad(filePath: string, size?: number): void {
    const key = coverKey(filePath, size);
    if (inFlightCovers.has(key)) return;
    const index = coverQueue.findIndex((job) => job.key === key);
    if (index === -1) return;
    coverQueue.splice(index, 1);
    queuedCoverKeys.delete(key);
  }

  function pinCover(filePath: string, size?: number): void {
    const key = coverKey(filePath, size);
    pinnedCovers.set(key, (pinnedCovers.get(key) ?? 0) + 1);
  }

  function unpinCover(filePath: string, size?: number): void {
    const key = coverKey(filePath, size);
    const count = pinnedCovers.get(key) ?? 0;
    if (count <= 1) pinnedCovers.delete(key);
    else pinnedCovers.set(key, count - 1);
  }

  async function processCoverBatch(): Promise<void> {
    coverProcessing = true;
    try {
      while (coverQueue.length > 0) {
        const batch = coverQueue.splice(0, 5);
        for (const job of batch) queuedCoverKeys.delete(job.key);
        await Promise.all(batch.map((job) => doLoadCover(job)));
        if (coverQueue.length > 0) await new Promise<void>((r) => queueMicrotask(() => r()));
      }
    } finally {
      coverProcessing = false;
    }
  }

  function scheduleCoverFlush(): void {
    if (coverProcessing || coverFlushScheduled) return;
    coverFlushScheduled = true;
    setTimeout(() => {
      coverFlushScheduled = false;
      processCoverBatch();
    }, 0);
  }

  // Ustawienia → Biblioteka → rozmiar cache okładek (renderer trzyma znacznie mniejsze
  // okno niż cache procesu main). Wraca do wbudowanego limitu, gdy
  // store ustawień jest nieosiągalny (testy jednostkowe, bardzo wczesne wywołania).
  function coverCacheMax(): number {
    try {
      return useSettingsStore().library.coverCacheMaxEntries ?? COVER_CACHE_MAX;
    } catch {
      return COVER_CACHE_MAX;
    }
  }

  function evictCoverCache(): void {
    const max = coverCacheMax();
    const keys = Object.keys(coverCache.value);
    let remaining = keys.length;
    if (remaining <= max && coverCacheBytes <= COVER_CACHE_MAX_BYTES) return;
    // Kolejność LRU bierzemy z `coverLastUsed` (Map przenosi wpis na koniec w
    // `touchCover`); wpisy bez znacznika traktuj jako najstarsze.
    const ordered = [...keys.filter((key) => !coverLastUsed.has(key)), ...coverLastUsed.keys()];
    for (const key of ordered) {
      if (remaining <= max && coverCacheBytes <= COVER_CACHE_MAX_BYTES) break;
      if (!Object.prototype.hasOwnProperty.call(coverCache.value, key) || pinnedCovers.has(key)) {
        continue;
      }
      deleteCoverEntry(key);
      coverLastUsed.delete(key);
      remaining--;
    }
  }

  async function doLoadCover(job: CoverJob): Promise<void> {
    const { path: filePath, size, key } = job;
    const cached = coverCache.value[key];
    if (cached?.data || inFlightCovers.has(key)) return;
    // `loadCover` kolejkuje wyłącznie lokalne ścieżki i tylko wtedy, gdy wpis
    // nie jest świeżo zapieczętowany — zdalne URL-e i TTL są filtrowane przed
    // wejściem do kolejki, więc worker nie powtarza tu tych decyzji.
    if (cached) deleteCoverEntry(key);
    inFlightCovers.add(key);
    setCoverEntry(key, { type: null, data: null });
    try {
      const cover = (await window.api?.getCover(filePath, size)) ?? { type: null, data: null };
      if (cover.data) {
        setCoverEntry(key, cover);
        coverSealedAt.delete(key);
      } else {
        const frame = await captureVideoFrame(filePath);
        setCoverEntry(key, frame);
        if (!frame.data) sealCover(key);
      }
    } catch {
      deleteCoverEntry(key);
      coverSealedAt.delete(key);
    } finally {
      inFlightCovers.delete(key);
    }
    touchCover(key);
    evictCoverCache();
    triggerRef(coverCache);
  }

  async function loadCover(filePath: string, size?: number): Promise<CoverResult> {
    const key = coverKey(filePath, size);
    const cached = coverCache.value[key];
    if (cached) {
      touchCover(key);
      if (cached.data || isSealed(key)) return cached;
    }
    // Zdalne miniatury strumieni są seedowane pod samą ścieżką; każdy rozmiar
    // może je wyświetlić bez IPC.
    if (key !== filePath) {
      const base = coverCache.value[filePath];
      if (base?.data && isRemoteUrl(base.data)) {
        touchCover(filePath);
        return base;
      }
      if (base && isSealed(filePath)) return { type: null, data: null };
    }
    if (!isRemoteUrl(filePath)) enqueueCover({ path: filePath, size: coverRequestSize(size), key });
    scheduleCoverFlush();
    return cached ?? { type: null, data: null };
  }

  function getCover(filePath: string, size?: number): CoverResult {
    const key = coverKey(filePath, size);
    const direct = coverCache.value[key];
    if (direct) {
      touchCover(key);
      return direct;
    }
    if (key !== filePath) {
      const base = coverCache.value[filePath];
      if (base?.data && isRemoteUrl(base.data)) {
        touchCover(filePath);
        return base;
      }
    }
    return { type: null, data: null };
  }

  function invalidateCoverCache(filePath: string) {
    const prefix = `${filePath}|`;
    for (const key of Object.keys(coverCache.value)) {
      if (key !== filePath && !key.startsWith(prefix)) continue;
      deleteCoverEntry(key);
      coverLastUsed.delete(key);
      coverSealedAt.delete(key);
    }
    for (const key of Object.keys(coverStillCache.value)) {
      if (key !== filePath && !key.startsWith(prefix)) continue;
      deleteStillEntry(key);
      stillScheduled.delete(key);
    }
    triggerRef(coverCache);
    triggerRef(coverStillCache);
    loadCover(filePath);
  }

  // Mikro-wsadowe odpytywanie czasu trwania: masowe kolejkowanie odpalało kiedyś jedno wywołanie IPC na
  // utwór. Zbierz ścieżki przez ~50ms i rozwiąż je jednym
  // wywołaniem `media:batchDurations` (wraca do getDuration gdy niedostępne) —
  // plan 1.7.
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

  async function enrichTrack(track: MediaFile): Promise<void> {
    // Strumienie nie mają lokalnego pliku: brak odpytania o czas trwania, brak okładki z pliku.
    // Miniatura YouTube (zdalny URL https, dozwolony przez CSP img-src) jest seedowana
    // prosto do cache okładek, więc PlayerBar/AudioView renderują ją natychmiast.
    if (track.type === 'stream') {
      if (track.thumbnail && coverCache.value[track.path]?.data !== track.thumbnail) {
        setCoverEntry(track.path, { type: 'image', data: track.thumbnail });
        touchCover(track.path);
        evictCoverCache();
        triggerRef(coverCache);
      }
      return;
    }
    if (!track.duration && !pendingDuration.has(track.path)) {
      await new Promise<void>((resolve) => {
        pendingDuration.set(track.path, { track, resolve });
        if (!durationTimer) {
          durationTimer = setTimeout(() => {
            void flushDurations();
          }, 50);
        }
      });
    }
    // UWAGA: brak loadCover() tutaj — zakolejkowanie (np. "odtwórz wszystko" w folderze)
    // zalałoby loader okładek jedną rundą IPC na
    // zakolejkowany utwór, nawet dla setek, których użytkownik nigdy nie widział. Okładki są
    // pobierane na żądanie przez MediaCover przez jego IntersectionObserver, gdy
    // miniatura faktycznie się renderuje.
  }

  return {
    loadCover,
    getCover,
    getCoverStill,
    loadCoverStill,
    invalidateCoverCache,
    enrichTrack,
    pinCover,
    unpinCover,
    pinCoverStill,
    unpinCoverStill,
    cancelCoverLoad
  };
}
