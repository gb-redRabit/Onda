import { ref, onScopeDispose } from 'vue';
import { logger } from '@shared/logger';
import { cachedThumb, effectiveThumbSize, setCachedThumb } from '@renderer/utils/thumbLoader';

/**
 * Ujednolicony dostęp do miniatur wsadowych dla biblioteki i eksploratora. Pobiera przez
 * `media:batchThumbnails` i współdzieli pojedynczy cache LRU (`thumbLoader`) z
 * per-plikowym `useThumbnail` eksploratora, więc miniatura załadowana przez jedną ścieżkę
 * jest natychmiast dostępna dla drugiej — jeden cache, jedno źródło prawdy.
 */
// Lokalny rekord trzyma tylko to, co widoczne; główny cache (thumbLoader) jest
// współdzielony i ograniczony. Bez limitu rekord rósł z każdym przewiniętym
// plikiem przez cały czas życia widoku.
const MAX_LOCAL_THUMBS = 2000;

type SizeSource = number | (() => number);

export function useMediaAssets(size: SizeSource = 180) {
  const thumbs = ref<Record<string, string>>({});
  let pending: string[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  function cssSize(): number {
    return typeof size === 'function' ? size() : size;
  }

  function requestSize(): number {
    return effectiveThumbSize(cssSize());
  }

  function key(path: string, pixelSize: number): string {
    return `${path}|${pixelSize}`;
  }

  function mergeThumbs(extra: Record<string, string>): void {
    const merged = { ...thumbs.value, ...extra };
    const keys = Object.keys(merged);
    if (keys.length > MAX_LOCAL_THUMBS) {
      // Wpisy mogły zostać usunięte z głównego cache; zachowaj najnowsze.
      const keep = new Set(keys.slice(keys.length - MAX_LOCAL_THUMBS));
      for (const k of keys) if (!keep.has(k)) delete merged[k];
    }
    thumbs.value = merged;
  }

  // 40-milisekundowy timer flush nie może przeżyć zakresu komponentu.
  onScopeDispose(() => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  });

  async function flush(): Promise<void> {
    if (pending.length === 0) return;
    const batch = [...new Set(pending)];
    pending = [];
    const pixelSize = requestSize();
    const filled: Record<string, string> = {};
    const toFetch: string[] = [];
    for (const p of batch) {
      const k = key(p, pixelSize);
      const v = cachedThumb(p, pixelSize) ?? thumbs.value[k];
      if (v) filled[k] = v;
      else toFetch.push(p);
    }
    if (Object.keys(filled).length) mergeThumbs(filled);
    if (toFetch.length === 0) return;
    try {
      const result = (await window.api?.invoke('media:batchThumbnails', toFetch, pixelSize)) as
        Record<string, string> | undefined;
      if (result) {
        const keyed: Record<string, string> = {};
        for (const [path, value] of Object.entries(result)) {
          setCachedThumb(path, pixelSize, value);
          keyed[key(path, pixelSize)] = value;
        }
        mergeThumbs(keyed);
      }
    } catch (e) {
      logger.warn('thumbnails', 'media:batchThumbnails failed', e);
    }
  }

  function request(paths: string[]): void {
    const pixelSize = requestSize();
    const filled: Record<string, string> = {};
    const uniq: string[] = [];
    for (const p of paths) {
      if (!p) continue;
      const k = key(p, pixelSize);
      const v = cachedThumb(p, pixelSize) ?? thumbs.value[k];
      if (v) filled[k] = v;
      else uniq.push(p);
    }
    if (Object.keys(filled).length) mergeThumbs(filled);
    if (uniq.length === 0) return;
    pending.push(...uniq);
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 40);
  }

  function get(path: string): string | undefined {
    const pixelSize = requestSize();
    return thumbs.value[key(path, pixelSize)] ?? cachedThumb(path, pixelSize);
  }

  return { thumbs, request, get, flush };
}
