import { app } from 'electron';
import { handleIpc } from '../typed-handle';
import { readdir, stat, mkdir, lstat, unlink, rm, realpath } from 'fs/promises';
import { join } from 'path';
import { withTimeout } from '../../utils/with-timeout';
import { mapLimit } from '../../utils/map-limit';
import { mainMessages } from '../../i18n-main';
import { errMsg } from '../../../shared/helpers';
import { logger } from '../../../shared/logger';
import type { FileItem } from '../../../shared/types/explorer';
import { getDrives, getDriveUsage, getFileItem } from './fs-utils';
import { visibleEntries } from './fs-visible';
import { getFileProperties } from './fs-properties';
import { isSafeAbsolutePath } from '../../utils/validate';
import { isProtectedAppDataPath } from '../../utils/app-data';
import { readTextFileWithinBounds, TEXT_EXTS, TEXT_MAX_BYTES } from '../../utils/read-text-file';
import {
  isProtectedPath,
  isProtectedDestructivePath,
  isPersistencePath,
  isSensitivePath,
  isSystemTempPath,
  parentOf
} from '../../path-policy';
import { getStore } from '../cover/cover-cache';
import { findDuplicates, findSimilarDuplicates, moveItems, copyItems } from './fs-transfer';
import {
  showItemInFolder,
  openTerminal,
  openWithDefault,
  getFileIcon,
  copyPath,
  readClipboard,
  getAppPath
} from './shell-handlers';

// Rejestracja kanałów `fs:*`/`shell:*`. Logika operacji żyje w `fs-transfer.ts`
// (move/copy/duplikaty), `fs-properties.ts` i `shell-handlers.ts`; tutaj zostaje
// wyłącznie walidacja wejścia i podpięcie handlerów.

// Wywołania systemu plików (readdir/stat) na martwym udziale sieciowym lub wyłączonym dysku
// mogą wisieć w nieskończoność; timeout zamienia to w błąd, który UI może pokazać.
const FS_OP_TIMEOUT_MS = 15_000;

// Nieużywane ostrzeżenie, zachowane dla spójności komunikatów i18n w main.
void mainMessages;

/**
 * True, gdy dowolny już istniejący przodek `target` jest ścieżką chronioną.
 * Używane dla celów tworzenia/kopiowania, gdzie `recursive: true` utworzyłoby
 * katalogi pośrednie, których użytkownik nigdy nie wskazał.
 */
async function touchesProtectedAncestor(target: string): Promise<boolean> {
  let current = target;
  // Ograniczone przejście: ścieżka dłuższa niż limit segmentów nie może być legalna.
  for (let depth = 0; depth < 64; depth++) {
    if (isProtectedPath(current)) return true;
    try {
      const real = await realpath(current);
      // Symlink do katalogu systemowego: sprawdzamy cel, nie tylko nazwę linku.
      if (real !== current && isProtectedPath(real)) return true;
      return false; // istnieje i nie jest chroniona — nic powyżej nie ma znaczenia
    } catch {
      const parent = parentOf(current);
      if (!parent) return false;
      current = parent;
    }
  }
  return false;
}

/** Korzenie profilu, których nie wolno usunąć/przenieść w całości. */
function destructiveRoots(): string[] {
  try {
    return [app.getPath('home'), app.getPath('appData'), app.getPath('userData')];
  } catch {
    return [];
  }
}

/**
 * Sprawdza zarówno ścieżkę podaną przez renderer, jak i jej `realpath`.
 * Dzięki temu symlink do katalogu domowego nie omija polityki, a usunięcie
 * samego linku nadal jest bezpieczne (link rozwiązuje się do celu).
 */
async function isBlockedDestructivePath(filePath: string): Promise<boolean> {
  if (isProtectedAppDataPath(filePath)) return true;
  const roots = destructiveRoots();
  if (isProtectedDestructivePath(filePath, process.platform, roots)) return true;
  try {
    const real = await realpath(filePath);
    if (isProtectedAppDataPath(real)) return true;
    if (real !== filePath && isProtectedDestructivePath(real, process.platform, roots)) {
      return true;
    }
  } catch {
    // ścieżka nie istnieje / brak dostępu — sam handler zgłosi błąd operacji
  }
  return false;
}

/** True, gdy którykolwiek argument dotyka katalogu danych aplikacji. */
function touchesAppData(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((entry) => isProtectedAppDataPath(entry));
  return isProtectedAppDataPath(value);
}

// Metadane (stat/readdir) nie są tak groźne jak odczyt treści, ale nadal pozwalają
// sondować katalogi logowania, profile przeglądarek i katalogi danych aplikacji.
// Blokujemy te same wrażliwe segmenty co przy zapisie, z wyjątkiem systemowego tempu
// (pod nim mieszkają fixture'y testów i pliki tymczasowe narzędzi).
function isRestrictedMetadataPath(filePath: string): boolean {
  if (isProtectedAppDataPath(filePath)) return true;
  return isSensitivePath(filePath) && !isSystemTempPath(filePath);
}

/** Sprawdza też `realpath`, żeby symlink nie omijał filtra wrażliwych ścieżek. */
async function isRestrictedMetadataTarget(filePath: string): Promise<boolean> {
  if (isRestrictedMetadataPath(filePath)) return true;
  try {
    const real = await realpath(filePath);
    return real !== filePath && isRestrictedMetadataPath(real);
  } catch {
    return false;
  }
}

async function isRestrictedScanDirectory(directory: unknown): Promise<boolean> {
  if (!isSafeAbsolutePath(directory)) return true;
  return isRestrictedMetadataTarget(directory);
}

export function registerFsHandlers(): void {
  handleIpc('fs:getDrives', async (): Promise<FileItem[]> => {
    return getDrives();
  });

  handleIpc('fs:getDriveUsage', async () => {
    try {
      return await withTimeout(getDriveUsage(), FS_OP_TIMEOUT_MS);
    } catch (e) {
      logger.warn('fs', 'getDriveUsage failed', e);
      return [];
    }
  });

  handleIpc('fs:getProperties', async (_event, filePath: unknown) => {
    if (!isSafeAbsolutePath(filePath)) {
      logger.warn('fs', 'getProperties rejected invalid path');
      return null;
    }
    if (await isRestrictedMetadataTarget(filePath)) {
      logger.warn('fs', 'getProperties rejected restricted path');
      return null;
    }
    try {
      return await withTimeout(getFileProperties(filePath), FS_OP_TIMEOUT_MS);
    } catch (e) {
      logger.warn('fs', `getProperties failed for ${filePath}`, e);
      return null;
    }
  });

  handleIpc(
    'fs:readdir',
    async (event, dirPath: unknown, options?: { showHidden?: boolean }): Promise<void> => {
      // Brak ścieżki oznacza widok dysków, a nie nieprawidłową ścieżkę — panel nawigacji
      // explorera i breadcrumb wywołują navigateTo('') w znaczeniu "pokaż dyski". To
      // sprawdzenie musi być przed walidacją, inaczej widok dysków po cichu wraca
      // pusty zamiast je wylistować.
      if (
        dirPath === '' ||
        dirPath === undefined ||
        dirPath === null ||
        (process.platform === 'win32' && dirPath === '/')
      ) {
        if (event.sender.isDestroyed?.() !== true) {
          event.sender.send('fs:readdir:batch', { done: true, items: await getDrives() });
        }
        return;
      }
      if (!isSafeAbsolutePath(dirPath)) {
        logger.warn('fs', 'readdir rejected invalid path');
        if (event.sender.isDestroyed?.() !== true) {
          event.sender.send('fs:readdir:batch', { done: true, items: [] });
        }
        return;
      }
      if (/^[A-Z]:$/i.test(dirPath)) {
        if (event.sender.isDestroyed?.() !== true) {
          event.sender.send('fs:readdir:batch', { done: true, items: await getDrives() });
        }
        return;
      }
      if (await isRestrictedMetadataTarget(dirPath)) {
        logger.warn('fs', 'readdir rejected restricted path');
        if (event.sender.isDestroyed?.() !== true) {
          event.sender.send('fs:readdir:batch', { done: true, items: [] });
        }
        return;
      }
      const resolvedPath = dirPath;
      let entries;
      try {
        entries = await withTimeout(
          readdir(resolvedPath, { withFileTypes: true }),
          FS_OP_TIMEOUT_MS
        );
      } catch (err) {
        if (event.sender.isDestroyed?.() !== true) {
          event.sender.send('fs:readdir:batch', {
            done: true,
            items: [],
            error: errMsg(err)
          });
        }
        return;
      }
      const filtered = visibleEntries(entries, options?.showHidden === true);
      const BATCH = 200;
      for (let i = 0; i < filtered.length; i += BATCH) {
        const batch = filtered.slice(i, i + BATCH);
        const results = await Promise.allSettled(
          batch.map(async (entry) => {
            const fullPath = join(resolvedPath, entry.name);
            const stats = await withTimeout(stat(fullPath), FS_OP_TIMEOUT_MS);
            return getFileItem(fullPath, stats, entry.name);
          })
        );
        const items: FileItem[] = [];
        for (const r of results) {
          if (r.status === 'fulfilled') items.push(r.value);
        }
        if (event.sender.isDestroyed?.() !== true) {
          event.sender.send('fs:readdir:batch', { done: false, items });
        }
      }
      if (event.sender.isDestroyed?.() !== true) {
        event.sender.send('fs:readdir:batch', { done: true, items: [] });
      }
    }
  );

  handleIpc('fs:mkdir', async (_event, dirPath: unknown) => {
    if (!isSafeAbsolutePath(dirPath)) {
      logger.warn('fs', 'mkdir rejected invalid path');
      return false;
    }
    // `recursive: true` tworzy każdy brakujący segment, więc samo `/etc/x`
    // odtwarza ścieżkę systemową. Odrzucamy, gdy dowolny *istniejący* przodek jest
    // chroniony, nie tylko liść.
    if (
      isProtectedAppDataPath(dirPath) ||
      isPersistencePath(dirPath) ||
      (isSensitivePath(dirPath) && !isSystemTempPath(dirPath)) ||
      (await touchesProtectedAncestor(dirPath))
    ) {
      logger.warn('fs', `mkdir rejected under protected path: ${dirPath}`);
      return false;
    }
    try {
      await mkdir(dirPath, { recursive: true });
      return true;
    } catch (e) {
      logger.warn('fs', `mkdir failed for ${dirPath}`, e);
      return false;
    }
  });

  handleIpc('fs:delete', async (_event, filePath: unknown) => {
    if (!isSafeAbsolutePath(filePath)) {
      logger.warn('fs', 'delete rejected invalid path');
      return false;
    }
    if (await isBlockedDestructivePath(filePath)) {
      logger.warn('fs', `delete rejected protected path: ${filePath}`);
      return false;
    }
    try {
      const explorer = (await getStore()).get('explorer') as
        { permanentDelete?: boolean } | undefined;
      if (explorer?.permanentDelete) {
        // Jawna zgoda: nieodwracalne usunięcie.
        const s = await lstat(filePath);
        if (s.isSymbolicLink()) {
          await unlink(filePath);
        } else if (s.isDirectory()) {
          await rm(filePath, { recursive: true, force: true });
        } else {
          await unlink(filePath);
        }
      } else {
        // Bezpieczne domyślne: Kosz systemowy, więc pomyłka jest odwracalna.
        // Jeśli Kosz jest niedostępny, operacja kończy się niepowodzeniem, zamiast
        // spadać do nieodwracalnego usunięcia.
        const { shell } = await import('electron');
        await shell.trashItem(filePath);
      }
      return true;
    } catch (e) {
      logger.warn('fs', `delete failed for ${filePath}`, e);
      return false;
    }
  });

  handleIpc('fs:move', async (_event, paths: unknown, destination: unknown) => {
    if (touchesAppData(paths) || touchesAppData(destination)) {
      logger.warn('fs', 'move rejected app data target');
      return [];
    }
    return moveItems(paths, destination, destructiveRoots());
  });

  handleIpc('fs:copy', async (_event, paths: unknown, destination: unknown) => {
    if (touchesAppData(paths) || touchesAppData(destination)) {
      logger.warn('fs', 'copy rejected app data target');
      return [];
    }
    return copyItems(paths, destination, destructiveRoots());
  });

  handleIpc('fs:findDuplicates', async (_event, directory: unknown) => {
    if (await isRestrictedScanDirectory(directory)) return [];
    return findDuplicates(directory as string);
  });

  handleIpc('fs:findSimilarDuplicates', async (_event, directory: unknown) => {
    if (await isRestrictedScanDirectory(directory)) return [];
    return findSimilarDuplicates(directory as string);
  });

  handleIpc('shell:showItemInFolder', (_event, fullPath: unknown) => {
    void showItemInFolder(fullPath);
  });

  handleIpc('shell:openTerminal', async (_event, dirPath: unknown) => {
    await openTerminal(dirPath);
  });

  handleIpc('shell:openWithDefault', async (event, filePath: unknown) => {
    await openWithDefault(event, filePath);
  });

  handleIpc('shell:getFileIcon', async (_event, filePath: unknown) => {
    return getFileIcon(filePath);
  });

  handleIpc('fs:copyPath', (_event, filePath: unknown) => {
    copyPath(filePath);
  });

  handleIpc('app:readClipboard', (): Promise<string> => {
    return readClipboard();
  });

  handleIpc('app:getPath', (_event, name: string) => {
    return getAppPath(name);
  });

  // Czyta mały plik tekstowy (używane do wsadowego importu TXT/CSV). Ograniczenia
  // rozszerzeń i rozmiaru są w jednym miejscu współdzielonym z czytnikiem napisów, więc żaden
  // kanał nie może zostać rozszerzony w ogólną prymitywę odczytu plików.
  handleIpc('fs:readTextFile', async (_event, filePath: string): Promise<string | null> => {
    if (isProtectedAppDataPath(filePath)) return null;
    const result = await readTextFileWithinBounds(filePath, TEXT_EXTS, TEXT_MAX_BYTES, 'fs');
    return result.ok ? result.text : null;
  });

  // Zwraca tylko istniejące ścieżki (stat w main, bez wycieku błędów). Używane do
  // sprzątania sesji/kolejki po plikach usuniętych z dysku między uruchomieniami.
  handleIpc('fs:existing', async (_event, paths: unknown): Promise<string[]> => {
    if (!Array.isArray(paths)) return [];
    const list = paths
      .filter(
        (p): p is string =>
          typeof p === 'string' && isSafeAbsolutePath(p) && !isRestrictedMetadataPath(p)
      )
      .slice(0, 2000);
    const results = await mapLimit(list, 32, async (p) => {
      try {
        await withTimeout(stat(p), FS_OP_TIMEOUT_MS);
        return p;
      } catch {
        return null;
      }
    });
    return results.filter((p): p is string => !!p);
  });
}
