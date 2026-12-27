import { stat } from 'fs/promises';
import { extname } from 'path';
import { loadMusicMetadata } from '../../utils/lazy-music-metadata';
import { notifyMissingFile } from '../../utils/missing-file-notifier';
import { loadSharp } from '../../utils/lazy-sharp';
import {
  AUDIO_EXTS,
  VIDEO_EXTS,
  DEFAULT_COVER_SIZE,
  normaliseCoverSize
} from '../../../shared/constants';
import { findSiblingVideo, isEnoent } from './cover-cache-helpers';
import { clearDirContents } from '../../utils/clear-dir';
import { logger } from '../../../shared/logger';
import { writeCoverMap } from './cover-map';
import {
  PERSISTENT_COVER_DIR,
  getPersistentCover,
  getPersistentEntry,
  savePersistentCover,
  savePersistentEntry
} from './cover-persistent';
import { extractEmbeddedCover, extractVideoFrame, resizeCoverDataUrl } from './cover-extract';
import { coverCacheMemory, COVER_STAT_TTL_MS, type CachedDuration } from './cover-cache-memory';

export { getTempDir, PERSISTENT_COVER_DIR, initCoverCache } from './cover-persistent';

export { getStore } from './cover-store';
export { COVER_CACHE_MAP_KEY } from './cover-map';

export type { CachedDuration };

/** Ustawienia limitu wpis?w cache ok?adek (Ustawienia ? Biblioteka). */
export function applyCoverCacheSettings(maxEntries?: number): void {
  coverCacheMemory.applySettings(maxEntries);
}

/** Uniewa?nia ok?adk? w pami?ci dla jednego pliku (np. po przepisaniu jego tag?w). */
export function invalidateCachedCover(filePath: string): void {
  coverCacheMemory.invalidate(filePath);
}

export function getCachedDuration(filePath: string): CachedDuration | undefined {
  return coverCacheMemory.getCachedDuration(filePath);
}

/** Rozmiar obu pami?ciowych cache ok?adek ? eksponowany w Diagnostyce. */
export function getCoverCacheStats(): {
  entries: number;
  bytes: number;
  variantEntries: number;
  variantBytes: number;
} {
  return coverCacheMemory.stats();
}

export function setCachedDuration(filePath: string, value: CachedDuration): void {
  coverCacheMemory.setCachedDuration(filePath, value);
}

export function deleteCachedDuration(filePath: string): void {
  coverCacheMemory.deleteCachedDuration(filePath);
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
      coverCacheMemory.rememberMissing(filePath);
      notifyMissingFile(filePath);
      logger.info('cover', `file missing, skip cover for ${filePath}`);
      return null;
    }
    logger.warn('cover', `no cover in metadata for ${filePath}`, e);
  }
  return extractEmbeddedCover(filePath);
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
  const cached = coverCacheMemory.getVariant(key);
  if (cached) {
    const fresh =
      Date.now() - cached.checkedAt < COVER_STAT_TTL_MS
        ? true
        : await variantMtimeMatches(filePath, cached.mtimeMs);
    if (fresh) {
      // LRU: odśwież kolejność, aby eviction usuwał najdawniej używane warianty.
      cached.checkedAt = Date.now();
      coverCacheMemory.touchVariant(key, cached);
      return cached.result;
    }
    coverCacheMemory.deleteVariant(key);
  }
  const pending = coverCacheMemory.getVariantJob(key);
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
    coverCacheMemory.setVariant(key, {
      result,
      mtimeMs: s?.mtimeMs ?? Date.now(),
      checkedAt: Date.now()
    });
    return result;
  })();
  coverCacheMemory.setVariantJob(key, job);
  try {
    return await job;
  } finally {
    coverCacheMemory.deleteVariantJob(key);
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
  if (coverCacheMemory.isMissing(filePath)) return { type: null, data: null };
  // Jeden stat: wynik jest ponownie użyty dla mtime wpisu cache niżej.
  let fileStat: Awaited<ReturnType<typeof stat>> | null = null;
  try {
    fileStat = await stat(filePath);
  } catch (e) {
    if (isEnoent(e)) {
      coverCacheMemory.rememberMissing(filePath);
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
  if (coverCacheMemory.hasCoverLock(filePath)) {
    await coverCacheMemory.waitForCoverLock(filePath);
    const waited = await getCachedCover(filePath);
    if (waited) return waited;
  }

  // Zajmij blokadę synchronicznie (bez await między sprawdzeniem a ustawieniem), aby tylko
  // jeden wywołujący mógł kiedykolwiek równolegle wyodrębniać dany plik.
  coverCacheMemory.beginCoverLock(filePath);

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

    coverCacheMemory.setResult(filePath, {
      result,
      mtimeMs: fileStat?.mtimeMs ?? Date.now(),
      checkedAt: Date.now()
    });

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
    coverCacheMemory.endCoverLock(filePath);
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
  const memCached = coverCacheMemory.getResult(filePath);
  if (memCached) {
    // LRU: odśwież kolejność w Map, żeby eviction usuwał najdawniej używane wpisy.
    coverCacheMemory.touchResult(filePath, memCached);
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
    coverCacheMemory.invalidate(filePath);
  }

  const diskCached = await getPersistentCover(filePath);
  if (diskCached) {
    const s = await stat(filePath).catch(() => null);
    coverCacheMemory.setResult(filePath, {
      result: diskCached,
      mtimeMs: s?.mtimeMs ?? Date.now(),
      checkedAt: Date.now()
    });
    return diskCached;
  }

  return null;
}

export async function clearCoverCache(): Promise<{ removed: number; bytesFreed: number }> {
  try {
    coverCacheMemory.clear();
    const { removed, bytesFreed } = await clearDirContents(PERSISTENT_COVER_DIR);
    await writeCoverMap({});
    return { removed, bytesFreed };
  } catch (e) {
    logger.warn('cover', 'clearCoverCache failed', e);
    return { removed: 0, bytesFreed: 0 };
  }
}
