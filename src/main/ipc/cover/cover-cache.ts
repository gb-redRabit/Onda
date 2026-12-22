import { readFile, writeFile, mkdir, unlink, stat } from 'fs/promises';
import { join, extname } from 'path';
import { loadMusicMetadata } from '../../utils/lazy-music-metadata';
import { notifyMissingFile } from '../../utils/missing-file-notifier';
import { loadSharp } from '../../utils/lazy-sharp';
import os from 'os';
import {
  AUDIO_EXTS,
  VIDEO_EXTS,
  DEFAULT_COVER_SIZE,
  normaliseCoverSize
} from '../../../shared/constants';
import { evictCache, hashPath, uniqueId, findSiblingVideo, isEnoent } from './cover-cache-helpers';
import { clearDirContents } from '../../utils/clear-dir';
import { runCommand } from '../../utils/exec';
import { resolveBin } from '../../binaries';
import { logger } from '../../../shared/logger';
import { readCoverMap, scheduleCoverMapWrite, writeCoverMap } from './cover-map';
import { SizedMap } from '../../utils/sized-map';

export { getStore } from './cover-store';
export { COVER_CACHE_MAP_KEY } from './cover-map';

export function getTempDir(): string {
  return join(os.tmpdir(), 'onda-covers');
}

interface CachedCover {
  result: { type: 'video' | 'image' | null; data: string | null };
  mtimeMs: number;
  checkedAt: number;
}

// Ponownie waliduje okładkę z cache w pamięci względem mtime pliku najwyżej raz na TTL,
// aby uniknąć wywołania systemowego stat() przy każdym trafieniu okładki.
const COVER_STAT_TTL_MS = 60_000;

function coverBytes(value: { result: { data: string | null } }): number {
  return value.result.data?.length ?? 0;
}

// Nieeksportowane: mapy to szczegół implementacji. Zewnętrzni wywołujący korzystają
// przez poniższe akcesory, aby nie można było obejść niezmiennika eviction.
const coverResultCache = new SizedMap<string, CachedCover>(coverBytes);
// Warianty okładek w rozmiarach z `COVER_SIZE_BUCKETS` (klucz `ścieżka|rozmiar`).
// Kafelki 130–160 px nie muszą trzymać w pamięci okładki 500 px: wariant waży
// kilkanaście KB zamiast ~184 KB.
interface CachedCoverVariant {
  result: { type: 'image'; data: string };
  mtimeMs: number;
  checkedAt: number;
}
const coverVariantCache = new SizedMap<string, CachedCoverVariant>(
  (value) => value.result.data.length
);
const coverVariantLocks = new Map<
  string,
  Promise<{ type: 'video' | 'image' | null; data: string | null }>
>();
export type CachedDuration = { duration: number; mtimeMs: number };
const durationCache = new Map<string, CachedDuration>();
const coverCacheLocks = new Map<string, Array<() => void>>();

const DEFAULT_CACHE_MAX_SIZE = 5000;
// Okładki to data URL-e (~50 KB po resize). Sam limit 5000 wpisów pozwalał
// cache urosnąć do ~250 MB; 96 MB pokrywa kilkadziesiąt ekranów siatek.
const DEFAULT_CACHE_MAX_BYTES = 96 * 1024 * 1024;
// Warianty są małe (kilkanaście KB), ale jest ich więcej niż okładek bazowych.
const VARIANT_CACHE_MAX_BYTES = 64 * 1024 * 1024;

// `library.coverCacheMaxEntries` (Ustawienia → Biblioteka). Stosowane przy starcie i gdy
// ustawienie się zmieni, aby suwak faktycznie zmieniał rozmiar cache okładek w pamięci.
let cacheMaxSize = DEFAULT_CACHE_MAX_SIZE;

export function applyCoverCacheSettings(maxEntries?: number): void {
  if (typeof maxEntries === 'number' && maxEntries > 0) cacheMaxSize = Math.round(maxEntries);
}

function cacheSet<T>(
  map: Map<string, T>,
  key: string,
  value: T,
  maxSize: number = cacheMaxSize,
  maxBytes?: number,
  sizeOf?: (value: T) => number
): void {
  map.set(key, value);
  evictCache(map, maxSize, maxBytes, sizeOf);
}

/** Unieważnia okładkę w pamięci dla jednego pliku (np. po przepisaniu jego tagów). */
export function invalidateCachedCover(filePath: string): void {
  coverResultCache.delete(filePath);
  invalidateCoverVariants(filePath);
}

function invalidateCoverVariants(filePath: string): void {
  const prefix = `${filePath}|`;
  for (const key of coverVariantCache.keys()) {
    if (key.startsWith(prefix)) coverVariantCache.delete(key);
  }
}

export function getCachedDuration(filePath: string): CachedDuration | undefined {
  return durationCache.get(filePath);
}

/** Rozmiar obu pamięciowych cache okładek — eksponowany w Diagnostyce. */
export function getCoverCacheStats(): {
  entries: number;
  bytes: number;
  variantEntries: number;
  variantBytes: number;
} {
  return {
    entries: coverResultCache.size,
    bytes: coverResultCache.totalBytes,
    variantEntries: coverVariantCache.size,
    variantBytes: coverVariantCache.totalBytes
  };
}

export function setCachedDuration(filePath: string, value: CachedDuration): void {
  cacheSet(durationCache, filePath, value);
}

export function deleteCachedDuration(filePath: string): void {
  durationCache.delete(filePath);
}

export const PERSISTENT_COVER_DIR = join(getTempDir(), 'persistent');

async function getPersistentEntry(
  mapKey: string,
  sourcePath: string
): Promise<{ type: 'video' | 'image' | null; data: string | null } | null> {
  try {
    const cacheMap = await readCoverMap();
    const entry = cacheMap[mapKey];
    if (!entry) return null;

    const s = await stat(sourcePath).catch(() => null);
    if (!s || s.mtimeMs > entry.mtime) {
      delete cacheMap[mapKey];
      await writeCoverMap(cacheMap);
      return null;
    }

    const cachePath = join(PERSISTENT_COVER_DIR, entry.cacheFile);
    const buf = await readFile(cachePath).catch(() => null);
    if (!buf) return null;

    const isJpeg = entry.cacheFile.endsWith('.jpg');
    const dataUrl = isJpeg
      ? `data:image/jpeg;base64,${buf.toString('base64')}`
      : `data:image/png;base64,${buf.toString('base64')}`;
    return { type: 'image', data: dataUrl };
  } catch (e) {
    logger.warn('cover', `getPersistentCover failed for ${mapKey}`, e);
    return null;
  }
}

async function getPersistentCover(
  filePath: string
): Promise<{ type: 'video' | 'image' | null; data: string | null } | null> {
  return getPersistentEntry(filePath, filePath);
}

async function savePersistentEntry(
  mapKey: string,
  binary: Buffer,
  ext: string,
  sourcePath: string
): Promise<void> {
  try {
    await mkdir(PERSISTENT_COVER_DIR, { recursive: true });
    const hash = hashPath(mapKey);
    const cacheFile = `${hash}.${ext}`;
    const cachePath = join(PERSISTENT_COVER_DIR, cacheFile);
    await writeFile(cachePath, binary);

    const cacheMap = await readCoverMap();
    const s = await stat(sourcePath).catch(() => null);
    cacheMap[mapKey] = { cacheFile, mtime: s?.mtimeMs ?? Date.now() };
    // Debounce: mapa rośnie z biblioteką, więc pełna serializacja po każdej
    // okładce była O(n²) przy pierwszym przeglądaniu dużej kolekcji.
    scheduleCoverMapWrite(cacheMap);
  } catch (e) {
    logger.warn('cover', `savePersistentCover failed for ${mapKey}`, e);
  }
}

async function savePersistentCover(filePath: string, binary: Buffer, ext: string): Promise<void> {
  return savePersistentEntry(filePath, binary, ext, filePath);
}

async function extractAudioCover(filePath: string): Promise<string | null> {
  try {
    const { parseFile } = await loadMusicMetadata();
    const meta = await parseFile(filePath, { duration: false });
    if (meta.common.picture && meta.common.picture.length > 0) {
      const pic = meta.common.picture[0];
      let buf = Buffer.from(pic.data);
      let imgExt = pic.format === 'image/jpeg' ? 'jpg' : pic.format.replace('image/', '');
      try {
        const sharp = await loadSharp();
        // Kwadratowy kadr: kafelki są kwadratowe i używają `object-cover`.
        // Wcześniej `inside` zostawiał z 16:9 tylko 500×281, więc kwadrat
        // rozciągał krótszy bok o ~1,8× i okładka była miękka mimo 500 px.
        const resized = await sharp(buf)
          .resize(500, 500, { fit: 'cover', position: 'centre' })
          .jpeg({ quality: 85 })
          .toBuffer();
        buf = resized;
        imgExt = 'jpg';
      } catch (e) {
        logger.warn('cover', `cover resize failed for ${filePath}`, e);
      }
      // Fire-and-forget: okładka jest już zwrócona; persistencja nie może
      // jej opóźniać, ale intencja jest jawna, aby nie odczytano tego jako wyciekłego promise.
      void savePersistentCover(filePath, buf, imgExt);
      return `data:image/jpeg;base64,${buf.toString('base64')}`;
    }
  } catch (e) {
    if (isEnoent(e)) {
      rememberMissing(filePath);
      notifyMissingFile(filePath);
      logger.info('cover', `file missing, skip cover for ${filePath}`);
      return null;
    }
    logger.warn('cover', `no cover in metadata for ${filePath}`, e);
  }
  return extractEmbeddedCover(filePath);
}

async function extractVideoFrame(filePath: string, time = '00:00:00.5'): Promise<string | null> {
  try {
    const ffmpeg = (await resolveBin('ffmpeg')) || 'ffmpeg';
    await mkdir(getTempDir(), { recursive: true });
    const outPath = join(getTempDir(), `frame_${uniqueId()}.jpg`);
    await runCommand(
      ffmpeg,
      [
        '-v',
        'quiet',
        '-ss',
        time,
        '-i',
        filePath,
        '-vframes',
        '1',
        '-q:v',
        '2',
        '-update',
        '1',
        outPath,
        '-y'
      ],
      { timeout: 15000 }
    );
    const buf = await readFile(outPath);
    await unlink(outPath).catch(() => {
      /* best-effort */
    });
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch (e) {
    logger.warn('cover', `extractVideoFrame failed for ${filePath}`, e);
    return null;
  }
}

async function extractEmbeddedCover(filePath: string): Promise<string | null> {
  try {
    const ffmpeg = (await resolveBin('ffmpeg')) || 'ffmpeg';
    await mkdir(getTempDir(), { recursive: true });
    const outPath = join(getTempDir(), `cover_${uniqueId()}.jpg`);
    await runCommand(
      ffmpeg,
      ['-v', 'quiet', '-i', filePath, '-vframes', '1', '-q:v', '2', '-update', '1', outPath, '-y'],
      { timeout: 15000 }
    );
    const buf = await readFile(outPath);
    await unlink(outPath).catch(() => {
      /* best-effort */
    });
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function waitForCoverLock(filePath: string): Promise<void> {
  return new Promise<void>((resolve) => {
    coverCacheLocks.get(filePath)?.push(resolve);
    // Timeout bezpieczeństwa, aby oczekujący nigdy nie utknął, jeśli właściciel padnie.
    setTimeout(resolve, 5000);
  });
}

const missingCache = new Map<string, number>();
const MISSING_TTL = 5 * 60 * 1000;
/**
 * TTL decydował tylko o tym, kiedy miss był *respektowany*; same wpisy nigdy
 * nie były usuwane, więc długa sesja skanowania biblioteki z wieloma przeniesionymi lub usuniętymi
 * plikami rozrastała tę mapę tak długo, jak aplikacja pozostawała w zasobniku.
 */
const MISSING_MAX = 2000;

function rememberMissing(filePath: string): void {
  // Kolejność wstawiania jest od najstarszych, więc początek to wpis do usunięcia.
  missingCache.set(filePath, Date.now());
  while (missingCache.size > MISSING_MAX) {
    missingCache.delete(missingCache.keys().next().value as string);
  }
}

async function resizeCoverDataUrl(
  dataUrl: string,
  size: number,
  filePath: string
): Promise<string | null> {
  try {
    const sharp = await loadSharp();
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const buf = await sharp(Buffer.from(base64, 'base64'))
      .resize(size, size, { fit: 'cover', position: 'centre', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch (e) {
    logger.warn('cover', `cover resize failed for ${filePath}`, e);
    return null;
  }
}

async function variantMtimeMatches(filePath: string, mtimeMs: number): Promise<boolean> {
  try {
    const { mtimeMs: current } = await stat(filePath);
    return current <= mtimeMs;
  } catch {
    // Plik zniknął lub nie da się go sprawdzić — wymuś ponowną ekstrakcję,
    // żeby `getBaseCover` pokazał właściwy stan (miss/ENOENT).
    return false;
  }
}

async function getCoverVariant(
  filePath: string,
  size: number
): Promise<{ type: 'video' | 'image' | null; data: string | null }> {
  const key = `${filePath}|${size}`;
  const cached = coverVariantCache.get(key);
  if (cached) {
    const fresh =
      Date.now() - cached.checkedAt < COVER_STAT_TTL_MS
        ? true
        : await variantMtimeMatches(filePath, cached.mtimeMs);
    if (fresh) {
      // LRU: odśwież kolejność, aby eviction usuwał najdawniej używane warianty.
      cached.checkedAt = Date.now();
      coverVariantCache.delete(key);
      coverVariantCache.set(key, cached);
      return cached.result;
    }
    coverVariantCache.delete(key);
  }
  const pending = coverVariantLocks.get(key);
  if (pending) return pending;

  // Jedna ekstrakcja na plik i rozmiar — dziesiątki kafelków tego samego albumu
  // nie mogą równolegle skalować tej samej okładki.
  const job = (async (): Promise<{ type: 'video' | 'image' | null; data: string | null }> => {
    const base = await getBaseCover(filePath);
    if (base.type !== 'image' || !base.data?.startsWith('data:')) return base;
    const resized = await resizeCoverDataUrl(base.data, size, filePath);
    if (!resized) return base;
    const result = { type: 'image' as const, data: resized };
    const s = await stat(filePath).catch(() => null);
    coverVariantCache.set(key, {
      result,
      mtimeMs: s?.mtimeMs ?? Date.now(),
      checkedAt: Date.now()
    });
    evictCache(
      coverVariantCache,
      cacheMaxSize,
      VARIANT_CACHE_MAX_BYTES,
      (value) => value.result.data.length
    );
    return result;
  })();
  coverVariantLocks.set(key, job);
  try {
    return await job;
  } finally {
    coverVariantLocks.delete(key);
  }
}

/**
 * Okładka pliku. `size` jest kwantyzowany do `COVER_SIZE_BUCKETS`; domyślny
 * rozmiar wraca z bazowego cache (500 px), mniejsze warianty są skalowane
 * raz i trzymane osobno, więc siatki nie ciągną pełnych okładek do pamięci.
 */
export async function extractAndCacheCover(
  filePath: string,
  size?: number
): Promise<{ type: 'video' | 'image' | null; data: string | null }> {
  const bucket = normaliseCoverSize(size);
  if (bucket === DEFAULT_COVER_SIZE) return getBaseCover(filePath);
  return getCoverVariant(filePath, bucket);
}

async function getBaseCover(
  filePath: string
): Promise<{ type: 'video' | 'image' | null; data: string | null }> {
  const miss = missingCache.get(filePath);
  if (miss && Date.now() - miss < MISSING_TTL) return { type: null, data: null };
  // Jeden stat: wynik jest ponownie użyty dla mtime wpisu cache niżej.
  let fileStat: Awaited<ReturnType<typeof stat>> | null = null;
  try {
    fileStat = await stat(filePath);
  } catch (e) {
    if (isEnoent(e)) {
      rememberMissing(filePath);
      notifyMissingFile(filePath);
      logger.info('cover', `file missing, skip cover for ${filePath}`);
      return { type: null, data: null };
    }
  }
  // Najpierw sprawdź cache RAM — dopiero przy miss uruchamiaj kosztowne
  // `findSiblingVideo` (10 synchronicznych `statSync`) i blokadę ekstrakcji.
  const earlyCached = await getCachedCover(filePath);
  if (earlyCached) return earlyCached;

  // Poprzedni wywołujący może już wyodrębniać ten plik — poczekaj na niego i
  // użyj ponownie zbuforowanego wyniku (nawet wynik "brak okładki" jest buforowany).
  if (coverCacheLocks.has(filePath)) {
    await waitForCoverLock(filePath);
    const waited = await getCachedCover(filePath);
    if (waited) return waited;
  }

  // Zajmij blokadę synchronicznie (bez await między sprawdzeniem a ustawieniem), aby tylko
  // jeden wywołujący mógł kiedykolwiek równolegle wyodrębniać dany plik.
  coverCacheLocks.set(filePath, []);

  try {
    const siblingVideo = await findSiblingVideo(filePath);
    const ext = extname(filePath).toLowerCase();
    let result: { type: 'video' | 'image' | null; data: string | null } = {
      type: null,
      data: null
    };

    if (siblingVideo) {
      // Sibling video zostaje okładką-wideo (compact/pełny widok odtwarzają je jako
      // animację). Statyczne siatki proszą o nieruchomą klatkę przez `MediaCover still`.
      result = { type: 'video', data: siblingVideo };
    } else if (AUDIO_EXTS.includes(ext)) {
      const cover = await extractAudioCover(filePath);
      if (cover) result = { type: 'image', data: cover };
    } else if (VIDEO_EXTS.includes(ext)) {
      const frame = await extractVideoFrame(filePath);
      result = frame ? { type: 'image', data: frame } : { type: null, data: null };
    } else {
      result = { type: null, data: null };
    }

    cacheSet(
      coverResultCache,
      filePath,
      {
        result,
        mtimeMs: fileStat?.mtimeMs ?? Date.now(),
        checkedAt: Date.now()
      },
      cacheMaxSize,
      DEFAULT_CACHE_MAX_BYTES,
      coverBytes
    );

    if (result.type === 'image' && result.data?.startsWith('data:')) {
      const match = result.data.match(/^data:image\/(\w+);base64,(.+)$/);
      if (match) {
        // Wszystkie świeżo wyodrębnione okładki są JPEG (sharp/ffmpeg).
        const buf = Buffer.from(match[2], 'base64');
        void savePersistentCover(filePath, buf, 'jpg');
      }
    }

    return result;
  } finally {
    const waiting = coverCacheLocks.get(filePath);
    coverCacheLocks.delete(filePath);
    if (waiting) waiting.forEach((r) => r());
  }
}

/**
 * Nieruchoma klatka okładki dla statycznych siatek. Dla audio z wideo-okładką
 * wyciąga klatkę z wideo i zapisuje ją w trwałym cache (klucz `still:<ścieżka>`),
 * więc po restarcie nie trzeba jej generować ponownie.
 */
export async function extractAndCacheStill(
  filePath: string,
  size?: number
): Promise<{ type: 'image' | null; data: string | null }> {
  const bucket = normaliseCoverSize(size);
  const cover = await extractAndCacheCover(
    filePath,
    bucket === DEFAULT_COVER_SIZE ? undefined : bucket
  );
  if (!cover?.data) return { type: null, data: null };
  if (cover.type === 'image') return { type: 'image', data: cover.data };

  const videoPath = cover.data;
  const mapKey = `still:${filePath}`;
  const cached = await getPersistentEntry(mapKey, videoPath);
  if (cached?.data) {
    if (bucket === DEFAULT_COVER_SIZE) return { type: 'image', data: cached.data };
    const resized = await resizeCoverDataUrl(cached.data, bucket, filePath);
    return { type: 'image', data: resized ?? cached.data };
  }

  const frame = await extractVideoFrame(videoPath);
  if (!frame) return { type: null, data: null };
  // Trwały cache zostaje w bazowym rozmiarze, więc kolejne rozmiary nie
  // wymagają ponownej ekstrakcji klatki ffmpeg-iem.
  const match = frame.match(/^data:image\/(\w+);base64,(.+)$/);
  if (match) {
    void savePersistentEntry(mapKey, Buffer.from(match[2], 'base64'), 'jpg', videoPath);
  }
  if (bucket === DEFAULT_COVER_SIZE) return { type: 'image', data: frame };
  const resized = await resizeCoverDataUrl(frame, bucket, filePath);
  return { type: 'image', data: resized ?? frame };
}

async function getCachedCover(
  filePath: string
): Promise<{ type: 'video' | 'image' | null; data: string | null } | null> {
  const memCached = coverResultCache.get(filePath);
  if (memCached) {
    // LRU: odśwież kolejność w Map, żeby eviction usuwał najdawniej używane wpisy.
    coverResultCache.delete(filePath);
    coverResultCache.set(filePath, memCached);
    // Wystarczająco świeże — pomiń wywołanie systemowe stat().
    if (Date.now() - memCached.checkedAt < COVER_STAT_TTL_MS) return memCached.result;
    try {
      const { mtimeMs } = await stat(filePath);
      if (mtimeMs <= memCached.mtimeMs) {
        memCached.checkedAt = Date.now();
        return memCached.result;
      }
    } catch (e) {
      logger.warn('cover', `mem cache size check failed for ${filePath}`, e);
    }
    coverResultCache.delete(filePath);
    invalidateCoverVariants(filePath);
  }

  const diskCached = await getPersistentCover(filePath);
  if (diskCached) {
    const s = await stat(filePath).catch(() => null);
    cacheSet(
      coverResultCache,
      filePath,
      {
        result: diskCached,
        mtimeMs: s?.mtimeMs ?? Date.now(),
        checkedAt: Date.now()
      },
      cacheMaxSize,
      DEFAULT_CACHE_MAX_BYTES,
      coverBytes
    );
    return diskCached;
  }

  return null;
}

export async function clearCoverCache(): Promise<{ removed: number; bytesFreed: number }> {
  try {
    coverResultCache.clear();
    coverVariantCache.clear();
    coverVariantLocks.clear();
    durationCache.clear();
    const { removed, bytesFreed } = await clearDirContents(PERSISTENT_COVER_DIR);
    await writeCoverMap({});
    return { removed, bytesFreed };
  } catch (e) {
    logger.warn('cover', 'clearCoverCache failed', e);
    return { removed: 0, bytesFreed: 0 };
  }
}

// Wersja trwałego cache. v3: okładki audio są kadrowane do kwadratu
// (`fit: cover`), bo stare wpisy 500×281 z 16:9 rozciągały się na kwadratowych
// kafelkach. v2 czyściło wpisy sprzed zwracania ścieżki towarzyszącego wideo.
// Cache jest wyłącznie optymalizacją — po wyczyszczeniu odbuduje się sam.
const COVER_CACHE_VERSION_KEY = '__v3_square_cover__';

/**
 * Jednorazowa migracja trwałego cache okładek. Musi być wywołana jawnie przy
 * starcie aplikacji (po gotowości store) — nigdy jako efekt uboczny importu,
 * który kiedyś usuwał pliki tylko dlatego, że moduł został zaimportowany.
 */
export async function initCoverCache(): Promise<void> {
  try {
    const cacheMap = await readCoverMap();
    if (cacheMap[COVER_CACHE_VERSION_KEY]) return; // already cleaned
    const { readdir, rm } = await import('fs/promises');
    const entries = await readdir(PERSISTENT_COVER_DIR).catch(() => [] as string[]);
    for (const entry of entries) {
      if (entry === '.' || entry === '..') continue;
      await rm(join(PERSISTENT_COVER_DIR, entry), { force: true }).catch(() => {
        /* best-effort */
      });
    }
    await writeCoverMap({
      [COVER_CACHE_VERSION_KEY]: { cacheFile: '', mtime: Date.now() }
    });
    logger.info('cover', 'persistent cover cache cleared for square cover migration');
  } catch (e) {
    logger.warn('cover', 'stale cache cleanup failed', e);
  }
}
