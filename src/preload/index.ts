import { contextBridge, ipcRenderer } from 'electron';
import { logger } from '../shared/logger';
import { api, pluginShutdownHandlers } from './api';
import { WINDOW_ROLE } from './ipc-policy';
import { trySend } from './ipc-transport';

// Fail loudly when isolation is disabled: exposing the bridge to an untrusted page
// without contextIsolation would be unsafe.
if (!process.contextIsolated) {
  throw new Error('Onda preload requires contextIsolation to expose the API safely');
}
if (WINDOW_ROLE === 'main') {
  ipcRenderer.on('plugins:shutdown', (_event, requestId: unknown) => {
    const id = typeof requestId === 'number' ? requestId : null;
    void (async () => {
      const results = await Promise.allSettled([...pluginShutdownHandlers].map((fn) => fn()));
      for (const result of results) {
        if (result.status === 'rejected') {
          logger.warn('preload', 'plugin shutdown handler failed', result.reason);
        }
      }
      if (id !== null) trySend('plugins:shutdown-done', id);
    })();
  });
}

try {
  contextBridge.exposeInMainWorld('api', api);
} catch (error) {
  logger.error('preload', 'exposeInMainWorld failed', error);
}
