import fs from 'fs';
import { normalize, isAbsolute, dirname, basename, join } from 'path';
import { logger } from '../../shared/logger';
import { isWithinRoot } from './media-server-guards';
import { isServableMediaPath } from './media-paths';
import { notifyMissingFile } from '../utils/missing-file-notifier';
import { isAllowedExternalMediaRoot, isProtectedLibraryRoot } from '../path-policy';

const libraryRoots: string[] = [];
const extraRoots: string[] = [];
let rootsChanged: (() => void) | null = null;
// Wersja zbioru korzeni — pozwala cache'ować decyzje o dostępie bez czekania
// na TTL po dodaniu/usunięciu korzenia.
let rootsVersion = 0;

export function getRootsVersion(): number {
  return rootsVersion;
}

async function resolveReal(root: string): Promise<string> {
  try {
    return await fs.promises.realpath(root);
  } catch {
    return normalize(root);
  }
}

async function resolveAll(roots: string[]): Promise<string[]> {
  const resolved: string[] = [];
  for (const r of roots) {
    if (typeof r === 'string' && r) {
      resolved.push(await resolveReal(r));
    }
  }
  return resolved;
}

// Hook wywoływany przy każdej zmianie zbioru dozwolonych korzeni, aby wywołujący
// mógł zapisać przyznane korzenie między restartami.
export function setRootsChangedHandler(cb: (() => void) | null): void {
  rootsChanged = cb;
}

// Przyznane (dodatkowe) korzenie — zapisywane przez aplikację, aby pobrania
// pozostały odtwarzalne po restarcie.
export function getExtraRoots(): string[] {
  return [...extraRoots];
}

export async function setAllowedRoots(roots: string[]): Promise<void> {
  libraryRoots.length = 0;
  libraryRoots.push(...(await resolveAll(roots)));
  rootsVersion += 1;
  clearPathResolveCache();
  rootsChanged?.();
}

/**
 * Sufit na korzenie ad-hoc, aby skompromitowany renderer nie mógł rosnąć listy
 * bez ograniczeń, wywołując `media:grantAccess` w pętli. Trafiają tu tylko ścieżki,
 * które aplikacja przyznaje sama — foldery biblioteki przez `setAllowedRoots`,
 * pobrania, bieżący plik odtwarzacza — więc legalna instalacja potrzebuje małego
 * ułamka tego.
 */
const MAX_EXTRA_ROOTS = 200;

export interface AddAllowedRootOptions {
  /**
   * Root pochodzi spoza biblioteki użytkownika (np. plik przekazany w argv).
   * Wtedy odrzucamy wrażliwe katalogi profilu; jawne biblioteki użytkownika
   * (dodane w Ustawieniach) nadal mogą leżeć w `.local`/`.config`.
   */
  external?: boolean;
}

/** False po osiągnięciu sufitu lub przy próbie dodania chronionej ścieżki. */
export async function addAllowedRoot(
  root: string,
  options: AddAllowedRootOptions = {}
): Promise<boolean> {
  if (typeof root !== 'string' || !root) return false;
  const real = await resolveReal(root);
  // Korzenie bibliotek i jawnie otwarte foldery mogą leżeć bezpośrednio na dysku
  // (`D:\Wideo`), więc używamy polityki bibliotecznej, a nie destrukcyjnej, która
  // blokuje wszystko w korzeniu wolumenu.
  if (isProtectedLibraryRoot(real)) {
    logger.warn('media', `refusing protected root: ${real}`);
    return false;
  }
  if (options.external && !isAllowedExternalMediaRoot(real)) {
    logger.warn('media', `refusing sensitive external root: ${real}`);
    return false;
  }
  if (extraRoots.includes(real)) return true;
  if (extraRoots.length >= MAX_EXTRA_ROOTS) {
    logger.warn('media', `refusing extra root ${real}: limit of ${MAX_EXTRA_ROOTS} reached`);
    return false;
  }
  extraRoots.push(real);
  rootsVersion += 1;
  clearPathResolveCache();
  rootsChanged?.();
  return true;
}

function isWithinAnyRoot(filePath: string): boolean {
  for (const root of [...libraryRoots, ...extraRoots]) {
    if (isWithinRoot(filePath, root)) return true;
  }
  return false;
}

/**
 * Strumieniuje zakres pliku (albo całość) do odpowiedzi przez `pipeline`.
 *
 * `pipeline()` niszczy strumień odczytu, gdy cel zostanie zamknięty — `<audio>`/`<video>`
 * zrywa połączenie przy KAŻDYM seeku i zmianie utworu. Wcześniejsze `stream.pipe(res)`
 * odpinało cel, ale zostawiało `fs.ReadStream` z otwartym deskryptorem do GC, co przy
 * intensywnym przewijaniu kumulowało setki uchwytów (blokowały też usunięcie pliku na Windows).
 * Przerwanie przez klienta (ERR_STREAM_PREMATURE_CLOSE) to norma — nie logujemy go jako błąd.
 */

export function isPathWithinAllowedRoots(realPath: string): boolean {
  return isWithinAnyRoot(realPath);
}

// Kanonizuje cel `?path=` i egzekwuje whitelistę dozwolonych korzeni.
// Współdzielone przez GET i HEAD, aby żadna metoda nie mogła odczytać (ani
// ujawnić metadanych o) plikach poza przyznanymi korzeniami.
type MediaPathResolution =
  { ok: true; path: string } | { ok: false; reason: 'invalid' | 'forbidden' };

// Rozstrzygnięcie ścieżki (realpath + test korzenia) jest cache'owane, bo seek w
// <video>/<audio> generuje wiele żądań Range, z których każde robiło `realpath`
// i liniowy skan korzeni. Krótki TTL ogranicza nieświeżość, a zmiana korzeni
// czyści cache natychmiast.
const PATH_RESOLVE_TTL_MS = 2000;
const MAX_PATH_RESOLVE_ENTRIES = 512;
const pathResolveCache = new Map<string, { at: number; resolution: MediaPathResolution }>();

// `stat` przy każdym żądaniu Range jest tanie, ale seek generuje ich dziesiątki.
// Krótki TTL (2 s) wystarcza, żeby nie czytać metadanych w kółko, a nadal
// zauważa podmianę pliku w rozsądnym czasie.
const STAT_TTL_MS = 2000;
const MAX_STAT_ENTRIES = 512;
const statCache = new Map<string, { size: number; at: number }>();

export async function statSize(filePath: string): Promise<number> {
  const cached = statCache.get(filePath);
  if (cached && Date.now() - cached.at < STAT_TTL_MS) return cached.size;
  try {
    const s = await fs.promises.stat(filePath);
    statCache.set(filePath, { size: s.size, at: Date.now() });
    if (statCache.size > MAX_STAT_ENTRIES) {
      statCache.delete(statCache.keys().next().value as string);
    }
    return s.size;
  } catch (e) {
    // Serwer mediów obsługuje też pliki spoza biblioteki; renderer zignoruje
    // ścieżkę, której nie ma na liście, więc powiadomienie jest bezpieczne.
    if ((e as NodeJS.ErrnoException | null)?.code === 'ENOENT') notifyMissingFile(filePath);
    throw e;
  }
}

function clearPathResolveCache(): void {
  pathResolveCache.clear();
  statCache.clear();
}

export async function resolveAllowedMediaPath(rawPath: string): Promise<MediaPathResolution> {
  const normalized = normalize(rawPath);
  if (!isAbsolute(normalized)) return { ok: false, reason: 'invalid' };
  const cached = pathResolveCache.get(normalized);
  if (cached && Date.now() - cached.at < PATH_RESOLVE_TTL_MS) return cached.resolution;
  const resolution = await computeAllowedMediaPath(normalized);
  pathResolveCache.set(normalized, { at: Date.now(), resolution });
  if (pathResolveCache.size > MAX_PATH_RESOLVE_ENTRIES) {
    pathResolveCache.delete(pathResolveCache.keys().next().value as string);
  }
  return resolution;
}

async function computeAllowedMediaPath(normalized: string): Promise<MediaPathResolution> {
  let realPath = normalized;
  try {
    realPath = await fs.promises.realpath(normalized);
  } catch {
    // realpath zawodzi dla brakującego (lub nieczytelnego) pliku. Zamiast tego
    // skanonizuj katalog nadrzędny i ponownie dołącz nazwę bazową, aby krótka nazwa
    // 8.3 (Windows CI: RUNNER~1) lub symlink /var -> /private/var rozwiązały się
    // wewnątrz zrealpathowanych dozwolonych korzeni. Poniższe sprawdzenie korzenia
    // nadal dotyczy odbudowanej ścieżki, więc ścieżki faktycznie poza każdym korzeniem
    // pozostają 403.
    try {
      realPath = join(await fs.promises.realpath(dirname(normalized)), basename(normalized));
    } catch {
      // przejdź do znormalizowanej ścieżki; poniższe sprawdzenie korzenia nadal obowiązuje
    }
  }

  // Tylko rozszerzenia mediów/obrazów. Nawet gdy przejęty renderer przyzna
  // korzeń zawierający klucze/konfiguracje, serwer nie odda tych plików —
  // domyka eksfiltrację niebędących mediami plików przez znany token.
  if (!isServableMediaPath(realPath)) return { ok: false, reason: 'forbidden' };

  return isWithinAnyRoot(realPath)
    ? { ok: true, path: realPath }
    : { ok: false, reason: 'forbidden' };
}

export function getRootsCount(): number {
  return libraryRoots.length + extraRoots.length;
}
