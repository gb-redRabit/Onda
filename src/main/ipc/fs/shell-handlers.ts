import { shell, app, clipboard, dialog, BrowserWindow } from 'electron';
import { stat, realpath } from 'fs/promises';
import { extname } from 'path';
import { iconSourcePath } from '../../utils/file-icon';
import { spawn } from 'child_process';
import { terminalCandidates, spawnFirstAvailable } from '../../utils/terminal';
import { mainMessages } from '../../i18n-main';
import { logger } from '../../../shared/logger';
import { isSafeAbsolutePath } from '../../utils/validate';
import { AUDIO_EXTS, IMAGE_EXTS, VIDEO_EXTS } from '../../../shared/constants';

// Handlery powłoki systemowej (Schowek/Eksplorator/otwieranie plików), wyodrębnione
// z `fs-handlers.ts`. Wszystkie działają wyłącznie na bezpiecznych ścieżkach absolutnych.

const MAX_PATH_LENGTH = 4096;

/**
 * Typy, które można otworzyć bez pytania. Wszystko spoza listy (w tym `.chm`,
 * `.scf`, `.settingcontent-ms`, `.msix`, `.jnlp`) wymaga potwierdzenia — czarna
 * lista rozszerzeń zawsze pozostawiała lukę.
 */
const SAFE_OPEN_EXTS = new Set([
  ...AUDIO_EXTS,
  ...VIDEO_EXTS,
  ...IMAGE_EXTS,
  '.srt',
  '.ass',
  '.ssa',
  '.vtt',
  '.sub',
  '.sbv',
  '.ttml',
  '.txt',
  '.csv',
  '.tsv',
  '.json',
  '.xml',
  '.nfo',
  '.m3u',
  '.m3u8',
  '.pdf',
  '.epub',
  '.mobi',
  '.azw3',
  '.zip',
  '.7z',
  '.rar',
  '.tar',
  '.gz'
]);

const EXECUTABLE_EXTS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.ps1',
  '.msi',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.wsh',
  '.hta',
  '.jar',
  '.scr',
  '.pif',
  '.cpl',
  '.msc',
  '.reg',
  '.appref-ms',
  '.app',
  '.command',
  '.desktop',
  '.sh',
  '.appimage'
]);

/** Jeden odłączony shell naraz, aby kanału nie można było użyć jako pętli spawn. */
let openTerminalInFlight = false;

export async function showItemInFolder(fullPath: unknown): Promise<void> {
  if (!isSafeAbsolutePath(fullPath)) {
    logger.warn('fs', 'showItemInFolder rejected invalid path');
    return;
  }
  try {
    shell.showItemInFolder(fullPath);
  } catch (e) {
    logger.warn('fs', `showItemInFolder failed for ${fullPath}`, e);
  }
}

export async function openTerminal(dirPath: unknown): Promise<void> {
  if (!isSafeAbsolutePath(dirPath)) {
    logger.warn('fs', 'openTerminal rejected invalid path');
    return;
  }
  try {
    const info = await stat(dirPath);
    if (!info.isDirectory()) {
      logger.warn('fs', `openTerminal rejected (not a directory): ${dirPath}`);
      return;
    }
    const real = await realpath(dirPath);
    // Każde wywołanie uruchamia odłączony shell, więc nieograniczony handler to
    // bomba procesowa. Zatrzask jest zajmowany tylko na ścieżce spawn, więc odrzucone
    // wywołanie nigdy nie blokuje następnej próby.
    if (openTerminalInFlight) {
      logger.warn('fs', 'openTerminal rejected (one already opening)');
      return;
    }
    openTerminalInFlight = true;
    // Windows → cmd, macOS → Terminal, Linux → pierwszy dostępny emulator.
    const launched = await spawnFirstAvailable(
      terminalCandidates(process.platform, real),
      (cmd, args, opts) => spawn(cmd, args, opts)
    );
    if (!launched) {
      logger.warn('fs', `openTerminal: no terminal emulator available for ${real}`);
    }
  } catch (e) {
    logger.warn('fs', `openTerminal failed for ${dirPath}`, e);
  } finally {
    // Dziecko jest odłączone i unref'owane, więc nie ma na co czekać; zatrzask
    // musi pokryć tylko sam spawn.
    setTimeout(() => {
      openTerminalInFlight = false;
    }, 500);
  }
}

export async function openWithDefault(
  event: { sender: Electron.WebContents },
  filePath: unknown
): Promise<void> {
  if (!isSafeAbsolutePath(filePath)) {
    logger.warn('fs', 'openWithDefault rejected invalid path');
    return;
  }
  try {
    // Sprawdzamy rozszerzenie po rozwiązaniu symlinków: `utwor.mp3 -> calc.exe`
    // nie może ominąć okna potwierdzenia tylko dlatego, że link ma inne rozszerzenie.
    const real = await realpath(filePath);
    const rawExt = extname(filePath).toLowerCase();
    const realExt = extname(real).toLowerCase();
    if ([rawExt, realExt].some((ext) => ext === '.lnk' || ext === '.url')) {
      logger.warn('fs', `openWithDefault blocked (shortcut file): ${filePath}`);
      return;
    }
    const isExecutable = [rawExt, realExt].some((ext) => EXECUTABLE_EXTS.has(ext));
    // Allowlista zamiast blacklisty: nieznany typ (np. `.chm`, `.scf`,
    // `.settingcontent-ms`) też wymaga jawnego potwierdzenia.
    const isSafe = SAFE_OPEN_EXTS.has(realExt) && rawExt === realExt;
    if (isExecutable || !isSafe) {
      const win = BrowserWindow.fromWebContents(event.sender);
      const m = mainMessages();
      const options: Electron.MessageBoxOptions = isExecutable
        ? {
            type: 'warning',
            buttons: [m.openExecCancel, m.openExecOpen],
            defaultId: 0,
            cancelId: 0,
            title: m.openExecTitle,
            message: m.openExecMessage(real),
            detail: m.openExecDetail
          }
        : {
            type: 'question',
            buttons: [m.openExecCancel, m.openExecOpen],
            defaultId: 0,
            cancelId: 0,
            title: m.openFileTitle,
            message: m.openFileMessage(real),
            detail: m.openFileDetail
          };
      const { response } = win
        ? await dialog.showMessageBox(win, options)
        : await dialog.showMessageBox(options);
      if (response !== 1) return;
    }
    await shell.openPath(real);
  } catch (e) {
    logger.warn('fs', `openWithDefault failed for ${filePath}`, e);
  }
}

export async function getFileIcon(filePath: unknown): Promise<string | null> {
  // Bez sprawdzenia kształtu to wyrocznia istnienia plus pompa base64 dla
  // dowolnej ścieżki podanej przez renderer. Celowo nie ma limitu współbieżności:
  // listing folderu prosi o setki ikon naraz, a ich odrzucanie
  // byłoby widoczną regresją.
  if (!isSafeAbsolutePath(filePath)) {
    logger.warn('fs', 'getFileIcon rejected invalid path');
    return null;
  }
  try {
    const icon = await app.getFileIcon(iconSourcePath(filePath), { size: 'large' });
    if (icon.isEmpty()) return null;
    return icon.toDataURL();
  } catch (e) {
    logger.warn('fs', `getFileIcon failed for ${filePath}`, e);
    return null;
  }
}

export function copyPath(filePath: unknown): void {
  if (typeof filePath !== 'string' || filePath.length > MAX_PATH_LENGTH) return;
  // Electron 44: writeText zwraca Promise (model W3C). Kopiowanie jest best-effort —
  // błąd zapisu nie może wywrócić handlera IPC. `Promise.resolve` toleruje też
  // synchroniczne mocki w testach.
  void Promise.resolve(clipboard.writeText(filePath)).catch((e) =>
    logger.warn('fs', 'clipboard.writeText failed', e)
  );
}

export async function readClipboard(): Promise<string> {
  try {
    return await clipboard.readText();
  } catch {
    return '';
  }
}

export function getAppPath(name: string): string {
  // Udostępniamy tylko konkretne ścieżki systemowe, których renderer naprawdę potrzebuje —
  // nigdy całej powierzchni app.getPath() (userData, temp, crashDumps, ...).
  const validPaths = ['desktop', 'downloads'] as const;
  const match = validPaths.find((validPath) => validPath === name);
  return match ? app.getPath(match) : '';
}
