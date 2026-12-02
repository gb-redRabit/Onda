import { BrowserWindow } from 'electron';
import { logger } from '../../shared/logger';

// Ten sam kanał, którego używa cache okładek: renderer usuwa brakujący wpis
// z biblioteki i utrwala to przez `library:saveScanned`. Wiele żądań tego
// samego pliku (odświeżanie miniatury, retry obrazka) nie może zasypać okien.
const DEDUPE_TTL_MS = 5_000;
const DEDUPE_MAX = 500;
const recentlyNotified = new Map<string, number>();

/**
 * Informuje okna, że plik z biblioteki przestał istnieć. Renderer ignoruje
 * ścieżki spoza biblioteki, więc wywołanie jest bezpieczne także dla plików
 * tymczasowych i zewnętrznych.
 */
export function notifyMissingFile(filePath: string): void {
  const now = Date.now();
  const last = recentlyNotified.get(filePath);
  if (last !== undefined && now - last < DEDUPE_TTL_MS) return;
  recentlyNotified.set(filePath, now);
  while (recentlyNotified.size > DEDUPE_MAX) {
    recentlyNotified.delete(recentlyNotified.keys().next().value as string);
  }
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send('library:fileMissing', filePath);
    }
  } catch (e) {
    logger.warn('library', `notifyMissing failed for ${filePath}`, e);
  }
}
