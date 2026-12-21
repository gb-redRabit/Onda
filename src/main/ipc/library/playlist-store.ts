import { app } from 'electron';
import { createHash } from 'crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { replaceFileAtomic } from '../../utils/fs-atomic';
import type { Playlist } from '../../../shared/types/media';
import { logger } from '../../../shared/logger';
import { getStore } from '../cover/cover-cache';

// Playlisty trzymamy jako osobne pliki JSON w katalogu `playlists/` + indeks
// kolejności. Dzięki temu edycja jednej playlisty zapisuje tylko jej plik
// (a nie cały zbiór), a ustawienia nie są już przepisywane razem z playlistami.
// Migracje: stary `playlists.json` (poprzednia wersja) oraz klucz `playlists`
// w electron-store są przenoszone automatycznie przy pierwszym odczycie.

let cache: Playlist[] | null = null;
let loadingPromise: Promise<Playlist[]> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function userDataDir(): string {
  return app.getPath('userData');
}

function playlistsDir(): string {
  return join(userDataDir(), 'playlists');
}

function indexFile(): string {
  return join(userDataDir(), 'playlists-index.json');
}

function legacyFile(): string {
  return join(userDataDir(), 'playlists.json');
}

function playlistFile(id: string): string {
  const hash = createHash('sha256').update(id).digest('hex');
  return join(playlistsDir(), `${hash}.json`);
}

export function isValidPlaylist(value: unknown): value is Playlist {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as Playlist).id === 'string' &&
    (value as Playlist).id.length > 0 &&
    typeof (value as Playlist).name === 'string' &&
    Array.isArray((value as Playlist).tracks)
  );
}

export function isValidPlaylistArray(value: unknown): value is Playlist[] {
  return Array.isArray(value) && value.every(isValidPlaylist);
}

async function safeUnlink(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch {
    // brak pliku — nic do zrobienia
  }
}

async function writeJsonAtomic(target: string, payload: string): Promise<void> {
  const tmp = `${target}.tmp`;
  await mkdir(dirname(target), { recursive: true });
  await writeFile(tmp, payload, 'utf-8');
  await replaceFileAtomic(tmp, target);
}

async function writePlaylistFile(playlist: Playlist): Promise<void> {
  await writeJsonAtomic(playlistFile(playlist.id), JSON.stringify(playlist));
}

async function writeIndexFile(ids: string[]): Promise<void> {
  await writeJsonAtomic(indexFile(), JSON.stringify(ids));
}

async function writeAllPlaylists(list: Playlist[]): Promise<void> {
  for (const playlist of list) await writePlaylistFile(playlist);
  await writeIndexFile(list.map((playlist) => playlist.id));
}

async function readPlaylistFile(id: string): Promise<Playlist | null> {
  try {
    const parsed = JSON.parse(await readFile(playlistFile(id), 'utf-8')) as unknown;
    if (isValidPlaylist(parsed) && parsed.id === id) return parsed;
  } catch {
    // brak pliku lub uszkodzony JSON — pomijamy wpis
  }
  return null;
}

async function readIndexFile(): Promise<string[] | null> {
  let raw: string;
  try {
    raw = await readFile(indexFile(), 'utf-8');
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.every((id) => typeof id === 'string' && id)) {
      return parsed;
    }
  } catch {
    // uszkodzony JSON — kwarantanna poniżej
  }
  logger.warn('library', 'playlists-index.json is corrupt — moving it aside');
  try {
    await rename(indexFile(), `${indexFile()}.corrupt-${Date.now()}`);
  } catch {
    // zablokowany / brak pliku — i tak spróbujemy odzyskać dane z migracji
  }
  return null;
}

async function loadFromDisk(): Promise<Playlist[] | null> {
  const ids = await readIndexFile();
  if (!ids) return null;
  const list: Playlist[] = [];
  for (const id of ids) {
    const playlist = await readPlaylistFile(id);
    if (playlist) list.push(playlist);
  }
  return list;
}

async function readLegacyFile(): Promise<Playlist[] | null> {
  let raw: string;
  try {
    raw = await readFile(legacyFile(), 'utf-8');
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (isValidPlaylistArray(parsed)) return parsed;
  } catch {
    // uszkodzony legacy JSON
  }
  logger.warn('library', 'playlists.json is corrupt — moving it aside');
  try {
    await rename(legacyFile(), `${legacyFile()}.corrupt-${Date.now()}`);
  } catch {
    // ignorujemy
  }
  return null;
}

async function migrateLegacyFile(): Promise<Playlist[] | null> {
  const legacy = await readLegacyFile();
  if (!legacy) return null;
  try {
    await writeAllPlaylists(legacy);
    await safeUnlink(legacyFile());
    logger.info('library', `migrated playlists from playlists.json (${legacy.length} playlists)`);
    return legacy;
  } catch (e) {
    logger.warn('library', 'failed to migrate playlists.json', e);
    return legacy;
  }
}

async function migrateFromStore(): Promise<Playlist[]> {
  try {
    const store = await getStore();
    const legacy = store.get('playlists', null) as unknown;
    if (legacy === null || legacy === undefined) return [];
    if (!isValidPlaylistArray(legacy)) {
      store.delete('playlists');
      return [];
    }
    if (legacy.length > 0) {
      try {
        await writeAllPlaylists(legacy);
      } catch (e) {
        // Nie usuwamy klucza, jeśli zapisu plików się nie udało.
        logger.warn('library', 'failed to migrate playlists from electron-store', e);
        return legacy;
      }
    }
    store.delete('playlists');
    logger.info('library', `migrated playlists from electron-store (${legacy.length} playlists)`);
    return legacy;
  } catch {
    return [];
  }
}

export async function loadPlaylists(): Promise<Playlist[]> {
  if (cache) return cache;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    let loaded = await loadFromDisk();
    if (!loaded) loaded = await migrateLegacyFile();
    if (!loaded) loaded = await migrateFromStore();
    cache = loaded!;
    loadingPromise = null;
    return cache;
  })();
  return loadingPromise;
}

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  const run = writeChain.then(task, task);
  writeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** Zapisuje pojedynczą playlistę (używa go renderer przy każdej mutacji). */
export async function savePlaylist(playlist: Playlist): Promise<void> {
  if (!isValidPlaylist(playlist)) throw new Error('Invalid playlist');
  if (!cache) await loadPlaylists();
  const list = cache!;
  const existing = list.findIndex((item) => item.id === playlist.id);
  if (existing >= 0) list[existing] = playlist;
  else list.push(playlist);
  cache = list;
  await enqueueWrite(async () => {
    await writePlaylistFile(playlist);
    if (existing < 0) await writeIndexFile(list.map((item) => item.id));
  });
}

/** Zapisuje całą listę (import / zgodność wstecz z `playlist:saveAll`). */
export async function savePlaylists(list: Playlist[]): Promise<void> {
  if (!isValidPlaylistArray(list)) throw new Error('Invalid playlists');
  if (!cache) await loadPlaylists();
  const previous = cache!;
  cache = list;
  await enqueueWrite(async () => {
    await writeAllPlaylists(list);
    const nextIds = new Set(list.map((playlist) => playlist.id));
    for (const old of previous) {
      if (!nextIds.has(old.id)) await safeUnlink(playlistFile(old.id));
    }
  });
}

export async function deletePlaylist(id: string): Promise<void> {
  if (!cache) await loadPlaylists();
  const current = cache!;
  if (!current.some((item) => item.id === id)) return;
  const next = current.filter((item) => item.id !== id);
  cache = next;
  await enqueueWrite(async () => {
    await safeUnlink(playlistFile(id));
    await writeIndexFile(next.map((item) => item.id));
  });
}

/** Czeka na wszystkie zakolejkowane zapisy (używane przy zamykaniu aplikacji). */
export function flushPlaylists(): Promise<void> {
  return writeChain;
}
