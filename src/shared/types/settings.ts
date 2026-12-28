import type { AudioPipDock, AudioPipElementId } from './pip';
import type { EqBand } from './audio';

/**
 * Jak dobrze system chroni zapisany sekret. Patrz main/ipc/settings-crypto.ts:
 * na Linuksie bez keyringu Electron zgłasza szyfrowanie jako dostępne, choć
 * wyprowadza klucz ze stałej, więc `weak` musi być odróżnialne od
 * `strong`, a nie spłaszczone do boolean.
 */
export type SecretStorageStatus = 'strong' | 'weak' | 'unavailable';

export interface LibrarySettings {
  viewModes: Record<string, 'list' | 'grid'>;
  coverCacheMaxEntries?: number;
  /** Skan bez odczytu osadzonych okładek (szybszy; `hasCover` uzupełniane później). */
  fastScan?: boolean;
}

export interface AppSettings {
  general: GeneralSettings;
  appearance: AppearanceSettings;
  playback: PlaybackSettings;
  explorer: ExplorerSettings;
  library: LibrarySettings;
  download: DownloadSettings;
  shortcuts: ShortcutSettings;
  network: NetworkSettings;
  apiKeys: ApiKeySettings;
  youtube: YoutubeAuthSettings;
  updates: UpdateSettings;
  toast: ToastSettings;
  dependencies: Record<string, DependencyStatus>;
  statusBar: StatusBarSettings;
  home: HomeSettings;
  favorites?: string[];
}

export type HomeSectionId =
  'continue' | 'recent' | 'mostPlayed' | 'favorites' | 'playlists' | 'albums' | 'artists';

export interface HomeSettings {
  sections: HomeSectionId[];
}

export type StatusBarSectionId =
  | 'playing'
  | 'separator'
  | 'viewCounts'
  | 'context'
  | 'downloads'
  | 'youtube'
  | 'dependencies'
  | 'version'
  | 'clock';

export interface StatusBarSettings {
  visible: boolean;
  sections: StatusBarSectionId[];
}

export interface GeneralSettings {
  autoLaunch: boolean;
  startMinimized: boolean;
  closeToTray: boolean;
  restoreSession: boolean;
  /** Utrwalona flaga kreatora pierwszego uruchomienia (wcześniej tylko localStorage). */
  firstRunDone: boolean;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  logMaxSizeMB: number;
  /** Dni przechowywania plik?w w kwarantannie aplikacji (1-365). */
  quarantineRetentionDays: number;
  /** Discord Rich Presence (integracja #21). */
  discordRichPresence: boolean;
  /** Discord Application ID z Developer Portal (wymagany, by presence działało). */
  discordClientId: string;
  /**
   * Uzupełnia okładki utworów lokalnych publicznym adresem z katalogu iTunes.
   * Discord pobiera obraz z zewnątrz, więc okładka osadzona w pliku nie może
   * być użyta bezpośrednio.
   */
  discordOnlineCovers: boolean;
  /**
   * Wysyła obraz okładki z pliku lokalnego na publiczny hosting, żeby Discord
   * mógł go pobrać. Domyślnie wyłączone — to zewnętrzna usługa.
   */
  discordUploadLocalCovers: boolean;
}

export type YoutubeAuthMethod = 'none' | 'electron' | 'browser' | 'manual';

export interface YoutubeAuthSettings {
  method: YoutubeAuthMethod;
  cookiesPath: string;
  cookiesBrowser: string;
  lastLogin: number | null;
}

export interface ExplorerSettings {
  viewMode: 'extraSmall' | 'small' | 'medium' | 'large' | 'extraLarge' | 'details';
  sortBy: 'name' | 'size' | 'type' | 'modified';
  sortOrder: 'asc' | 'desc';
  confirmBeforeMove: boolean;
  /** Pokazuj pliki ukryte/systemowe (kropkowe i wpisy systemowe Windows). */
  showHidden: boolean;
  /** Usuwa pliki trwale zamiast przenosić je do kosza systemowego. */
  permanentDelete: boolean;
}

export interface AppearanceSettings {
  theme:
    | 'dark'
    | 'light'
    | 'midnight'
    | 'spotify'
    | 'luxury'
    | 'cyberpunk'
    | 'aqua'
    | 'black'
    | 'lemonade'
    | 'abyss'
    | 'system'
    | 'custom';
  customBase?:
    | 'dark'
    | 'light'
    | 'midnight'
    | 'spotify'
    | 'luxury'
    | 'cyberpunk'
    | 'aqua'
    | 'black'
    | 'lemonade'
    | 'abyss';
  customColors?: Partial<Record<string, string>>;
  geometry?: {
    radiusBox?: number;
    radiusField?: number;
    radiusSelector?: number;
    sizeField?: number;
    sizeSelector?: number;
    border?: number;
    depth?: number;
    noise?: number;
  };
  glassAlpha?: number;
  /** Rozmycie paneli szklanych w px (0-32); PiP korzysta z materiału systemu. */
  glassBlur?: number;
  fontSize: number;
  sidebarPosition: 'left' | 'right';
  sidebarCollapsed: boolean;
  showPlaylists: boolean;
  showAlbums: boolean;
  locale: 'pl' | 'en' | 'auto';
  animations: boolean;
  /** Blokowanie reklam w osadzonych playerach (tylko sesja podglądu Źródeł). */
  previewAdblock: boolean;
  /** Przypięcie głównego okna ponad innymi aplikacjami (Widok odtwarzacza / mini-player). */
  alwaysOnTop: boolean;
  audioPipDock: AudioPipDock;
  audioPipAutoShow: boolean;
  audioPipAutoHide: boolean;
  audioPipCornerElements: AudioPipElementId[];
  audioPipEdgeElements: AudioPipElementId[];
  /** @deprecated Migracja ze starego modelu. */
  audioPipMode?: 'minimal' | 'medium' | 'max' | 'wide';
  /** @deprecated Migracja ze starego modelu. */
  audioPipOpacity?: number;
  /** @deprecated Migracja ze starego modelu. */
  audioPipPosition?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  /** @deprecated Migracja ze starego modelu. */
  audioPipEdgePosition?: 'top' | 'bottom';
  audioLayout: AudioLayoutSettings;
}

export type AudioLayoutElementId =
  | 'visualization'
  | 'cover'
  | 'progress'
  | 'trackInfo'
  | 'controls'
  | 'lyrics'
  | 'favorite'
  | 'technical';

export type AudioLayoutPreset = 'compact' | 'stacked' | 'split' | 'full' | 'immersive';

export type VizQuality = 'low' | 'medium' | 'high';

export interface AudioLayoutElement {
  id: AudioLayoutElementId;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  layer: number;
  visible: boolean;
  /** Tło elementu w kolorze base-300 z regulowaną przezroczystością. */
  bg?: boolean;
  /** Przezroczystość tła 0–100. */
  bgOpacity?: number;
  /**
   * Wariant wyglądu elementu (presety per typ):
   * cover: default|rounded|ring|glass; trackInfo: classic|minimal|large;
   * progress: classic|bare|thin|neon|waveform; controls: standard|compact; visualization: default;
   * favorite: icon|chip|large; technical: chips|inline|minimal.
   * Nieznane/niedozwolone wartości renderują się jako default dla danego typu.
   */
  variant?: string;
  /**
   * Dekoracja wyglądu nadana przez wtyczkę (wartość z listy hosta, np. triangle/glow/glass).
   * Gdy aktywna wtyczka nie nadpisuje dekoracji, w użyciu jest wartość zapisana w layoutcie.
   */
  decoration?: string;
}

export interface AudioLayoutSettings {
  elements: AudioLayoutElement[];
  preset?: AudioLayoutPreset;
  hudOpacity?: number;
  vizQuality?: VizQuality;
  /** Niestandardowe layouty per nazwany preset, utrwalane, żeby powrót zachował edycje użytkownika. */
  customLayouts?: Partial<Record<AudioLayoutPreset, AudioLayoutElement[]>>;
}

export type VisualizationMode =
  'splash' | 'circle' | 'bars' | 'particles' | 'wave' | 'radial' | 'spectrum' | 'rings' | 'none';

interface VisualizationSettings {
  mode: VisualizationMode;
  primaryColor: string;
  secondaryColor: string;
  sensitivity: number;
  smoothing: number;
  fpsCap: number;
}

export interface PlaybackSettings {
  /** @deprecated Migracja: zastąpione przez `replayGainMode`. */
  normalization: boolean;
  /** @deprecated Migracja: zastąpione przez `replayGainMode`. */
  replayGain: boolean;
  /** ReplayGain: wyłączony, per utwór albo per album (z tagów lub analizy). */
  replayGainMode: 'off' | 'track' | 'album';
  gaplessPlayback: boolean;
  autoPauseOnFocusLoss: boolean;
  defaultVolume: number;
  rememberPosition: boolean;
  pipPosition: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  pipWidth: number;
  pipHeight: number;
  pipPreBuffer: boolean;
  cursorHide: boolean;
  /** Czas (w sekundach) po którym kursor i HUD chowają się podczas odtwarzania. */
  cursorTimeout: number;
  /** Czas (w sekundach) po którym przypomnienie o wznowieniu zamyka się samoczynnie. */
  resumePromptTimeout: number;
  playbackSpeed: number;
  videoFilter: string;
  visualization: VisualizationSettings;
  /** Zapisany zestaw pasm parametrycznego korektora. */
  equalizerBands?: EqBand[];
  /** Czy korektor jest włączony (bypass bez utraty pasm). */
  equalizerEnabled?: boolean;
  /** Preamp korektora w dB. */
  equalizerPreamp?: number;
  /** Własne presety korektora (nazwa → pasma). */
  equalizerUserPresets?: Record<string, EqBand[]>;
  /** Różnokolorowe pasma (domyślnie wszystkie w jednym kolorze). */
  equalizerMulticolor?: boolean;
  /** Przyciąganie częstotliwości do typowych wartości (tercje). */
  equalizerSnap?: boolean;
  /** Tryb nocny: kompresja dynamiki + podbicie dialogów. */
  nightMode?: boolean;
  /** Kompensacja opóźnienia dźwięku w ms (0–500; dźwięk później niż obraz). */
  audioDelayMs?: number;
  /** Opóźnienie napisów w ms (±60 000; dodatnie = napisy później). */
  subtitleDelayMs?: number;
}

export interface DownloadSettings {
  defaultPath: string;
  sourcesDir: string;
  sourcesFolder: boolean;
  defaultKind: 'audio' | 'video';
  defaultAudioFormat: 'best' | 'mp3' | 'flac' | 'ogg' | 'aac' | 'opus' | 'm4a' | 'wav';
  defaultAudioQuality: 'best' | 'high' | 'medium' | 'low';
  defaultVideoQuality: 'best' | '2160p' | '1440p' | '1080p' | '720p' | '480p';
  defaultVideoContainer: 'mp4' | 'mkv' | 'webm';
  defaultCover: 'thumbnail' | 'none' | 'frame' | 'clip';
  defaultCoverFrameTime: number;
  defaultCoverClipStart: number;
  defaultCoverClipEnd: number;
  defaultCoverClipFormat: 'webm' | 'mp4';
  filenameTemplate: string;
  maxConcurrent: number;
  retryAttempts: number;
  retryBaseMs: number;
  tempDir: string;
  autoDownloadSubscriptions: boolean;
  autoCheckLinkSubscriptions: boolean;
  hashFiles: boolean;
  smartMode: boolean;
  defaultSubs: boolean;
  defaultSubsLangs: string;
  nightScheduleEnabled: boolean;
  nightScheduleStart: number;
  nightScheduleEnd: number;
  autoAddDownloadFolder: boolean;
}

export interface ShortcutSettings {
  [action: string]: string;
}

export interface NetworkSettings {
  proxy: {
    enabled: boolean;
    type: 'http' | 'https' | 'socks5';
    host: string;
    port: number;
    username?: string;
    password?: string;
  };
  proxyPerPlatform: boolean;
  proxyYoutube: {
    enabled: boolean;
    type: 'http' | 'https' | 'socks5';
    host: string;
    port: number;
    username?: string;
    password?: string;
  };
  proxySoundcloud: {
    enabled: boolean;
    type: 'http' | 'https' | 'socks5';
    host: string;
    port: number;
    username?: string;
    password?: string;
  };
  defaultQualityPerPlatform: boolean;
  youtubeQuality: string;
  soundcloudQuality: string;
  downloadSpeedLimit: number;
  userAgent: string;
}

export interface ApiKeySettings {
  keys: ApiKeyEntry[];
}

interface ApiKeyEntry {
  id: string;
  name: string;
  service: string;
  /**
   * Wartość klucza. `settings:get` NIE zwraca tu sekretu — tylko `preview`
   * (pierwsze znaki). Renderer wysyła nową wartość w tym polu przy zapisie;
   * puste pole oznacza „nie zmieniaj" i main przywraca zapisany sekret.
   */
  key: string;
  /** Podgląd do UI (np. „sk-a…"), wyłącznie z `settings:get`. */
  preview?: string;
  values?: Record<string, string | number | boolean>;
  isActive: boolean;
}

export interface UpdateSettings {
  autoCheck: boolean;
  checkInterval: 'startup' | 'hourly' | 'daily' | 'weekly';
}

export interface ToastSettings {
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  showInfo: boolean;
  showSuccess: boolean;
  showWarning: boolean;
  showNative: boolean;
}

export interface DependencyStatus {
  name: string;
  installed: boolean;
  version: string | null;
  checkedAt: number | null;
  path?: string | null;
  managed?: boolean;
  latestVersion?: string | null;
  updateAvailable?: boolean;
}
