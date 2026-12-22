import {
  ALLOWED_INVOKE_CHANNELS,
  ALLOWED_RECEIVE_CHANNELS,
  ALLOWED_SEND_CHANNELS
} from './generated';

export const WINDOW_ROLE_PREFIX = '--onda-window-role=';
export const WINDOW_ROLE =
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

export function canSend(channel: string): boolean {
  if (WINDOW_ROLE === 'core') return CORE_SEND_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'compact') return COMPACT_SEND_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'image-viewer') return IMAGE_VIEWER_SEND_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'tool') return false;
  return ALLOWED_SEND_CHANNELS.has(channel);
}

export function canReceive(channel: string): boolean {
  if (WINDOW_ROLE === 'core') return CORE_RECEIVE_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'compact') return COMPACT_RECEIVE_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'image-viewer') return IMAGE_VIEWER_RECEIVE_CHANNELS.has(channel);
  if (WINDOW_ROLE === 'tool') return TOOL_RECEIVE_CHANNELS.has(channel);
  return ALLOWED_RECEIVE_CHANNELS.has(channel);
}

export function invokeBlockReason(channel: string): string | null {
  if (WINDOW_ROLE === 'core' && !CORE_INVOKE_CHANNELS.has(channel)) {
    return `IPC invoke is blocked in the Core window: '${channel}'`;
  }
  if (WINDOW_ROLE === 'compact' && !compactInvokeAllowed(channel)) {
    return `IPC invoke is blocked in the compact window: '${channel}'`;
  }
  if (WINDOW_ROLE === 'image-viewer' && !imageViewerInvokeAllowed(channel)) {
    return `IPC invoke is blocked in the image viewer: '${channel}'`;
  }
  if (WINDOW_ROLE === 'tool' && !toolInvokeAllowed(channel)) {
    return `IPC invoke is blocked in the tool window: '${channel}'`;
  }
  if (!ALLOWED_INVOKE_CHANNELS.has(channel)) {
    return `IPC invoke on non-allowlisted channel '${channel}' blocked`;
  }
  return null;
}
