import { SizedMap } from '../../utils/sized-map';
import { evictCache } from './cover-cache-helpers';

export interface CachedCover {
  result: { type: 'video' | 'image' | null; data: string | null };
  mtimeMs: number;
  checkedAt: number;
}

export interface CachedCoverVariant {
  result: { type: 'image'; data: string };
  mtimeMs: number;
  checkedAt: number;
}

export type CachedDuration = { duration: number; mtimeMs: number };

// Ponownie waliduje okładkę z cache w pamięci względem mtime pliku najwyżej raz na TTL,
// aby uniknąć wywołania systemowego stat() przy każdym trafieniu okładki.
export const COVER_STAT_TTL_MS = 60_000;
const MISSING_TTL = 5 * 60 * 1000;
const MISSING_MAX = 2000;

const DEFAULT_CACHE_MAX_SIZE = 5000;
// Okładki to data URL-e (~50 KB po resize). Sam limit 5000 wpisów pozwalał
// cache urosnąć do ~250 MB; 96 MB pokrywa kilkadziesiąt ekranów siatek.
const DEFAULT_CACHE_MAX_BYTES = 96 * 1024 * 1024;
// Warianty są małe (kilkanaście KB), ale jest ich więcej niż okładek bazowych.
const VARIANT_CACHE_MAX_BYTES = 64 * 1024 * 1024;

function coverBytes(value: CachedCover): number {
  return value.result.data?.length ?? 0;
}

function cacheSet<T>(
  map: Map<string, T>,
  key: string,
  value: T,
  maxSize: number,
  maxBytes?: number,
  sizeOf?: (value: T) => number
): void {
  map.set(key, value);
  evictCache(map, maxSize, maxBytes, sizeOf);
}

/**
 * Pamięciowe cache okładek, wariantów i czasów trwania oraz blokady ekstrakcji,
 * TTL dla brakujących plików i statystyki. Mutable mapy nie są eksportowane —
 * dostęp jest tylko przez metody klasy, żeby nie dało się obejść eviction.
 */
class CoverCacheMemory {
  private readonly coverResultCache: SizedMap<string, CachedCover>;
  private readonly coverVariantCache: SizedMap<string, CachedCoverVariant>;
  private readonly coverVariantLocks = new Map<
    string,
    Promise<{ type: 'video' | 'image' | null; data: string | null }>
  >();
  private readonly durationCache = new Map<string, CachedDuration>();
  private readonly coverCacheLocks = new Map<string, Array<() => void>>();
  private readonly missingCache = new Map<string, number>();
  private cacheMaxSize = DEFAULT_CACHE_MAX_SIZE;

  constructor() {
    this.coverResultCache = new SizedMap<string, CachedCover>(coverBytes);
    this.coverVariantCache = new SizedMap<string, CachedCoverVariant>(
      (value) => value.result.data.length
    );
  }

  applySettings(maxEntries?: number): void {
    if (typeof maxEntries === 'number' && maxEntries > 0) {
      this.cacheMaxSize = Math.round(maxEntries);
    }
  }

  /** Unieważnia okładkę i jej warianty w pamięci dla jednego pliku. */
  invalidate(filePath: string): void {
    this.coverResultCache.delete(filePath);
    const prefix = `${filePath}|`;
    for (const key of this.coverVariantCache.keys()) {
      if (key.startsWith(prefix)) this.coverVariantCache.delete(key);
    }
  }

  getCachedDuration(filePath: string): CachedDuration | undefined {
    return this.durationCache.get(filePath);
  }

  setCachedDuration(filePath: string, value: CachedDuration): void {
    cacheSet(this.durationCache, filePath, value, this.cacheMaxSize);
  }

  deleteCachedDuration(filePath: string): void {
    this.durationCache.delete(filePath);
  }

  stats(): {
    entries: number;
    bytes: number;
    variantEntries: number;
    variantBytes: number;
  } {
    return {
      entries: this.coverResultCache.size,
      bytes: this.coverResultCache.totalBytes,
      variantEntries: this.coverVariantCache.size,
      variantBytes: this.coverVariantCache.totalBytes
    };
  }

  getResult(filePath: string): CachedCover | undefined {
    return this.coverResultCache.get(filePath);
  }

  /** Odświeża kolejność LRU wpisu wyniku. */
  touchResult(filePath: string, entry: CachedCover): void {
    this.coverResultCache.delete(filePath);
    this.coverResultCache.set(filePath, entry);
  }

  setResult(filePath: string, entry: CachedCover): void {
    cacheSet(
      this.coverResultCache,
      filePath,
      entry,
      this.cacheMaxSize,
      DEFAULT_CACHE_MAX_BYTES,
      coverBytes
    );
  }

  getVariant(key: string): CachedCoverVariant | undefined {
    return this.coverVariantCache.get(key);
  }

  touchVariant(key: string, entry: CachedCoverVariant): void {
    this.coverVariantCache.delete(key);
    this.coverVariantCache.set(key, entry);
  }

  setVariant(key: string, entry: CachedCoverVariant): void {
    cacheSet(this.coverVariantCache, key, entry, this.cacheMaxSize, VARIANT_CACHE_MAX_BYTES);
  }

  deleteVariant(key: string): void {
    this.coverVariantCache.delete(key);
  }

  getVariantJob(
    key: string
  ): Promise<{ type: 'video' | 'image' | null; data: string | null }> | undefined {
    return this.coverVariantLocks.get(key);
  }

  setVariantJob(
    key: string,
    job: Promise<{ type: 'video' | 'image' | null; data: string | null }>
  ): void {
    this.coverVariantLocks.set(key, job);
  }

  deleteVariantJob(key: string): void {
    this.coverVariantLocks.delete(key);
  }

  isMissing(filePath: string): boolean {
    const miss = this.missingCache.get(filePath);
    return !!miss && Date.now() - miss < MISSING_TTL;
  }

  rememberMissing(filePath: string): void {
    // Kolejność wstawiania jest od najstarszych, więc początek to wpis do usunięcia.
    this.missingCache.set(filePath, Date.now());
    while (this.missingCache.size > MISSING_MAX) {
      this.missingCache.delete(this.missingCache.keys().next().value as string);
    }
  }

  hasCoverLock(filePath: string): boolean {
    return this.coverCacheLocks.has(filePath);
  }

  beginCoverLock(filePath: string): void {
    this.coverCacheLocks.set(filePath, []);
  }

  waitForCoverLock(filePath: string): Promise<void> {
    return new Promise<void>((resolve) => {
      this.coverCacheLocks.get(filePath)?.push(resolve);
      // Timeout bezpieczeństwa, aby oczekujący nigdy nie utknął, jeśli właściciel padnie.
      setTimeout(resolve, 5000);
    });
  }

  endCoverLock(filePath: string): void {
    const waiting = this.coverCacheLocks.get(filePath);
    this.coverCacheLocks.delete(filePath);
    if (waiting) waiting.forEach((r) => r());
  }

  clear(): void {
    this.coverResultCache.clear();
    this.coverVariantCache.clear();
    this.coverVariantLocks.clear();
    this.durationCache.clear();
  }
}

export const coverCacheMemory = new CoverCacheMemory();
