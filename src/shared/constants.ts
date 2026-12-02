import { MIME_TYPES } from './mime';

// Listy rozszerzeń wyprowadzone z tabeli MIME, żeby nie mogły się rozjechać:
// wcześniej były osobnymi literałami, a `.alac` istniał tylko tutaj (bez MIME).
// Kolejność jest deterministyczna (kolejność kluczy `MIME_TYPES`).
function extsByMimePrefix(prefix: string): string[] {
  return Object.entries(MIME_TYPES)
    .filter(([, type]) => type.startsWith(prefix))
    .map(([ext]) => ext);
}

export const VIDEO_EXTS = extsByMimePrefix('video/');
export const AUDIO_EXTS = extsByMimePrefix('audio/');
export const IMAGE_EXTS = extsByMimePrefix('image/');

// Opcje formatu/jakości pobierania współdzielone między procesem głównym a
// rendererem. `best` dla audio oznacza "native" (bez ponownego kodowania), a
// reszta to jawne cele konwersji.
export const AUDIO_FORMATS = ['best', 'mp3', 'flac', 'ogg', 'aac', 'opus', 'm4a', 'wav'] as const;
export const VIDEO_QUALITIES = ['best', '2160p', '1440p', '1080p', '720p', '480p'] as const;
export const VIDEO_CONTAINERS = ['mp4', 'mkv', 'webm'] as const;

// Górna granica wymiarów miniatury / skalowania żądanych przez IPC lub onda://
// (wejście z renderera jest niezaufane — nigdy nie pozwól na nieograniczoną pracę sharp).
export const MAX_THUMB_SIZE = 1024;
export const MAX_RESIZE_WIDTH = 4000;

// Rozmiary okładek w cache. Zapytania z renderera są kwantyzowane do tych
// kubełków, żeby 132/160 px nie tworzyły osobnych wariantów i nie mnożyły
// wpisów w pamięci.
export const COVER_SIZE_BUCKETS = [64, 160, 256, 320, 384, 448, 500] as const;
export const DEFAULT_COVER_SIZE = 500;

export function normaliseCoverSize(size?: number): number {
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return DEFAULT_COVER_SIZE;
  return COVER_SIZE_BUCKETS.find((bucket) => size <= bucket) ?? DEFAULT_COVER_SIZE;
}

// Minimalna pozycja (s) uprawniająca do zapisu/wznowienia odtwarzania. Jedno źródło prawdy
// dla silnika audio (zapis pozycji), mostka do store głównego, karty „Kontynuuj" i openMedia;
// wcześniej literał `5` był powielony w czterech miejscach.
export const RESUME_MIN_SECONDS = 5;

// User-Agent przypominający przeglądarkę. Współdzielony przez serwery providerów,
// scrapery i proxy strumieni (wcześniej ten sam literał w ośmiu miejscach).
export const CHROME_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
