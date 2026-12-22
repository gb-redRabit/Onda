import type { OndaAPI } from '../../shared/ipc/api';
import type {
  IpcRadioStation,
  IpcSavedData,
  IpcSavedPlaylist,
  IpcSavedStream,
  IpcStreamResult,
  IpcSubscription,
  IpcSubscriptionCheckResult,
  IpcSubscriptionDownloadPrefs,
  IpcSubscriptionPatch,
  YoutubeAuthStatus
} from '../../shared/types/ipc';
import { tryInvoke } from '../ipc-transport';

export const onlineApi: Pick<
  OndaAPI,
  | 'youtubeAuthStatus'
  | 'getStreamUrl'
  | 'savedLoad'
  | 'savedSaveTrack'
  | 'savedRemoveTrack'
  | 'savedSavePlaylist'
  | 'savedRemovePlaylist'
  | 'radioLoad'
  | 'radioSave'
  | 'youtubeLogin'
  | 'youtubeLogout'
  | 'youtubeImportCookies'
  | 'youtubeExportCookies'
  | 'youtubeSubscriptions'
  | 'youtubeAddSubscription'
  | 'youtubeRemoveSubscription'
  | 'youtubeUpdateSubscription'
  | 'youtubeCheckSubscriptions'
> = {
  youtubeAuthStatus: (): Promise<YoutubeAuthStatus> => tryInvoke('yt:authStatus'),
  getStreamUrl: (url: string): Promise<IpcStreamResult> => tryInvoke('yt:stream:get', url),
  savedLoad: (): Promise<IpcSavedData> => tryInvoke('saved:load'),
  savedSaveTrack: (track: IpcSavedStream): Promise<boolean> => tryInvoke('saved:saveTrack', track),
  savedRemoveTrack: (id: string): Promise<boolean> => tryInvoke('saved:removeTrack', id),
  savedSavePlaylist: (playlist: IpcSavedPlaylist): Promise<boolean> =>
    tryInvoke('saved:savePlaylist', playlist),
  savedRemovePlaylist: (id: string): Promise<boolean> => tryInvoke('saved:removePlaylist', id),
  radioLoad: (): Promise<{ stations: IpcRadioStation[] }> => tryInvoke('radio:load'),
  radioSave: (stations: IpcRadioStation[]): Promise<boolean> => tryInvoke('radio:save', stations),
  youtubeLogin: (): Promise<{ success: boolean; canceled?: boolean; error?: string }> =>
    tryInvoke('yt:login'),
  youtubeLogout: (): Promise<{ success: boolean; error?: string }> => tryInvoke('yt:logout'),
  youtubeImportCookies: (): Promise<{ success: boolean; canceled?: boolean; error?: string }> =>
    tryInvoke('yt:importCookies'),
  youtubeExportCookies: (): Promise<{ success: boolean; canceled?: boolean; error?: string }> =>
    tryInvoke('yt:exportCookies'),
  youtubeSubscriptions: (): Promise<IpcSubscription[]> => tryInvoke('yt:subs:list'),
  youtubeAddSubscription: (input: {
    channelId: string;
    channelTitle: string;
    channelThumbnail: string;
    downloadPrefs?: IpcSubscriptionDownloadPrefs;
    seedBaseline?: boolean;
  }): Promise<IpcSubscription | null> => tryInvoke('yt:subs:add', input),
  youtubeRemoveSubscription: (channelId: string): Promise<boolean> =>
    tryInvoke('yt:subs:remove', channelId),
  youtubeUpdateSubscription: (
    channelId: string,
    patch: IpcSubscriptionPatch
  ): Promise<IpcSubscription | null> => tryInvoke('yt:subs:update', channelId, patch),
  youtubeCheckSubscriptions: (): Promise<IpcSubscriptionCheckResult> =>
    tryInvoke('yt:subs:checkNow')
};
