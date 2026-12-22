import type { OndaAPI } from '../../shared/ipc/api';
import { appApi } from './app';
import { coreApi, pluginShutdownHandlers } from './core';
import { dependenciesApi } from './dependencies';
import { mediaApi } from './media';
import { metadataApi } from './metadata';
import { onlineApi } from './online';
import { pipApi } from './pip';
import { pluginsApi } from './plugins';
import { toolsApi } from './tools';

export { pluginShutdownHandlers };

// Obiekt API jest składany z modułów domenowych; typ `OndaAPI` pilnuje,
// czy żaden wrapper nie zginął przy podziale pliku.
export const api: OndaAPI = {
  ...coreApi,
  ...appApi,
  ...dependenciesApi,
  ...pipApi,
  ...mediaApi,
  ...metadataApi,
  ...onlineApi,
  ...pluginsApi,
  ...toolsApi
};
