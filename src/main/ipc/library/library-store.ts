import { app } from 'electron';
import { appendFile, mkdir, readFile, rename, unlink, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { replaceFileAtomic } from '../../utils/fs-atomic';
import type { MediaFile } from '../../../shared/types/media';
import { logger } from '../../../shared/logger';
import { getStore } from '../cover/cover-cache';
import type { LoudnessUpdate } from './loudness-analysis';

// Persistencja przeskanowanej biblioteki, trzymana POZA szyfrowanym electron-store:
// każdy zapis tam ponownie serializował + szyfrował AES całą listę (do 50 tys.
// plików) w wątku main. Ten moduł używa zwykłego pliku JSON z atomowymi
// zapisami i debounce/coalesce, więc serie (aktualizacje statystyk, pobrania) zlewają
// się w jeden zapis (plan 1.2).
export interface LibraryScannedData {
  files: MediaFile[];
  folderTypes: Record<string, 'audio' | 'video' | 'image' | 'mixed'>;
}

/** Zmiana punktowa zamiast pełnego snapshotu — renderer nie nadpisuje całej listy. */
export interface LibraryScannedPatch {
  upsertFiles?: MediaFile[];
  removePaths?: string[];
  folderTypes?: LibraryScannedData['folderTypes'];
}

const EMPTY: LibraryScannedData = { files: [], folderTypes: {} };

/**
 * Liczniki odtworzeń i daty ostatniego odtworzenia, w osobnym pliku.
 *
 * To jedyna część MediaFile, która zmienia się po skanowaniu, i jedyna,
 * która zmienia się często — kończący się utwór, ulubiony odtwarzany dwa razy.
 * Trzymanie ich w głównym pliku oznaczało, że każde odtworzenie serializowało całą
 * bibliotekę, więc kolekcja 50 tys. była przepisywana mniej więcej co półtorej sekundy przez
 * czas sesji słuchania. Tutaj zapis jest proporcjonalny do tego, co
 * faktycznie się zmieniło, a główny plik jest zapisywany tylko gdy skan go odbuduje.
 */
type StatsMap = Record<string, { playCount: number; lastPlayed: number }>;

let cache: LibraryScannedData | null = null;
let loadingPromise: Promise<LibraryScannedData | null> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let writeInFlight: Promise<void> | null = null;
let dirty = false;
let snapshotDirty = false;
let hasSnapshot = false;
let snapshotSeq = 0;
let journalEntries = 0;
const pendingPatches: LibraryScannedPatch[] = [];
// Po tylu patchach dziennik jest kompaktowany do pełnego snapshotu.
const MAX_JOURNAL_ENTRIES = 500;
let statsTimer: ReturnType<typeof setTimeout> | null = null;
let statsWriteInFlight: Promise<void> | null = null;
let statsDirty = false;
let stats: StatsMap = {};

function filePath(): string {
  return join(app.getPath('userData'), 'library-scanned.json');
}

// Zmiany z watchera dopisujemy jako małe linie NDJSON zamiast przepisywać
// cały 6+ MB snapshot przy każdym zdarzeniu. Snapshot (pełny skan/import) czyści dziennik.
function journalPath(): string {
  return join(app.getPath('userData'), 'library-patches.ndjson');
}

function statsPath(): string {
  return join(app.getPath('userData'), 'library-stats.json');
}

async function readStats(): Promise<StatsMap> {
  try {
    const raw = await readFile(statsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as StatsMap;
  } catch {
    // jeszcze nie utworzono
  }
  return {};
}

/** Sidecar wygrywa: jest nowszy niż to, co uchwycił ostatni pełny zapis. */
function applyStats(data: LibraryScannedData): LibraryScannedData {
  for (const file of data.files) {
    const s = stats[file.path];
    if (!s) continue;
    if (typeof s.playCount === 'number') file.playCount = s.playCount;
    if (typeof s.lastPlayed === 'number') file.lastPlayed = s.lastPlayed;
  }
  return data;
}

async function quarantineCorrupt(reason: unknown): Promise<void> {
  logger.warn('library', 'library-scanned.json is corrupt — moving it aside', reason);
  try {
    await rename(filePath(), `${filePath()}.corrupt-${Date.now()}`);
  } catch {
    // Brak pliku / zablokowany antywirusem — startujemy z pustą biblioteką.
  }
}

async function readJson(): Promise<LibraryScannedData | null> {
  let raw: string;
  try {
    raw = await readFile(filePath(), 'utf-8');
  } catch {
    // plik jeszcze nie utworzony (pierwsze uruchomienie)
    return null;
  }
  let parsed: (LibraryScannedData & { journalSeq?: unknown }) | null;
  try {
    parsed = JSON.parse(raw) as LibraryScannedData & { journalSeq?: unknown };
  } catch (e) {
    // Uszkodzony JSON nie może być po cichu nadpisany pustą biblioteką:
    // odkładamy go na bok, żeby dało się odzyskać ręcznie.
    await quarantineCorrupt(e);
    return null;
  }
  if (!parsed || !Array.isArray(parsed.files)) {
    await quarantineCorrupt(new Error('unexpected library-scanned.json shape'));
    return null;
  }
  snapshotSeq = typeof parsed.journalSeq === 'number' ? parsed.journalSeq : 0;
  return { files: parsed.files, folderTypes: parsed.folderTypes ?? {} };
}

// Jednorazowa migracja ze starego klucza szyfrowanego electron-store.
async function migrateFromStore(): Promise<LibraryScannedData | null> {
  try {
    const store = await getStore();
    const legacy = store.get('libraryScanned', null) as LibraryScannedData | null;
    if (legacy && Array.isArray(legacy.files)) {
      const data: LibraryScannedData = {
        files: legacy.files,
        folderTypes: legacy.folderTypes ?? {}
      };
      store.delete('libraryScanned');
      cache = data;
      snapshotDirty = true;
      scheduleLibraryScannedSave(0);
      logger.info(
        'library',
        `migrated libraryScanned from electron-store (${data.files.length} files)`
      );
      return data;
    }
  } catch {
    // store niedostępny — nie ma czego migrować
  }
  return null;
}

export async function loadLibraryScanned(): Promise<LibraryScannedData | null> {
  if (cache) return cache;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    stats = await readStats();
    const fromFile = await readJson();
    let data: LibraryScannedData | null;
    if (fromFile) {
      hasSnapshot = true;
      const replayed = await applyJournal(fromFile);
      data = replayed.data;
      journalEntries = replayed.entries;
    } else {
      data = await migrateFromStore();
      journalEntries = 0;
    }
    cache = applyStats(data ?? EMPTY);
    loadingPromise = null;
    return cache;
  })();
  return loadingPromise;
}

function isUsablePatch(value: unknown): value is LibraryScannedPatch {
  if (!value || typeof value !== 'object') return false;
  const patch = value as LibraryScannedPatch;
  if (
    patch.removePaths !== undefined &&
    (!Array.isArray(patch.removePaths) ||
      !patch.removePaths.every((path) => typeof path === 'string'))
  ) {
    return false;
  }
  if (
    patch.upsertFiles !== undefined &&
    (!Array.isArray(patch.upsertFiles) ||
      !patch.upsertFiles.every(
        (file) => !!file && typeof file === 'object' && typeof file.path === 'string'
      ))
  ) {
    return false;
  }
  if (
    patch.folderTypes !== undefined &&
    (!patch.folderTypes ||
      typeof patch.folderTypes !== 'object' ||
      Array.isArray(patch.folderTypes))
  ) {
    return false;
  }
  return true;
}

function mergePatch(current: LibraryScannedData, patch: LibraryScannedPatch): LibraryScannedData {
  const remove = new Set(patch.removePaths ?? []);
  const upserts = patch.upsertFiles ?? [];
  const updates = new Map(upserts.map((file) => [file.path, file]));
  const files: MediaFile[] = [];
  const seen = new Set<string>();
  for (const file of current.files) {
    if (remove.has(file.path)) continue;
    files.push(updates.get(file.path) ?? file);
    seen.add(file.path);
  }
  for (const file of upserts) {
    if (remove.has(file.path) || seen.has(file.path)) continue;
    files.push(file);
    seen.add(file.path);
  }
  return {
    files,
    folderTypes: patch.folderTypes
      ? { ...current.folderTypes, ...patch.folderTypes }
      : current.folderTypes
  };
}

async function applyJournal(
  base: LibraryScannedData
): Promise<{ data: LibraryScannedData; entries: number }> {
  let raw: string;
  try {
    raw = await readFile(journalPath(), 'utf-8');
  } catch {
    return { data: base, entries: 0 };
  }
  let data = base;
  let entries = 0;
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line) as { v?: unknown; seq?: unknown; patch?: unknown };
      if (!entry || entry.v !== 1 || entry.seq !== snapshotSeq || !isUsablePatch(entry.patch)) {
        continue;
      }
      data = mergePatch(data, entry.patch);
      entries++;
    } catch (e) {
      logger.warn('library', 'ignoring corrupt library-patches.ndjson line', e);
    }
  }
  return { data, entries };
}

export function getLibraryScanned(): LibraryScannedData {
  return cache ?? EMPTY;
}

export function setLibraryScanned(data: LibraryScannedData): void {
  cache = data;
  snapshotDirty = true;
  // Sidecar jest odbudowywany z nowego zbioru plików: musi pobrać liczniki dla
  // plików odtworzonych przez skan i usunąć ścieżki, które już nie istnieją, inaczej
  // rośnie przez całe życie profilu, a przeniesiony plik zachowuje starą historię.
  const next: StatsMap = {};
  for (const file of data.files) {
    const previous = stats[file.path];
    const playCount =
      typeof file.playCount === 'number' && file.playCount > 0
        ? file.playCount
        : previous?.playCount;
    if (typeof playCount !== 'number' || playCount <= 0) continue;
    next[file.path] = {
      playCount,
      lastPlayed:
        typeof file.lastPlayed === 'number' ? file.lastPlayed : (previous?.lastPlayed ?? 0)
    };
  }
  stats = next;
  scheduleStatsSave();
  scheduleLibraryScannedSave();
}

/**
 * Scala zmianę z aktualną biblioteką: usuwa wskazane ścieżki, podmienia
 * istniejące wpisy i dopisuje nowe. `loadLibraryScanned()` jest tu konieczne —
 * bez niego pierwszy patch po starcie nadpisałby cały plik pustą listą.
 */
export async function patchLibraryScanned(patch: LibraryScannedPatch): Promise<void> {
  const remove = new Set(patch.removePaths ?? []);
  const upserts = patch.upsertFiles ?? [];
  if (remove.size === 0 && upserts.length === 0 && !patch.folderTypes) return;
  const current = (await loadLibraryScanned()) ?? EMPTY;
  cache = mergePatch(current, patch);
  // Patch watchera zmienia zwykle kilka plików — nie przebudowuj całej mapy
  // statystyk ani nie zapisuj sidecara, jeśli liczniki się nie zmieniły.
  if (updateStatsForPatch(remove, upserts)) scheduleStatsSave();
  pendingPatches.push(patch);
  scheduleLibraryScannedSave();
}

function updateStatsForPatch(remove: ReadonlySet<string>, upserts: readonly MediaFile[]): boolean {
  let changed = false;
  for (const path of remove) {
    if (!Object.prototype.hasOwnProperty.call(stats, path)) continue;
    delete stats[path];
    changed = true;
  }
  for (const file of upserts) {
    if (remove.has(file.path)) continue;
    const previous = stats[file.path];
    const playCount =
      typeof file.playCount === 'number' && file.playCount > 0
        ? file.playCount
        : previous?.playCount;
    if (typeof playCount !== 'number' || playCount <= 0) {
      if (previous) {
        delete stats[file.path];
        changed = true;
      }
      continue;
    }
    const lastPlayed =
      typeof file.lastPlayed === 'number' ? file.lastPlayed : (previous?.lastPlayed ?? 0);
    if (!previous || previous.playCount !== playCount || previous.lastPlayed !== lastPlayed) {
      stats[file.path] = { playCount, lastPlayed };
      changed = true;
    }
  }
  return changed;
}

export function scheduleLibraryScannedSave(delay = 400): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void flushLibraryScanned();
  }, delay);
}

/**
 * Zapisuje liczniki odtworzeń dla kilku ścieżek i utrwala tylko je.
 *
 * Zwraca, czy cokolwiek się zmieniło, aby wywołujący, który już zaplanował pełny
 * zapis, nie zakolejkował drugiego dla tej samej serii.
 */
export function updateLibraryStats(
  updates: Array<{ path: string; playCount: number; lastPlayed: number }>
): boolean {
  if (!cache || updates.length === 0) return false;
  const byPath = new Map(updates.map((u) => [u.path, u]));
  let changed = false;
  for (const file of cache.files) {
    const u = byPath.get(file.path);
    if (!u) continue;
    file.playCount = u.playCount;
    if (typeof u.lastPlayed === 'number') file.lastPlayed = u.lastPlayed;
    stats[file.path] = { playCount: u.playCount, lastPlayed: u.lastPlayed };
    changed = true;
  }
  if (!changed) return false;
  scheduleStatsSave();
  return true;
}

/**
 * Wpisuje wyniki analizy głośności do metadanych biblioteki. Tagi mają pierwszeństwo:
 * istniejącego `replayGain*Gain` nie nadpisujemy. Zwraca liczbę zmienionych plików.
 */
export function applyLoudnessUpdates(updates: readonly LoudnessUpdate[]): number {
  if (!cache || updates.length === 0) return 0;
  const byPath = new Map(updates.map((u) => [u.path, u]));
  let changed = 0;
  for (const file of cache.files) {
    const update = byPath.get(file.path);
    if (!update) continue;
    if (!file.metadata) file.metadata = {};
    let touched = false;
    if (typeof update.trackGain === 'number' && file.metadata.replayGainTrackGain === undefined) {
      file.metadata.replayGainTrackGain = update.trackGain;
      touched = true;
    }
    if (typeof update.albumGain === 'number' && file.metadata.replayGainAlbumGain === undefined) {
      file.metadata.replayGainAlbumGain = update.albumGain;
      touched = true;
    }
    if (touched) {
      file.metadata.replayGainScanned = true;
      changed++;
    }
  }
  if (changed > 0) scheduleLibraryScannedSave();
  return changed;
}

function scheduleStatsSave(delay = 400): void {
  if (statsTimer) clearTimeout(statsTimer);
  statsTimer = setTimeout(() => {
    statsTimer = null;
    void flushStats();
  }, delay);
}

export function flushStats(): Promise<void> {
  if (statsTimer) {
    clearTimeout(statsTimer);
    statsTimer = null;
  }
  if (statsWriteInFlight) {
    statsDirty = true;
    // Zwracamy trwającą obietnicę: shutdown musi poczekać na zapis, a nie
    // tylko oznaczyć `dirty` i wyjść w połowie I/O.
    return statsWriteInFlight;
  }
  const run = (async () => {
    try {
      do {
        statsDirty = false;
        const target = statsPath();
        const tmp = `${target}.tmp`;
        await mkdir(dirname(target), { recursive: true });
        await writeFile(tmp, JSON.stringify(stats), 'utf-8');
        await replaceFileAtomic(tmp, target);
      } while (statsDirty);
    } catch (e) {
      logger.warn('library', 'failed to persist library-stats.json', e);
    } finally {
      statsWriteInFlight = null;
    }
  })();
  statsWriteInFlight = run;
  return run;
}

async function writeNow(): Promise<void> {
  const data = cache;
  if (!data) return;
  const fullSnapshot = snapshotDirty || !hasSnapshot;
  snapshotDirty = false;
  const patches = pendingPatches.splice(0, pendingPatches.length);
  if (fullSnapshot || journalEntries + patches.length >= MAX_JOURNAL_ENTRIES) {
    const target = filePath();
    const tmp = `${target}.tmp`;
    const nextSeq = snapshotSeq + 1;
    await mkdir(dirname(target), { recursive: true });
    await writeFile(tmp, JSON.stringify({ ...data, journalSeq: nextSeq }), 'utf-8');
    await replaceFileAtomic(tmp, target);
    snapshotSeq = nextSeq;
    hasSnapshot = true;
    try {
      await unlink(journalPath());
    } catch {
      // brak dziennika to normalny stan; stare wpisy mają niższą sekwencję
    }
    journalEntries = 0;
    return;
  }
  if (patches.length === 0) return;
  const payload =
    patches.map((patch) => JSON.stringify({ v: 1, seq: snapshotSeq, patch })).join('\n') + '\n';
  await appendFile(journalPath(), payload, 'utf-8');
  journalEntries += patches.length;
}

export function flushLibraryScanned(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (writeInFlight) {
    if (snapshotDirty || pendingPatches.length > 0) dirty = true;
    // Współdzielona obietnica, aby shutdown zaczekał na oba zapisy (bieżący
    // i dociągnięty w pętli `do ... while (dirty)`).
    return writeInFlight;
  }
  const run = (async () => {
    try {
      do {
        dirty = false;
        await writeNow();
      } while (dirty);
    } catch (e) {
      logger.warn('library', 'failed to persist library-scanned.json', e);
    } finally {
      writeInFlight = null;
    }
  })();
  writeInFlight = run;
  return run;
}
