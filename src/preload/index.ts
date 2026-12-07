import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  MusicbrainzRelease,
  AppInfo,
  UpdaterState,
  YoutubeAuthStatus,
  IpcSubscription,
  IpcSubscriptionPatch,
  IpcSubscriptionDownloadPrefs,
  IpcSubscriptionCheckResult,
  IpcStreamResult,
  IpcSavedData,
  IpcSavedStream,
  IpcSavedPlaylist,
  IpcRadioStation,
  PluginInfo,
  PluginExample,
  IpcPerfSnapshot,
  PluginFetchOptions,
  PluginFetchResult,
  IpcPluginGetResult,
  IpcPluginUninstallResult,
  IpcPluginInstallResult,
  AppCacheClearResult,
  AppFactoryResetResult
} from '../shared/types/ipc';
import type { IpcArgs, IpcChannel, IpcResult } from '../shared/ipc/contract';
import type { OndaAPI } from '../shared/ipc/api';
import type { PipSubtitleData } from '../shared/types/pip';
import type { LyricsResult } from '../shared/types/lyrics';
import type { SmartPlaylist } from '../shared/types/smart-playlist';
import type { DiscordCoverQuery, DiscordStatus, PresenceState } from '../shared/types/discord';
import type {
  BatchImageRequest,
  BatchImageResult,
  HistoryExportRequest,
  HistoryExportResult,
  ImageStudioEstimateRequest,
  ImageStudioEstimateResult,
  ImageStudioLoadResult,
  ImageStudioSaveRequest,
  ImageStudioSaveResult,
  MediaConvertRequest,
  MediaConvertResult,
  TagEditorFile,
  TagEditorWriteEntry,
  TagEditorWriteResult,
  VideoClipRequest,
  VideoClipThumbnailsRequest,
  VideoConcatRequest
} from '../shared/types/tools';
import type {
  OpenSubtitlesDownloadParams,
  OpenSubtitlesDownloadResult,
  OpenSubtitlesSearchParams,
  OpenSubtitlesSearchResult
} from '../shared/types/opensubtitles';
import type {
  NapiProjektCheckResult,
  NapiProjektDownloadParams,
  NapiProjektDownloadResult
} from '../shared/types/napiprojekt';
import type {
  AnimeSubDownloadParams,
  AnimeSubDownloadResult,
  AnimeSubSearchParams,
  AnimeSubSearchResult
} from '../shared/types/animesub';
import {
  ALLOWED_INVOKE_CHANNELS,
  ALLOWED_RECEIVE_CHANNELS,
  ALLOWED_SEND_CHANNELS
} from './generated';
import { logger } from '../shared/logger';

// Rola okna jest przekazywana przez `webPreferences.additionalArguments`.
// Okno Core jest ukrytym rendererem audio — nie potrzebuje żadnego invoke,
// a z `send`/`on` tylko kanałów Core. To ogranicza skutki przejęcia tego
// renderera bez zmiany allowlisty głównego okna.
const WINDOW_ROLE_PREFIX = '--onda-window-role=';
const WINDOW_ROLE =
  process.argv
    .find((arg) => arg.startsWith(WINDOW_ROLE_PREFIX))
    ?.slice(WINDOW_ROLE_PREFIX.length) ?? 'main';
const CORE_SEND_CHANNELS = new Set([
  'core:state',
  'core:tick',
  'core:viz',
  'core:error',
  'core:ready',
  'discord:update'
]);
const CORE_RECEIVE_CHANNELS = new Set(['core:command', 'core:viz', 'core:ready']);
// Core jest właścicielem audio: potrzebuje tylko ustawień, pozycji odtwarzania,
// serwera mediów, scrobblingu i Discorda. Żadnych fs/media mutacji.
const CORE_INVOKE_CHANNELS = new Set([
  'media:getServerUrl',
  'settings:get',
  'settings:set',
  'playback:setPosition',
  'playback:clearPosition',
  'scrobbling:nowPlaying',
  'scrobbling:scrobble',
  'discord:configure',
  'discord:getStatus',
  'discord:resolveCover',
  'discord:resolveLocalCover'
]);

// Kanały, które mogą być wywołane wyłącznie z głównego okna. Okna pomocnicze
// (compact, image-viewer, tool) nie mogą zamykać aplikacji, resetować danych,
// eksportować/importować ustawień (w tym sekretów) ani czytać schowka.
const MAIN_WINDOW_ONLY_CHANNELS = new Set([
  'app:quit',
  'app:factoryReset',
  'app:setAutoLaunch',
  'app:readClipboard',
  'settings:export',
  'settings:import'
]);

// Compact to shell audio/wizualizacji, biblioteki i ustawień — nie potrzebuje
// eksploratora, narzędzi, pobierania, pluginów ani mutacji fs/media.
const COMPACT_INVOKE_PREFIXES = [
  'app:',
  'library:',
  'playlist:',
  'settings:',
  'playback:',
  'core:',
  'window:',
  'audio-pip:'
];
const COMPACT_MEDIA_INVOKE_CHANNELS = new Set([
  'media:getServerUrl',
  'media:getCover',
  'media:getCoverStill',
  'media:getThumbnail',
  'media:batchThumbnails',
  'media:getDuration',
  'media:batchDurations',
  'media:getWaveform',
  'media:checkAudioCodec',
  'media:grantAccess'
]);
const COMPACT_SEND_CHANNELS = new Set(['core:command']);
const COMPACT_RECEIVE_CHANNELS = new Set([
  'core:state',
  'core:tick',
  'core:viz',
  'core:ready',
  'core:error',
  'compact:hidden',
  'compact:shown',
  'settings:appearance',
  'library:updated',
  'library:fileMissing',
  'library:scan:progress',
  'library:loudness:progress',
  'media:playPause',
  'media:next',
  'media:previous',
  'media:stop',
  'media:volumeUp',
  'media:volumeDown',
  'media:toggleMute',
  'open-files'
]);

const IMAGE_VIEWER_INVOKE_PREFIXES = ['app:', 'settings:', 'window:', 'imageViewer:'];
const IMAGE_VIEWER_MEDIA_INVOKE_CHANNELS = new Set([
  'media:getServerUrl',
  'media:getThumbnail',
  'media:batchThumbnails',
  'media:getCover',
  'media:getCoverStill',
  'media:grantAccess'
]);
const IMAGE_VIEWER_SEND_CHANNELS = new Set(['core:command']);
const IMAGE_VIEWER_RECEIVE_CHANNELS = new Set([
  'imageViewer:files',
  'window:fullscreenChanged',
  'settings:appearance',
  'tools:message'
]);

// Okno narzędzia: tylko tools/dialog/settings/app/window/media i pokazanie
// wyniku w folderze. Bez fs, biblioteki, online, pluginów.
const TOOL_INVOKE_PREFIXES = ['tools:', 'dialog:', 'settings:', 'app:', 'window:', 'media:'];
const TOOL_RECEIVE_CHANNELS = new Set([
  'tools:context',
  'tools:message',
  'tools:progress',
  'tools:batchImagesProgress',
  'window:fullscreenChanged',
  'settings:appearance'
]);

function compactInvokeAllowed(channel: string): boolean {
  if (MAIN_WINDOW_ONLY_CHANNELS.has(channel)) return false;
  if (channel.startsWith('media:')) return COMPACT_MEDIA_INVOKE_CHANNELS.has(channel);
  return COMPACT_INVOKE_PREFIXES.some((prefix) => channel.startsWith(prefix));
}

function imageViewerInvokeAllowed(channel: string): boolean {
  if (MAIN_WINDOW_ONLY_CHANNELS.has(channel)) return false;
  if (channel === 'tools:openWindow') return true;
  if (channel.startsWith('media:')) return IMAGE_VIEWER_MEDIA_INVOKE_CHANNELS.has(channel);
  return IMAGE_VIEWER_INVOKE_PREFIXES.some((prefix) => channel.startsWith(prefix));
}

function toolInvokeAllowed(channel: string): boolean {
  if (MAIN_WINDOW_ONLY_CHANNELS.has(channel)) return false;
  if (channel === 'shell:showItemInFolder') return true;
  return TOOL_INVOKE_PREFIXES.some((prefix) => channel.startsWith(prefix));
}

function canSend(channel: string): boolean {
  if (WINDOW_ROLE === 'core') return CORE_SEND_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'compact') return COMPACT_SEND_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'image-viewer') return IMAGE_VIEWER_SEND_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'tool') return false;
  return ALLOWED_SEND_CHANNELS.has(channel);
}

function canReceive(channel: string): boolean {
  if (WINDOW_ROLE === 'core') return CORE_RECEIVE_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'compact') return COMPACT_RECEIVE_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'image-viewer') return IMAGE_VIEWER_RECEIVE_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'tool') return TOOL_RECEIVE_CHANNELS.has(channel);
  return ALLOWED_RECEIVE_CHANNELS.has(channel);
}

function trySend(channel: string, ...args: unknown[]): void {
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

// Każdy invoke przechodzi przez ten guard — wygenerowana allowlista jest jedynym
// źródłem prawdy, więc typowane wrappery nie mogą jej po cichu ominąć.
//
// Błędy są propagowane do renderera zamiast być połykane jako `undefined`:
// nieudany handler (brak pliku, odmowa dostępu, błąd sieci) musi być
// przechwytywalny przez wywołującego, aby UI mogło pokazać informację zwrotną,
// a nie po cichu nic nie robić.
function tryInvoke<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcResult<C>>;
function tryInvoke(channel: string, ...args: unknown[]): Promise<unknown>;
function tryInvoke(channel: string, ...args: unknown[]): Promise<unknown> {
  if (WINDOW_ROLE === 'core' && !CORE_INVOKE_CHANNELS.has(channel)) {
    const message = `IPC invoke is blocked in the Core window: '${channel}'`;
    logger.warn('preload', message);
    return Promise.reject(new Error(message));
  }
  if (WINDOW_ROLE === 'compact' && !compactInvokeAllowed(channel)) {
    const message = `IPC invoke is blocked in the compact window: '${channel}'`;
    logger.warn('preload', message);
    return Promise.reject(new Error(message));
  }
  if (WINDOW_ROLE === 'image-viewer' && !imageViewerInvokeAllowed(channel)) {
    const message = `IPC invoke is blocked in the image viewer: '${channel}'`;
    logger.warn('preload', message);
    return Promise.reject(new Error(message));
  }
  if (WINDOW_ROLE === 'tool' && !toolInvokeAllowed(channel)) {
    const message = `IPC invoke is blocked in the tool window: '${channel}'`;
    logger.warn('preload', message);
    return Promise.reject(new Error(message));
  }
  if (!ALLOWED_INVOKE_CHANNELS.has(channel)) {
    const message = `IPC invoke on non-allowlisted channel '${channel}' blocked`;
    logger.warn('preload', message);
    return Promise.reject(new Error(message));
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

// Sprzątanie wtyczek przed zamknięciem aplikacji. Preload sam potwierdza
// `plugins:shutdown-done`; brak handlera = brak uruchomionych wtyczek.
const pluginShutdownHandlers = new Set<() => void | Promise<void>>();

const api: OndaAPI = {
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
  pipStart: async (
    videoSrc: string,
    settings?: {
      position?: string;
      width?: number;
      height?: number;
      startTime?: number;
      subtitle?: PipSubtitleData | null;
    }
  ): Promise<boolean> => {
    const r = await tryInvoke('pip:start', videoSrc, settings);
    return !!r;
  },
  pipStop: async (): Promise<boolean> => {
    const r = await tryInvoke('pip:stop');
    return !!r;
  },
  pipRestore: async (): Promise<boolean> => {
    const r = await tryInvoke('pip:restore');
    return !!r;
  },
  pipPreviewStart: async (opts: {
    position?: string;
    width?: number;
    height?: number;
  }): Promise<boolean> => {
    const r = await tryInvoke('pip:previewStart', opts);
    return !!r;
  },
  pipPreviewStop: async (): Promise<boolean> => {
    const r = await tryInvoke('pip:previewStop');
    return !!r;
  },
  pipPreviewUpdate: async (opts: {
    position?: string;
    width?: number;
    height?: number;
  }): Promise<boolean> => {
    const r = await tryInvoke('pip:previewUpdate', opts);
    return !!r;
  },
  pipPreload: async (videoSrc: string, subtitleData: PipSubtitleData | null): Promise<void> => {
    await tryInvoke('pip:preload', videoSrc, subtitleData);
  },
  pipLoadTrack: async (videoSrc: string, subtitleData: PipSubtitleData | null): Promise<void> => {
    await tryInvoke('pip:loadtrack', videoSrc, subtitleData);
  },
  checkFfmpeg: () => tryInvoke('dep:checkFfmpeg'),
  checkFfprobe: () => tryInvoke('dep:checkFfprobe'),
  checkYtdlp: () => tryInvoke('dep:checkYtdlp'),
  installFfmpeg: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:installFfmpeg'),
  installYtdlp: (): Promise<{ success: boolean; error?: string }> => tryInvoke('dep:installYtdlp'),
  checkMkvextract: () => tryInvoke('dep:checkMkvextract'),
  installMkvextract: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:installMkvextract'),
  getDependencyPaths: () => tryInvoke('dep:getPaths'),
  checkUpdateYtdlp: (): Promise<{
    updateAvailable: boolean;
    current: string | null;
    latest: string | null;
  }> => tryInvoke('dep:checkUpdateYtdlp'),
  updateYtdlp: (): Promise<{ success: boolean; error?: string; cancelled?: boolean }> =>
    tryInvoke('dep:updateYtdlp'),
  removeYtdlp: (): Promise<{ success: boolean; error?: string }> => tryInvoke('dep:removeYtdlp'),
  removeFfmpeg: (): Promise<{ success: boolean; error?: string }> => tryInvoke('dep:removeFfmpeg'),
  removeFfprobe: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:removeFfprobe'),
  removeMkvextract: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:removeMkvextract'),
  cancelDepInstall: (tool: string): Promise<boolean> => tryInvoke('dep:cancelInstall', tool),
  getCover: (
    filePath: string,
    size?: number
  ): Promise<{ type: 'video' | 'image' | null; data: string | null }> =>
    tryInvoke('media:getCover', filePath, size),
  getCoverStill: (
    filePath: string,
    size?: number
  ): Promise<{ type: 'image' | null; data: string | null }> =>
    tryInvoke('media:getCoverStill', filePath, size),
  getDuration: (filePath: string): Promise<number> => tryInvoke('media:getDuration', filePath),
  getVideoFps: (filePath: string): Promise<number> => tryInvoke('media:getVideoFps', filePath),
  saveScreenshot: (
    videoPath: string,
    data: number[],
    timeSec: number
  ): Promise<{ success: boolean; path?: string; error?: string }> =>
    tryInvoke('media:saveScreenshot', videoPath, data, timeSec),
  getDurations: (paths: string[]): Promise<Record<string, number>> =>
    tryInvoke('media:batchDurations', paths),
  writeTags: (
    filePath: string,
    tags: Record<string, string | undefined>
  ): Promise<{ success: boolean; error?: string }> => tryInvoke('media:writeTags', filePath, tags),
  renameFile: (
    oldPath: string,
    newName: string
  ): Promise<{ success: boolean; error?: string; newPath?: string }> =>
    tryInvoke('media:renameFile', oldPath, newName),
  writeCover: (
    filePath: string,
    imageSource: number[] | string
  ): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('media:writeCover', filePath, imageSource),
  readCover: (filePath: string): Promise<{ mime?: string; data?: number[] } | null> =>
    tryInvoke('media:readCover', filePath),
  openImageDialog: (): Promise<{ canceled: boolean; filePaths: string[] }> =>
    tryInvoke('dialog:openImage'),
  openSubtitleDialog: (): Promise<{ canceled: boolean; filePaths: string[] }> =>
    tryInvoke('dialog:openSubtitle'),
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
  getFilePath: (file: File): string => webUtils.getPathForFile(file),
  onPluginsShutdown: (callback: () => void | Promise<void>): (() => void) => {
    if (typeof callback !== 'function') return () => {};
    pluginShutdownHandlers.add(callback);
    return () => {
      pluginShutdownHandlers.delete(callback);
    };
  },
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
  convertMedia: (request: MediaConvertRequest): Promise<MediaConvertResult> =>
    tryInvoke('tools:convert', request),
  cancelMediaConvert: (jobId: string): Promise<boolean> => tryInvoke('tools:cancel', jobId),
  clipVideo: (request: VideoClipRequest): Promise<MediaConvertResult> =>
    tryInvoke('tools:clip', request),
  cancelVideoClip: (jobId: string): Promise<boolean> => tryInvoke('tools:clipCancel', jobId),
  concatVideos: (request: VideoConcatRequest): Promise<MediaConvertResult> =>
    tryInvoke('tools:concat', request),
  cancelVideoConcat: (jobId: string): Promise<boolean> => tryInvoke('tools:concatCancel', jobId),
  clipThumbnails: (request: VideoClipThumbnailsRequest) =>
    tryInvoke('tools:clipThumbnails', request),
  tagEditorRead: (paths: string[]): Promise<TagEditorFile[]> =>
    tryInvoke('tools:tagEditorRead', paths),
  tagEditorWrite: (entries: TagEditorWriteEntry[]): Promise<TagEditorWriteResult[]> =>
    tryInvoke('tools:tagEditorWrite', entries),
  imageRead: (path: string): Promise<ImageStudioLoadResult> => tryInvoke('tools:imageRead', path),
  imageSave: (request: ImageStudioSaveRequest): Promise<ImageStudioSaveResult> =>
    tryInvoke('tools:imageSave', request),
  imageEstimate: (request: ImageStudioEstimateRequest): Promise<ImageStudioEstimateResult> =>
    tryInvoke('tools:imageEstimate', request),
  batchConvertImages: (request: BatchImageRequest): Promise<BatchImageResult> =>
    tryInvoke('tools:batchImagesStart', request),
  cancelBatchImages: (jobId: string): Promise<boolean> =>
    tryInvoke('tools:batchImagesCancel', jobId),
  exportHistory: (request: HistoryExportRequest): Promise<HistoryExportResult> =>
    tryInvoke('tools:exportHistory', request),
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
    tryInvoke('playback:clearPosition', filePath),
  pipUpdateSubtitle: async (data: PipSubtitleData | null): Promise<void> => {
    await tryInvoke('pip:updateSubtitle', data);
  },
  checkAudioCodec: (filePath: string): Promise<{ codec: string; supported: boolean } | null> =>
    tryInvoke('media:checkAudioCodec', filePath),
  transcodeAudio: (filePath: string): Promise<string | null> =>
    tryInvoke('media:transcodeAudio', filePath),
  transcodeAudioChunk: (
    filePath: string,
    startTime: number,
    duration: number
  ): Promise<string | null> =>
    tryInvoke('media:transcodeAudioChunk', filePath, startTime, duration),
  transcodeVideo: (filePath: string): Promise<string | null> =>
    tryInvoke('media:transcodeVideo', filePath),
  audioPipShow: async (
    state: Record<string, unknown>,
    opts?: { dock?: string; cornerElements?: string[]; edgeElements?: string[]; autoHide?: boolean }
  ): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:show', state, opts);
    return !!r;
  },
  audioPipPrewarm: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:prewarm');
    return !!r;
  },
  audioPipHide: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:hide');
    return !!r;
  },
  audioPipRelease: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:release');
    return !!r;
  },
  audioPipAutoHide: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:autoHide');
    return !!r;
  },
  audioPipUpdate: async (
    state: Record<string, unknown>,
    opts?: { dock?: string; cornerElements?: string[]; edgeElements?: string[]; autoHide?: boolean }
  ): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:update', state, opts);
    return !!r;
  },
  audioPipPreviewStart: async (opts?: {
    dock?: string;
    cornerElements?: string[];
    edgeElements?: string[];
    autoHide?: boolean;
  }): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:previewStart', opts);
    return !!r;
  },
  audioPipPreviewStop: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:previewStop');
    return !!r;
  },
  audioPipPreviewUpdate: async (opts?: {
    dock?: string;
    cornerElements?: string[];
    edgeElements?: string[];
    autoHide?: boolean;
  }): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:previewUpdate', opts);
    return !!r;
  },
  getAppInfo: (): Promise<AppInfo> => tryInvoke('app:getInfo'),
  getAutoLaunch: (): Promise<{ enabled: boolean; hidden: boolean }> =>
    tryInvoke('app:getAutoLaunch'),
  setAutoLaunch: (opts: { enabled: boolean; hidden?: boolean }): Promise<boolean> =>
    tryInvoke('app:setAutoLaunch', opts),
  cancelLibraryScan: (): Promise<boolean> => tryInvoke('library:scanCancel'),
  grantMediaAccess: (filePath: string): Promise<boolean> =>
    tryInvoke('media:grantAccess', filePath),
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
  installUpdate: (): Promise<void> => tryInvoke('updater:install'),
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
    tryInvoke('yt:subs:checkNow'),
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

// Błąd konfiguracji musi być głośny. Wcześniejsza gałąź `else { Object.assign(window, { api }) }`
// była martwa przy `contextIsolation: true`, ale gdyby ktoś kiedyś wyłączył izolację,
// po cichu wystawiłaby cały mostek do niezaufanej strony.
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
