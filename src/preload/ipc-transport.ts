import { ipcRenderer } from 'electron';
import type { IpcArgs, IpcChannel, IpcResult } from '../shared/ipc/contract';
import { logger } from '../shared/logger';
import { canSend, invokeBlockReason } from './ipc-policy';

export function trySend(channel: string, ...args: unknown[]): void {
  if (!canSend(channel)) {
    logger.warn('preload', `IPC send on non-allowlisted channel '${channel}' blocked`);
    return;
  }
  try {
    ipcRenderer.send(channel, ...args);
  } catch (e) {
    logger.error('preload', `IPC send failed on '${channel}'`, e);
  }
}

// Every invoke goes through this guard; the generated allowlist is the single source
// of truth so typed wrappers cannot bypass it silently. Errors propagate to the renderer
// so callers can show feedback instead of receiving undefined.
export function tryInvoke<C extends IpcChannel>(
  channel: C,
  ...args: IpcArgs<C>
): Promise<IpcResult<C>>;
export function tryInvoke(channel: string, ...args: unknown[]): Promise<unknown>;
export function tryInvoke(channel: string, ...args: unknown[]): Promise<unknown> {
  const blocked = invokeBlockReason(channel);
  if (blocked) {
    logger.warn('preload', blocked);
    return Promise.reject(new Error(blocked));
  }
  try {
    return ipcRenderer.invoke(channel, ...args).catch((e) => {
      logger.error('preload', `IPC invoke rejected on '${channel}'`, e);
      throw e instanceof Error ? e : new Error(String(e));
    });
  } catch (e) {
    logger.error('preload', `IPC invoke failed on '${channel}'`, e);
    return Promise.reject(e instanceof Error ? e : new Error(String(e)));
  }
}
