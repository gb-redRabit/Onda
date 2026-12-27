import { ipcMain, type BrowserWindow } from 'electron';

/**
 * Asks the active shell to synchronously persist its session before a mode restart.
 * The renderer answers `app:session-handoff-ready`; the timeout protects against a hung
 * or unsupported window.
 */
export function prepareSessionHandoff(target: BrowserWindow | null): Promise<void> {
  if (!target || target.isDestroyed()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ipcMain.removeListener('app:session-handoff-ready', done);
      resolve();
    };
    const timer = setTimeout(done, 400);
    ipcMain.once('app:session-handoff-ready', done);
    target.webContents.send('app:prepare-session-handoff');
  });
}
