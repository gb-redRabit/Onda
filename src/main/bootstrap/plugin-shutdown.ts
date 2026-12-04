import { ipcMain } from 'electron';
import { logger } from '../../shared/logger';
import { shell } from '../windows/shell-state';

// Sprzątanie wtyczek przy zamykaniu aplikacji: main prosi renderer o `app:stop`
// dla wszystkich workerów i czeka na `plugins:shutdown-done`. Renderer ma
// własny timeout per plugin (2 s), a ten limit chroni przed zawieszonym UI.
export const PLUGIN_SHUTDOWN_TIMEOUT_MS = 3000;

interface PendingShutdown {
  resolve: () => void;
  timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, PendingShutdown>();
let nextRequestId = 1;
let listenerInstalled = false;

function requestKey(senderId: number, requestId: number): string {
  return `${senderId}:${requestId}`;
}

function installDoneListener(): void {
  if (listenerInstalled) return;
  listenerInstalled = true;
  ipcMain.on('plugins:shutdown-done', (event, requestId: unknown) => {
    if (typeof requestId !== 'number') return;
    const key = requestKey(event.sender.id, requestId);
    const pendingRequest = pending.get(key);
    if (!pendingRequest) return;
    pending.delete(key);
    clearTimeout(pendingRequest.timer);
    pendingRequest.resolve();
  });
}

export async function requestPluginShutdown(timeoutMs = PLUGIN_SHUTDOWN_TIMEOUT_MS): Promise<void> {
  installDoneListener();
  const win = shell.mainWindow;
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return;
  // Trwający reload oznacza, że stare workery już zniknęły, a nowe jeszcze
  // nie wystartowały — nie ma na czym czekać.
  if (win.webContents.isLoadingMainFrame()) return;

  const requestId = nextRequestId++;
  const key = requestKey(win.webContents.id, requestId);
  const done = new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(key);
      logger.warn('plugins', `shutdown request timed out after ${timeoutMs}ms`);
      resolve();
    }, timeoutMs);
    pending.set(key, { resolve, timer });
  });

  try {
    win.webContents.send('plugins:shutdown', requestId);
  } catch (e) {
    const pendingRequest = pending.get(key);
    if (pendingRequest) {
      clearTimeout(pendingRequest.timer);
      pending.delete(key);
      pendingRequest.resolve();
    }
    logger.warn('plugins', 'failed to request plugin shutdown', e);
    return;
  }
  return done;
}
