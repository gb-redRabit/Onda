import type { SettingsCatalogEntry } from './settingsCatalog';

export const SETTINGS_CATALOG_ENTRIES_A: SettingsCatalogEntry[] = [
  { id: 'setting-api-keys', labelKey: 'settings.apiKeys', tab: 'apiKeys', keywords: [] },
  {
    id: 'setting-api-keys-encrypted',
    labelKey: 'settings.apiKeysEncrypted',
    tab: 'apiKeys',
    keywords: []
  },
  { id: 'setting-api-keys-title', labelKey: 'settings.apiKeysTitle', tab: 'apiKeys', keywords: [] },
  {
    id: 'setting-animations',
    labelKey: 'settings.animations',
    tab: 'appearance',
    keywords: ['animacje', 'animation']
  },
  {
    id: 'setting-appearance-section',
    labelKey: 'settings.appearanceSection',
    tab: 'appearance',
    keywords: []
  },
  {
    id: 'setting-language',
    labelKey: 'settings.language',
    tab: 'general',
    keywords: ['jezyk', 'language', 'locale']
  },
  {
    id: 'setting-sidebar-collapsed',
    labelKey: 'settings.sidebarCollapsed',
    tab: 'appearance',
    keywords: []
  },
  {
    id: 'setting-sidebar-position',
    labelKey: 'settings.sidebarPosition',
    tab: 'appearance',
    keywords: ['sidebar', 'pasek', 'menu']
  },
  {
    id: 'setting-sidebar-sections',
    labelKey: 'settings.sidebarSections',
    tab: 'appearance',
    keywords: []
  },
  { id: 'setting-dep-title', labelKey: 'settings.depTitle', tab: 'dependencies', keywords: [] },
  {
    id: 'setting-diagnostics-title',
    labelKey: 'settings.diagnosticsTitle',
    tab: 'diagnostics',
    keywords: []
  },
  {
    id: 'setting-download-section',
    labelKey: 'settings.downloadSection',
    tab: 'download',
    keywords: []
  },
  {
    id: 'setting-google-account',
    labelKey: 'settings.googleAccount',
    tab: 'network-platform',
    keywords: []
  },
  {
    id: 'setting-download-path',
    labelKey: 'settings.downloadPath',
    tab: 'download-paths',
    keywords: []
  },
  {
    id: 'setting-sources-path',
    labelKey: 'settings.sourcesPath',
    tab: 'download-paths',
    keywords: []
  },
  { id: 'setting-temp-dir', labelKey: 'settings.tempDir', tab: 'download-paths', keywords: [] },
  {
    id: 'setting-auto-add-download-folder',
    labelKey: 'settings.autoAddDownloadFolder',
    tab: 'download-queue',
    keywords: []
  },
  {
    id: 'setting-auto-download-sub',
    labelKey: 'settings.autoDownloadSub',
    tab: 'download-queue',
    keywords: []
  },
  {
    id: 'setting-download-queue-section',
    labelKey: 'settings.downloadQueueSection',
    tab: 'download-queue',
    keywords: []
  },
  {
    id: 'setting-hash-files',
    labelKey: 'settings.hashFiles',
    tab: 'download-queue',
    keywords: ['suma', 'sha', 'hash', 'checksum']
  },
  {
    id: 'setting-night-schedule',
    labelKey: 'settings.nightSchedule',
    tab: 'download-queue',
    keywords: []
  },
  {
    id: 'setting-retry-base-ms',
    labelKey: 'settings.retryBaseMs',
    tab: 'download-queue',
    keywords: []
  },
  {
    id: 'setting-confirm-before-move',
    labelKey: 'settings.confirmBeforeMove',
    tab: 'explorer',
    keywords: []
  },
  {
    id: 'setting-show-hidden',
    labelKey: 'settings.showHidden',
    tab: 'explorer',
    keywords: ['ukryte', 'systemowe', 'dotfiles']
  },
  {
    id: 'setting-permanent-delete',
    labelKey: 'settings.permanentDelete',
    tab: 'explorer',
    keywords: ['trash', 'kosz', 'delete']
  },
  { id: 'setting-explorer', labelKey: 'settings.explorer', tab: 'explorer', keywords: [] },
  { id: 'setting-sorting', labelKey: 'settings.sorting', tab: 'explorer', keywords: [] },
  { id: 'setting-view-mode', labelKey: 'settings.viewMode', tab: 'explorer', keywords: [] },
  {
    id: 'setting-auto-launch',
    labelKey: 'settings.autoLaunch',
    tab: 'general',
    keywords: ['autostart', 'uruchamianie']
  },
  {
    id: 'setting-close-to-tray',
    labelKey: 'settings.closeToTray',
    tab: 'general',
    keywords: ['tray', 'zasobnik', 'zamkniecie']
  },
  {
    id: 'setting-compact-startup',
    labelKey: 'settings.compactStartup',
    tab: 'general',
    keywords: ['kompakt', 'compact', 'minimal', 'odtwarzacz', 'player', 'start']
  },
  {
    id: 'setting-general-section',
    labelKey: 'settings.generalSection',
    tab: 'general',
    keywords: []
  },
  {
    id: 'setting-discord-presence',
    labelKey: 'settings.discordRichPresence',
    tab: 'discord',
    keywords: ['discord', 'rich presence', 'status', 'activity']
  },
  {
    id: 'setting-discord-client-id',
    labelKey: 'settings.discordClientId',
    tab: 'discord',
    keywords: ['discord', 'application id', 'client id', 'developer portal']
  },
  {
    id: 'setting-discord-upload-covers',
    labelKey: 'settings.discordUploadLocalCovers',
    tab: 'discord',
    keywords: ['discord', 'okladka', 'cover', 'catbox', 'upload']
  },
  {
    id: 'setting-discord-online-covers',
    labelKey: 'settings.discordOnlineCovers',
    tab: 'discord',
    keywords: ['discord', 'okladka', 'cover', 'itunes']
  },
  {
    id: 'setting-restore-session',
    labelKey: 'settings.restoreSession',
    tab: 'general',
    keywords: []
  },
  {
    id: 'setting-start-minimized',
    labelKey: 'settings.startMinimized',
    tab: 'general',
    keywords: []
  },
  { id: 'setting-lib-title', labelKey: 'settings.libTitle', tab: 'library', keywords: [] },
  {
    id: 'setting-fast-scan',
    labelKey: 'settings.fastScan',
    tab: 'library',
    keywords: ['skan', 'scan', 'okladki', 'covers', 'szybki', 'fast']
  }
];
