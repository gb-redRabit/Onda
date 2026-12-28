import {
  isPlainObject,
  str,
  num,
  bool,
  numClamped,
  enumOf,
  nullable,
  obj,
  stringRecord,
  primitiveRecord,
  recordOf,
  arrayOf,
  stringArray,
  viewModes,
  type Sanitizer
} from './settings-sanitizers';
import { migrateAppearance } from './settings-migrations';
import { APPEARANCE_FIELDS, VISUALIZATION_FIELDS } from './settings-schema-fields-appearance';
import { sanitizeEqBands } from '../../../shared/eqSanitize';

// Deklaratywna whitelistka i sanitizery p?l ustawie? (wyodr?bnione z settings-schema.ts).
// Eksport TOP_LEVEL jest wykorzystywany przez settings-schema.ts.

// Zestaw pasm korektora: wspólny sanitizer (`shared/eqSanitize`) — te same granice
// obowiązują import z schowka w rendererze, więc żywa sesja też jest chroniona.
const eqBands: Sanitizer = (v) => sanitizeEqBands(v);

const PLAYBACK_FIELDS: Record<string, Sanitizer> = {
  normalization: bool,
  replayGain: bool,
  replayGainMode: enumOf(['off', 'track', 'album']),
  gaplessPlayback: bool,
  autoPauseOnFocusLoss: bool,
  defaultVolume: numClamped(0, 1),
  rememberPosition: bool,
  pipPosition: enumOf(['bottom-right', 'bottom-left', 'top-right', 'top-left']),
  pipWidth: numClamped(200, 3840),
  pipHeight: numClamped(150, 2160),
  pipPreBuffer: bool,
  cursorHide: bool,
  // cursorTimeout jest w SEKUNDACH (renderer użływa czas * 1000; slider 1—10 s)
  cursorTimeout: numClamped(1, 30),
  resumePromptTimeout: numClamped(1, 60),
  playbackSpeed: numClamped(0.2, 3),
  videoFilter: str,
  visualization: obj(VISUALIZATION_FIELDS),
  equalizerBands: eqBands,
  equalizerEnabled: bool,
  nightMode: bool,
  audioDelayMs: numClamped(0, 500),
  subtitleDelayMs: numClamped(-60000, 60000),
  equalizerPreamp: numClamped(-12, 12),
  equalizerUserPresets: recordOf(eqBands),
  equalizerMulticolor: bool,
  equalizerSnap: bool
};

const EXPLORER_FIELDS: Record<string, Sanitizer> = {
  viewMode: enumOf(['extraSmall', 'small', 'medium', 'large', 'extraLarge', 'details']),
  sortBy: enumOf(['name', 'size', 'type', 'modified']),
  sortOrder: enumOf(['asc', 'desc']),
  confirmBeforeMove: bool,
  showHidden: bool,
  permanentDelete: bool
};

const LIBRARY_FIELDS: Record<string, Sanitizer> = {
  viewModes,
  coverCacheMaxEntries: numClamped(500, 10000),
  fastScan: bool
};

const DOWNLOAD_FIELDS: Record<string, Sanitizer> = {
  defaultPath: str,
  sourcesDir: str,
  sourcesFolder: bool,
  defaultKind: enumOf(['audio', 'video']),
  defaultAudioFormat: enumOf(['best', 'mp3', 'flac', 'ogg', 'aac', 'opus', 'm4a', 'wav']),
  defaultAudioQuality: enumOf(['best', 'high', 'medium', 'low']),
  defaultVideoQuality: enumOf(['best', '2160p', '1440p', '1080p', '720p', '480p']),
  defaultVideoContainer: enumOf(['mp4', 'mkv', 'webm']),
  defaultCover: enumOf(['thumbnail', 'none', 'frame', 'clip']),
  defaultCoverFrameTime: numClamped(0, 3600),
  defaultCoverClipStart: numClamped(0, 3600),
  defaultCoverClipEnd: numClamped(0, 3600),
  defaultCoverClipFormat: enumOf(['webm', 'mp4']),
  filenameTemplate: str,
  maxConcurrent: numClamped(1, 8),
  retryAttempts: numClamped(0, 5),
  retryBaseMs: numClamped(500, 10000),
  tempDir: str,
  autoDownloadSubscriptions: bool,
  autoCheckLinkSubscriptions: bool,
  hashFiles: bool,
  smartMode: bool,
  defaultSubs: bool,
  defaultSubsLangs: str,
  nightScheduleEnabled: bool,
  nightScheduleStart: numClamped(0, 23),
  nightScheduleEnd: numClamped(0, 23),
  autoAddDownloadFolder: bool
};

const PROXY_FIELDS: Record<string, Sanitizer> = {
  enabled: bool,
  type: enumOf(['http', 'https', 'socks5']),
  host: str,
  port: numClamped(1, 65535),
  username: str,
  password: str
};

const NETWORK_FIELDS: Record<string, Sanitizer> = {
  proxy: obj(PROXY_FIELDS),
  proxyPerPlatform: bool,
  proxyYoutube: obj(PROXY_FIELDS),
  proxySoundcloud: obj(PROXY_FIELDS),
  defaultQualityPerPlatform: bool,
  youtubeQuality: str,
  soundcloudQuality: str,
  downloadSpeedLimit: numClamped(0, 1000000),
  userAgent: str
};

const GENERAL_FIELDS: Record<string, Sanitizer> = {
  autoLaunch: bool,
  startMinimized: bool,
  closeToTray: bool,
  restoreSession: bool,
  firstRunDone: bool,
  logLevel: enumOf(['debug', 'info', 'warn', 'error']),
  logMaxSizeMB: numClamped(1, 100),
  quarantineRetentionDays: numClamped(1, 365),
  discordRichPresence: bool,
  discordClientId: str,
  discordOnlineCovers: bool,
  discordUploadLocalCovers: bool
};

function apiKeyEntry(v: unknown): unknown | undefined {
  if (!isPlainObject(v)) return undefined;
  if (typeof v.key !== 'string') return undefined;
  const out: Record<string, unknown> = {};
  if (typeof v.id === 'string') out.id = v.id;
  if (typeof v.name === 'string') out.name = v.name;
  if (typeof v.service === 'string') out.service = v.service;
  out.key = v.key;
  const cleanedValues = v.values !== undefined ? primitiveRecord(v.values) : undefined;
  if (cleanedValues !== undefined) out.values = cleanedValues;
  if (typeof v.isActive === 'boolean') out.isActive = v.isActive;
  return out;
}

const API_KEYS_FIELDS: Record<string, Sanitizer> = {
  keys: arrayOf(apiKeyEntry)
};

const YOUTUBE_FIELDS: Record<string, Sanitizer> = {
  method: enumOf(['none', 'electron', 'browser', 'manual']),
  cookiesPath: str,
  cookiesBrowser: str,
  lastLogin: nullable(num)
};

const UPDATES_FIELDS: Record<string, Sanitizer> = {
  autoCheck: bool,
  checkInterval: enumOf(['startup', 'hourly', 'daily', 'weekly'])
};

const TOAST_FIELDS: Record<string, Sanitizer> = {
  position: enumOf(['bottom-right', 'bottom-left', 'top-right', 'top-left']),
  showInfo: bool,
  showSuccess: bool,
  showWarning: bool,
  showNative: bool
};

const DEPENDENCY_FIELDS: Record<string, Sanitizer> = {
  name: str,
  installed: bool,
  version: nullable(str),
  checkedAt: nullable(num),
  path: nullable(str),
  managed: bool,
  latestVersion: nullable(str),
  updateAvailable: bool
};

const STATUS_BAR_SECTIONS = [
  'playing',
  'separator',
  'viewCounts',
  'context',
  'downloads',
  'youtube',
  'dependencies',
  'version',
  'clock'
] as const;

const STATUS_BAR_FIELDS: Record<string, Sanitizer> = {
  visible: bool,
  sections: arrayOf(enumOf(STATUS_BAR_SECTIONS))
};

const HOME_SECTIONS = [
  'continue',
  'recent',
  'mostPlayed',
  'favorites',
  'playlists',
  'albums',
  'artists'
] as const;

const HOME_FIELDS: Record<string, Sanitizer> = {
  sections: arrayOf(enumOf(HOME_SECTIONS))
};

export const TOP_LEVEL: Record<string, Sanitizer> = {
  version: num,
  general: obj(GENERAL_FIELDS),
  appearance: (v) => obj(APPEARANCE_FIELDS)(migrateAppearance(v)),
  playback: obj(PLAYBACK_FIELDS),
  explorer: obj(EXPLORER_FIELDS),
  library: obj(LIBRARY_FIELDS),
  download: obj(DOWNLOAD_FIELDS),
  shortcuts: stringRecord,
  network: obj(NETWORK_FIELDS),
  apiKeys: obj(API_KEYS_FIELDS),
  youtube: obj(YOUTUBE_FIELDS),
  updates: obj(UPDATES_FIELDS),
  toast: obj(TOAST_FIELDS),
  dependencies: recordOf(obj(DEPENDENCY_FIELDS)),
  statusBar: obj(STATUS_BAR_FIELDS),
  home: obj(HOME_FIELDS),
  favorites: stringArray
};
