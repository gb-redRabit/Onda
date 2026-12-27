import { DEFAULT_COVER_SIZE, normaliseCoverSize } from '@shared/constants';

/** Utwory strumieniowe mogą mieć zdalne URL-e http(s) zamiast lokalnych ścieżek. */
export function isRemoteUrl(filePath: string): boolean {
  return /^https?:\/\//i.test(filePath) || filePath.startsWith('//');
}

// Klucz cache: rozmiar jest kwantyzowany do wspólnych kubełków, więc 132 i 160 px
// dzielą jeden wariant, a domyślne 500 px zostaje pod samą ścieżką (zgodnie z
// innymi wywołaniami `getCover(path)` bez rozmiaru).
export function coverKey(filePath: string, size?: number): string {
  const bucket = normaliseCoverSize(size);
  return bucket === DEFAULT_COVER_SIZE ? filePath : `${filePath}|${bucket}`;
}

export function coverRequestSize(size?: number): number | undefined {
  const bucket = normaliseCoverSize(size);
  return bucket === DEFAULT_COVER_SIZE ? undefined : bucket;
}
