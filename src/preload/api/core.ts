import { ipcRenderer, webUtils } from 'electron';
import type { OndaAPI } from '../../shared/ipc/api';
import { logger } from '../../shared/logger';
import { canReceive } from '../ipc-policy';
import { tryInvoke, trySend } from '../ipc-transport';

export const pluginShutdownHandlers = new Set<() => void | Promise<void>>();

export const coreApi: Pick<
  OndaAPI,
  | 'getMediaServerUrl'
  | 'invoke'
  | 'getWindowId'
  | 'send'
  | 'on'
  | 'once'
  | 'getFilePath'
  | 'onPluginsShutdown'
> = {
  // URL serwera mediów (z tokenem) pobierany asynchronicznie — wcześniej `sendSync`
  // blokował renderer na starcie każdego okna. Token nadal nie trafia do argv.
  getMediaServerUrl: (): Promise<string> => tryInvoke('media:getServerUrl'),
  invoke: tryInvoke,
  getWindowId: (): Promise<number> => tryInvoke('window:id'),
  send: trySend,
  on: (channel: string, callback: (...args: unknown[]) => void): (() => void) => {
    if (!canReceive(channel)) {
      logger.warn('preload', `IPC on for non-allowlisted channel '${channel}' blocked`);
      return () => {};
    }
    const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]): void =>
      callback(...args);
    ipcRenderer.on(channel, handler);
    return () => {
      ipcRenderer.removeListener(channel, handler);
    };
  },
  once: (channel: string, callback: (...args: unknown[]) => void): void => {
    if (!canReceive(channel)) {
      logger.warn('preload', `IPC once for non-allowlisted channel '${channel}' blocked`);
      return;
    }
    ipcRenderer.once(channel, (_event, ...args) => callback(...args));
  },
  getFilePath: (file: File): string => webUtils.getPathForFile(file),
  onPluginsShutdown: (callback: () => void | Promise<void>): (() => void) => {
    if (typeof callback !== 'function') return () => {};
    pluginShutdownHandlers.add(callback);
    return () => {
      pluginShutdownHandlers.delete(callback);
    };
  }
};
