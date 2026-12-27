import type { AudioPipDock, AudioPipElementId } from '@shared/types/pip';

// Domyślne ustawienia wyglądu + presety układu audio wydzielone z `utils/constants.ts`
// (plan 2.8); re-eksportowane z tamtąd, więc importy pozostają bez zmian.

export const DEFAULT_APPEARANCE = {
  theme: 'dark' as const,
  customBase: 'dark' as const,
  glassAlpha: 100,
  glassBlur: 14,
  fontSize: 14,
  sidebarPosition: 'left' as const,
  sidebarCollapsed: false,
  showPlaylists: true,
  showAlbums: true,
  locale: 'pl' as const,
  animations: true,
  // Blokowanie reklam w osadzonych playerach (tylko sesja podglądu Źródeł).
  previewAdblock: true,
  // Pin okna ponad innymi aplikacjami — domyślnie wyłączony.
  alwaysOnTop: false,
  audioPipDock: 'bottom-right' as AudioPipDock,
  audioPipAutoShow: true,
  audioPipAutoHide: true,
  audioPipCornerElements: [
    'cover',
    'trackInfo',
    'controls',
    'progress',
    'volume'
  ] as AudioPipElementId[],
  audioPipEdgeElements: [
    'cover',
    'trackInfo',
    'controls',
    'progress',
    'volume',
    'viz'
  ] as AudioPipElementId[],
  audioLayout: {
    elements: [
      {
        id: 'visualization' as const,
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        opacity: 100,
        layer: 1,
        visible: true
      },
      {
        id: 'cover' as const,
        x: 27,
        y: 6,
        width: 46,
        height: 39,
        opacity: 100,
        layer: 2,
        visible: true
      },
      {
        id: 'trackInfo' as const,
        x: 18,
        y: 66,
        width: 64,
        height: 8,
        opacity: 100,
        layer: 3,
        visible: true
      },
      {
        id: 'progress' as const,
        x: 15,
        y: 76,
        width: 70,
        height: 4,
        opacity: 100,
        layer: 3,
        visible: true
      },
      {
        id: 'controls' as const,
        x: 15,
        y: 82,
        width: 70,
        height: 14,
        opacity: 100,
        layer: 5,
        visible: true
      },
      {
        id: 'lyrics' as const,
        x: 8,
        y: 47,
        width: 84,
        height: 17,
        opacity: 100,
        layer: 4,
        visible: true
      },
      {
        id: 'favorite' as const,
        x: 74,
        y: 6,
        width: 8,
        height: 6,
        opacity: 100,
        layer: 4,
        visible: true
      },
      {
        id: 'technical' as const,
        x: 8,
        y: 0,
        width: 84,
        height: 5,
        opacity: 100,
        layer: 4,
        visible: true
      }
    ],
    preset: 'full' as const,
    hudOpacity: 100,
    vizQuality: 'high' as const
  }
};

export { AUDIO_LAYOUT_PRESETS } from './audioLayoutPresets';
