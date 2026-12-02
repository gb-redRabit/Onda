import { MAX_THUMB_SIZE } from '@shared/constants';
import { LruCache } from './lruCache';

export const thumbTasks: (() => void)[] = [];
let thumbActive = 0;
const THUMB_MAX = 3;
// Duże biblioteki (tysiące obrazów) przewijane w tę i z powrotem nie mogą
// od nowa dekodować miniatur po każdej zmianie widoku; 2000 wpisów to ok. 20-30 MB.
const CACHE_MAX = 2000;
// Wspólna implementacja LRU (zamiast ręcznej pary Map + tablica kolejności).
const thumbCache = new LruCache<string>(CACHE_MAX);
const iconCache = new LruCache<string>(CACHE_MAX);

// Pusty NativeImage serializuje się do `data:image/png;base64,` (bez payloadu).
// Traktuj wszystko bez prawdziwego payloadu jako "brak obrazu", tak by eksplorator nigdy
// nie renderował zepsutego placeholdera <img> i nigdy nie cache'ował pustej ikony.
export function isUsableImageDataUrl(v: string | null | undefined): v is string {
  if (!v || typeof v !== 'string') return false;
  const m = /^data:image\/[\w.+-]+;base64,(.+)$/.exec(v);
  return !!m && m[1].length > 0;
}

/**
 * Rozmiar miniatury w pikselach fizycznych. Ten sam plik bywa wyświetlany
 * w różnych rozmiarach (64 px mozaika folderu, 320 px kafel, 640 px siatka
 * obrazów); bez DPI i bez rozmiaru w kluczu większy kafel dostawał miniaturę
 * wygenerowaną dla mniejszego widoku i był rozmyty.
 */
export function effectiveThumbSize(size: number): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const scaled = Math.round(size * dpr);
  if (!Number.isFinite(scaled) || scaled <= 0) return 320;
  return Math.min(MAX_THUMB_SIZE, scaled);
}

function thumbCacheKey(path: string, size: number): string {
  return `${path}|${size}`;
}

export function cachedThumb(path: string, size: number): string | undefined {
  const v = thumbCache.get(thumbCacheKey(path, size));
  return isUsableImageDataUrl(v) ? v : undefined;
}

export function setCachedThumb(path: string, size: number, dataUrl: string) {
  if (!isUsableImageDataUrl(dataUrl)) return;
  thumbCache.set(thumbCacheKey(path, size), dataUrl);
}

export function cachedIcon(path: string): string | undefined {
  const v = iconCache.get(path);
  return isUsableImageDataUrl(v) ? v : undefined;
}

export function setCachedIcon(path: string, icon: string) {
  if (!isUsableImageDataUrl(icon)) return;
  iconCache.set(path, icon);
}

export function processThumbQueue() {
  while (thumbActive < THUMB_MAX && thumbTasks.length > 0) {
    const task = thumbTasks.shift()!;
    thumbActive++;
    task();
  }
}

export function thumbTaskDone(): void {
  thumbActive--;
  processThumbQueue();
}
