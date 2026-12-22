import type { OndaAPI } from '../../shared/ipc/api';
import type { DiscordCoverQuery, DiscordStatus, PresenceState } from '../../shared/types/discord';
import type { LyricsResult } from '../../shared/types/lyrics';
import type { MusicbrainzRelease } from '../../shared/types/ipc';
import type {
  AnimeSubDownloadParams,
  AnimeSubDownloadResult,
  AnimeSubSearchParams,
  AnimeSubSearchResult
} from '../../shared/types/animesub';
import type {
  NapiProjektCheckResult,
  NapiProjektDownloadParams,
  NapiProjektDownloadResult
} from '../../shared/types/napiprojekt';
import type {
  OpenSubtitlesDownloadParams,
  OpenSubtitlesDownloadResult,
  OpenSubtitlesSearchParams,
  OpenSubtitlesSearchResult
} from '../../shared/types/opensubtitles';
import type { SmartPlaylist } from '../../shared/types/smart-playlist';
import { tryInvoke, trySend } from '../ipc-transport';

export const metadataApi: Pick<
  OndaAPI,
  | 'musicbrainzSearchRelease'
  | 'musicbrainzLookupRelease'
  | 'musicbrainzGetCoverData'
  | 'musicbrainzAutodetect'
  | 'listEmbeddedSubtitles'
  | 'extractEmbeddedSubtitle'
  | 'findExternalSubtitles'
  | 'readSubtitleFile'
  | 'extractSubtitleFonts'
  | 'getFontCacheStats'
  | 'clearFontCache'
  | 'getLyrics'
  | 'loadSmartPlaylists'
  | 'saveSmartPlaylists'
  | 'configureDiscord'
  | 'getDiscordStatus'
  | 'resolveDiscordCover'
  | 'resolveLocalDiscordCover'
  | 'updateDiscordPresence'
  | 'openSubtitlesSearch'
  | 'openSubtitlesDownload'
  | 'napiProjektCheck'
  | 'napiProjektDownload'
  | 'animeSubSearch'
  | 'animeSubDownload'
  | 'getPlaybackPosition'
  | 'setPlaybackPosition'
  | 'clearPlaybackPosition'
> = {
  musicbrainzSearchRelease: (
    query: string
  ): Promise<{ success: boolean; releases: MusicbrainzRelease[]; error?: string }> =>
    tryInvoke('musicbrainz:searchRelease', query),
  musicbrainzLookupRelease: (
    releaseId: string
  ): Promise<{ success: boolean; release?: MusicbrainzRelease; error?: string }> =>
    tryInvoke('musicbrainz:lookupRelease', releaseId),
  musicbrainzGetCoverData: (
    releaseId: string
  ): Promise<{
    success: boolean;
    data?: number[];
    mime?: string;
    error?: string;
    rateLimited?: boolean;
  }> => tryInvoke('musicbrainz:getCoverData', releaseId),
  musicbrainzAutodetect: (
    query: string
  ): Promise<{
    success: boolean;
    match: 'certain' | 'ambiguous' | 'none';
    releases: MusicbrainzRelease[];
    error?: string;
  }> => tryInvoke('musicbrainz:autodetect', query),
  listEmbeddedSubtitles: (
    filePath: string
  ): Promise<Array<{ index: number; language: string; title: string; codec: string }>> =>
    tryInvoke('subtitles:listEmbedded', filePath),
  extractEmbeddedSubtitle: (
    filePath: string,
    streamIndex: number
  ): Promise<{ content: string; format: string } | null> =>
    tryInvoke('subtitles:extractEmbedded', filePath, streamIndex),
  findExternalSubtitles: (
    videoPath: string
  ): Promise<Array<{ name: string; path: string; format: string }>> =>
    tryInvoke('subtitles:findExternal', videoPath),
  readSubtitleFile: (filePath: string): Promise<string | null> =>
    tryInvoke('subtitles:readFile', filePath),
  extractSubtitleFonts: (
    filePath: string
  ): Promise<Array<{ name: string; ext: string; data: number[] }>> =>
    tryInvoke('subtitles:extractAttachments', filePath),
  getFontCacheStats: (): Promise<{ files: number; bytes: number; videos: number }> =>
    tryInvoke('subtitles:fontCacheStats'),
  clearFontCache: (): Promise<{ removed: number; bytesFreed: number }> =>
    tryInvoke('subtitles:fontCacheClear'),
  getLyrics: (filePath: string): Promise<LyricsResult> => tryInvoke('lyrics:get', filePath),
  loadSmartPlaylists: (): Promise<SmartPlaylist[]> => tryInvoke('smartPlaylists:loadAll'),
  saveSmartPlaylists: (playlists: SmartPlaylist[]): Promise<void> =>
    tryInvoke('smartPlaylists:saveAll', playlists),
  configureDiscord: (options: { enabled: boolean; clientId: string }): Promise<void> =>
    tryInvoke('discord:configure', options),
  getDiscordStatus: (): Promise<DiscordStatus> => tryInvoke('discord:getStatus'),
  resolveDiscordCover: (query: DiscordCoverQuery): Promise<string | null> =>
    tryInvoke('discord:resolveCover', query),
  resolveLocalDiscordCover: (filePath: string): Promise<string | null> =>
    tryInvoke('discord:resolveLocalCover', filePath),
  updateDiscordPresence: (state: PresenceState | null): void => trySend('discord:update', state),
  openSubtitlesSearch: (params: OpenSubtitlesSearchParams): Promise<OpenSubtitlesSearchResult> =>
    tryInvoke('opensubtitles:search', params),
  openSubtitlesDownload: (
    params: OpenSubtitlesDownloadParams
  ): Promise<OpenSubtitlesDownloadResult> => tryInvoke('opensubtitles:download', params),
  napiProjektCheck: (params: NapiProjektDownloadParams): Promise<NapiProjektCheckResult> =>
    tryInvoke('napiprojekt:check', params),
  napiProjektDownload: (params: NapiProjektDownloadParams): Promise<NapiProjektDownloadResult> =>
    tryInvoke('napiprojekt:download', params),
  animeSubSearch: (params: AnimeSubSearchParams): Promise<AnimeSubSearchResult> =>
    tryInvoke('animesub:search', params),
  animeSubDownload: (params: AnimeSubDownloadParams): Promise<AnimeSubDownloadResult> =>
    tryInvoke('animesub:download', params),
  getPlaybackPosition: (filePath: string): Promise<number> =>
    tryInvoke('playback:getPosition', filePath),
  setPlaybackPosition: (filePath: string, position: number): Promise<void> =>
    tryInvoke('playback:setPosition', filePath, position),
  clearPlaybackPosition: (filePath: string): Promise<void> =>
    tryInvoke('playback:clearPosition', filePath)
};
