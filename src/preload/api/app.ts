import type { OndaAPI } from '../../shared/ipc/api';
import type {
  AppCacheClearResult,
  AppFactoryResetResult,
  AppInfo,
  IpcPerfSnapshot,
  UpdaterState
} from '../../shared/types/ipc';
import { tryInvoke } from '../ipc-transport';

export const appApi: Pick<
  OndaAPI,
  | 'getAppInfo'
  | 'getAutoLaunch'
  | 'setAutoLaunch'
  | 'cancelLibraryScan'
  | 'getLicenses'
  | 'readLogs'
  | 'clearLogs'
  | 'getRecentWarnings'
  | 'getPerfSnapshot'
  | 'downloadLog'
  | 'clearCache'
  | 'factoryReset'
  | 'getUpdaterState'
  | 'checkForUpdates'
  | 'downloadUpdate'
  | 'installUpdate'
> = {
  getAppInfo: (): Promise<AppInfo> => tryInvoke('app:getInfo'),
  getAutoLaunch: (): Promise<{ enabled: boolean; hidden: boolean }> =>
    tryInvoke('app:getAutoLaunch'),
  setAutoLaunch: (opts: { enabled: boolean; hidden?: boolean }): Promise<boolean> =>
    tryInvoke('app:setAutoLaunch', opts),
  cancelLibraryScan: (): Promise<boolean> => tryInvoke('library:scanCancel'),
  getLicenses: (): Promise<Array<{ name: string; version?: string; license?: string }>> =>
    tryInvoke('app:getLicenses'),
  readLogs: (lines?: number): Promise<string> => tryInvoke('diagnostics:readLogs', lines),
  clearLogs: (): Promise<boolean> => tryInvoke('diagnostics:clearLogs'),
  getRecentWarnings: () => tryInvoke('diagnostics:getWarnings'),
  getPerfSnapshot: (): Promise<IpcPerfSnapshot> => tryInvoke('diagnostics:getPerf'),
  downloadLog: (): Promise<{ success: boolean; canceled?: boolean; error?: string }> =>
    tryInvoke('diagnostics:downloadLog'),
  clearCache: (): Promise<AppCacheClearResult> => tryInvoke('cache:clear'),
  factoryReset: (): Promise<AppFactoryResetResult> => tryInvoke('app:factoryReset'),
  getUpdaterState: (): Promise<UpdaterState> => tryInvoke('updater:getState'),
  checkForUpdates: (): Promise<{ checking: boolean }> => tryInvoke('updater:check'),
  downloadUpdate: (): Promise<boolean> => tryInvoke('updater:download'),
  installUpdate: (): Promise<void> => tryInvoke('updater:install')
};
