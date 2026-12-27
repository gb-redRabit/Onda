import type { AudioLayoutElement } from '@shared/types/settings';

export const AUDIO_LAYOUT_PRESETS: Record<
  string,
  { label: string; elements: AudioLayoutElement[] }
> = {
  compact: {
    label: 'Compact',
    elements: [
      {
        id: 'visualization',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        opacity: 100,
        layer: 1,
        visible: true
      },
      { id: 'cover', x: 4, y: 18, width: 24, height: 44, opacity: 100, layer: 2, visible: true },
      {
        id: 'trackInfo',
        x: 30,
        y: 26,
        width: 66,
        height: 13,
        opacity: 100,
        layer: 3,
        visible: true
      },
      { id: 'progress', x: 30, y: 44, width: 66, height: 5, opacity: 100, layer: 3, visible: true },
      {
        id: 'controls',
        x: 30,
        y: 54,
        width: 66,
        height: 20,
        opacity: 100,
        layer: 5,
        visible: true
      },
      {
        id: 'lyrics',
        x: 30,
        y: 76,
        width: 66,
        height: 20,
        opacity: 100,
        layer: 4,
        visible: false
      },
      { id: 'favorite', x: 4, y: 64, width: 12, height: 8, opacity: 100, layer: 4, visible: false },
      {
        id: 'technical',
        x: 4,
        y: 74,
        width: 24,
        height: 8,
        opacity: 100,
        layer: 4,
        visible: false
      }
    ]
  },
  stacked: {
    label: 'Stacked',
    elements: [
      {
        id: 'visualization',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        opacity: 100,
        layer: 1,
        visible: true
      },
      { id: 'cover', x: 32, y: 3, width: 36, height: 40, opacity: 100, layer: 2, visible: true },
      {
        id: 'trackInfo',
        x: 22,
        y: 47,
        width: 56,
        height: 12,
        opacity: 100,
        layer: 3,
        visible: true
      },
      { id: 'progress', x: 22, y: 60, width: 56, height: 6, opacity: 100, layer: 3, visible: true },
      {
        id: 'controls',
        x: 22,
        y: 69,
        width: 56,
        height: 20,
        opacity: 100,
        layer: 5,
        visible: true
      },
      {
        id: 'lyrics',
        x: 22,
        y: 3,
        width: 56,
        height: 40,
        opacity: 100,
        layer: 4,
        visible: false
      },
      {
        id: 'favorite',
        x: 82,
        y: 47,
        width: 10,
        height: 8,
        opacity: 100,
        layer: 4,
        visible: false
      },
      {
        id: 'technical',
        x: 22,
        y: 89,
        width: 56,
        height: 6,
        opacity: 100,
        layer: 4,
        visible: false
      }
    ]
  },
  split: {
    label: 'Split',
    elements: [
      {
        id: 'visualization',
        x: 50,
        y: 0,
        width: 50,
        height: 100,
        opacity: 100,
        layer: 1,
        visible: true
      },
      { id: 'cover', x: 4, y: 10, width: 40, height: 48, opacity: 100, layer: 2, visible: true },
      {
        id: 'trackInfo',
        x: 4,
        y: 62,
        width: 40,
        height: 10,
        opacity: 100,
        layer: 3,
        visible: true
      },
      { id: 'progress', x: 4, y: 73, width: 40, height: 5, opacity: 100, layer: 3, visible: true },
      { id: 'controls', x: 4, y: 80, width: 40, height: 16, opacity: 100, layer: 5, visible: true },
      {
        id: 'lyrics',
        x: 54,
        y: 12,
        width: 42,
        height: 24,
        opacity: 100,
        layer: 4,
        visible: false
      },
      { id: 'favorite', x: 4, y: 2, width: 10, height: 6, opacity: 100, layer: 4, visible: false },
      {
        id: 'technical',
        x: 54,
        y: 38,
        width: 42,
        height: 8,
        opacity: 100,
        layer: 4,
        visible: false
      }
    ]
  },
  full: {
    label: 'Full',
    elements: [
      {
        id: 'visualization',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        opacity: 100,
        layer: 1,
        visible: true
      },
      { id: 'cover', x: 27, y: 6, width: 46, height: 39, opacity: 100, layer: 2, visible: true },
      {
        id: 'trackInfo',
        x: 18,
        y: 66,
        width: 64,
        height: 8,
        opacity: 100,
        layer: 3,
        visible: true
      },
      { id: 'progress', x: 15, y: 76, width: 70, height: 4, opacity: 100, layer: 3, visible: true },
      {
        id: 'controls',
        x: 15,
        y: 82,
        width: 70,
        height: 14,
        opacity: 100,
        layer: 5,
        visible: true
      },
      {
        id: 'lyrics',
        x: 8,
        y: 47,
        width: 84,
        height: 17,
        opacity: 100,
        layer: 4,
        visible: true
      },
      { id: 'favorite', x: 74, y: 6, width: 8, height: 6, opacity: 100, layer: 4, visible: true },
      {
        id: 'technical',
        x: 8,
        y: 0,
        width: 84,
        height: 5,
        opacity: 100,
        layer: 4,
        visible: true
      }
    ]
  },
  immersive: {
    label: 'Immersive',
    elements: [
      {
        id: 'visualization',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        opacity: 100,
        layer: 1,
        visible: true
      },
      { id: 'cover', x: 35, y: 10, width: 30, height: 25, opacity: 95, layer: 2, visible: true },
      { id: 'trackInfo', x: 12, y: 58, width: 76, height: 8, opacity: 75, layer: 3, visible: true },
      { id: 'progress', x: 12, y: 68, width: 76, height: 4, opacity: 70, layer: 3, visible: true },
      { id: 'controls', x: 22, y: 76, width: 56, height: 13, opacity: 85, layer: 5, visible: true },
      {
        id: 'lyrics',
        x: 12,
        y: 38,
        width: 76,
        height: 18,
        opacity: 90,
        layer: 4,
        visible: true
      },
      { id: 'favorite', x: 74, y: 10, width: 8, height: 6, opacity: 100, layer: 4, visible: true },
      {
        id: 'technical',
        x: 12,
        y: 2,
        width: 76,
        height: 5,
        opacity: 90,
        layer: 4,
        visible: true
      }
    ]
  }
};
