import { app } from 'electron';
import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { replaceFileAtomic } from '../../utils/fs-atomic';
import type { Playlist } from '../../../shared/types/media';
import { logger } from '../../../shared/logger';
import { getStore } from '../cover/cover-cache';

// Playlisty użytkownika trzymamy w osobnym, zwykłym pliku JSON zamiast w
// szyfrowanym electron-store. Wcześniej każdy zapis playlist (często 1-2 MB)
// przepisywał i szyfrował cały config razem z ustawieniami, a każde zapisanie
// ustawienia serializowało również playlisty. Teraz zapis ustawień jest mały,
// a playlisty mają własny plik z atomową podmianą i migracją starego klucza.
const EMPTY: Playlist[] = [];

let cache: Playlist[] | null = null;
let loadingPromise: Promise<Playlist[]> | null = null;
let writeInFlight: Promise<void> | null = null;
let pendingWrite: Playlist[] | null = null;

export function isValidPlaylistArray(value: unknown): value is Playlist[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as Playlist).id === 'string' &&
        typeof (item as Playlist).name === 'string' &&
        Array.isArray((item as Playlist).tracks)
    )
  );
}

function filePath(): string {
  return join(app.getPath('userData'), 'playlists.json');
}

async function writePlaylistsFile(list: Playlist[]): Promise<void> {
  const target = filePath();
  const tmp = `${target}.tmp`;
  const payload = JSON.stringify(list);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(tmp, payload, 'utf-8');
  await replaceFileAtomic(tmp, target);
}

async function readPlaylistsFile(): Promise<Playlist[] | null> {
  let raw: string;
  try {
    raw = await readFile(filePath(), 'utf-8');
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (isValidPlaylistArray(parsed)) return parsed;
    logger.warn('library', 'playlists.json has unexpected shape — moving it aside');
  } catch (e) {
    logger.warn('library', 'playlists.json is corrupt — moving it aside', e);
  }
  try {
    await rename(filePath(), `${filePath()}.corrupt-${Date.now()}`);
  } catch {
    // Brak pliku / zablokowany — i tak spróbujemy odzyskać dane ze starego store.
  }
  return null;
}

async function migrateFromStore(): Promise<Playlist[]> {
  try {
    const store = await getStore();
    const legacy = store.get('playlists', null) as unknown;
    if (legacy === null || legacy === undefined) return EMPTY;
    if (!isValidPlaylistArray(legacy)) {
      store.delete('playlists');
      return EMPTY;
    }
    if (legacy.length > 0) {
      try {
        await writePlaylistsFile(legacy);
      } catch (e) {
        // Nie usuwamy klucza, jeśli zapisu pliku się nie udało.
        logger.warn('library', 'failed to migrate playlists to playlists.json', e);
        return legacy;
      }
    }
    store.delete('playlists');
    logger.info('library', `migrated playlists from electron-store (${legacy.length} playlists)`);
    return legacy;
  } catch {
    return EMPTY;
  }
}

export async function loadPlaylists(): Promise<Playlist[]> {
  if (cache) return cache;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    const fromFile = await readPlaylistsFile();
    cache = fromFile ?? (await migrateFromStore());
    loadingPromise = null;
    return cache;
  })();
  return loadingPromise;
}

/**
 * Zapisuje listę playlist. Kolejne wywołania w trakcie trwającego zapisu są
 * zwijane do najnowszej wersji (coalescing), więc szybkie zmiany nie tworzą
 * kolejki starszych zapisów.
 */
export function savePlaylists(list: Playlist[]): Promise<void> {
  cache = list;
  pendingWrite = list;
  if (writeInFlight) return writeInFlight;
  const run = (async () => {
    try {
      while (pendingWrite) {
        const next = pendingWrite;
        pendingWrite = null;
        await writePlaylistsFile(next);
      }
    } finally {
      writeInFlight = null;
    }
  })();
  writeInFlight = run;
  return run;
}

/** Czeka na trwający zapis (używane przy zamykaniu aplikacji). */
export function flushPlaylists(): Promise<void> {
  return writeInFlight ?? Promise.resolve();
}
