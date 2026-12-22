import type { OndaAPI } from '../../shared/ipc/api';
import type {
  IpcPluginGetResult,
  IpcPluginInstallResult,
  IpcPluginUninstallResult,
  PluginExample,
  PluginFetchOptions,
  PluginFetchResult,
  PluginInfo
} from '../../shared/types/ipc';
import { tryInvoke } from '../ipc-transport';

export const pluginsApi: Pick<
  OndaAPI,
  | 'pluginsList'
  | 'pluginsListExamples'
  | 'pluginsInstallExample'
  | 'pluginsGet'
  | 'pluginsToggle'
  | 'pluginsUninstall'
  | 'pluginsInstallFromFolder'
  | 'pluginsStorageKeys'
  | 'pluginsStorageGet'
  | 'pluginsStorageSet'
  | 'pluginsStorageRemove'
  | 'pluginsSettingsGet'
  | 'pluginsSettingsSet'
  | 'pluginsFetch'
> = {
  pluginsList: (): Promise<PluginInfo[]> => tryInvoke('plugins:list'),
  pluginsListExamples: (): Promise<PluginExample[]> => tryInvoke('plugins:listExamples'),
  pluginsInstallExample: (id: string): Promise<IpcPluginInstallResult> =>
    tryInvoke('plugins:installExample', id),
  pluginsGet: (id: string): Promise<IpcPluginGetResult> => tryInvoke('plugins:get', id),
  pluginsToggle: (id: string, enabled: boolean, approvedConsent?: string): Promise<boolean> =>
    tryInvoke('plugins:toggle', id, enabled, approvedConsent),
  pluginsUninstall: (id: string): Promise<IpcPluginUninstallResult> =>
    tryInvoke('plugins:uninstall', id),
  pluginsInstallFromFolder: (): Promise<IpcPluginInstallResult> =>
    tryInvoke('plugins:installFromFolder'),
  pluginsStorageKeys: (id: string): Promise<string[]> => tryInvoke('plugins:storage:keys', id),
  pluginsStorageGet: (id: string, key: string): Promise<unknown> =>
    tryInvoke('plugins:storage:get', id, key),
  pluginsStorageSet: (id: string, key: string, value: unknown): Promise<boolean> =>
    tryInvoke('plugins:storage:set', id, key, value),
  pluginsStorageRemove: (id: string, key: string): Promise<boolean> =>
    tryInvoke('plugins:storage:remove', id, key),
  pluginsSettingsGet: (id: string): Promise<Record<string, unknown>> =>
    tryInvoke('plugins:settings:get', id),
  pluginsSettingsSet: (id: string, key: string, value: unknown): Promise<boolean> =>
    tryInvoke('plugins:settings:set', id, key, value),
  pluginsFetch: (id: string, url: string, opts: PluginFetchOptions): Promise<PluginFetchResult> =>
    tryInvoke('plugins:fetch', id, url, opts)
};
