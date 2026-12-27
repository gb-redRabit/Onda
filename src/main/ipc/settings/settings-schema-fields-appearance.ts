import {
  bool,
  enumOf,
  hexStr,
  isPlainObject,
  numClamped,
  obj,
  recordOf,
  sizeMultiplier,
  type Sanitizer
} from './settings-sanitizers';
import { pipElementArray } from './settings-migrations';

// Deklaratywna whitelistka i sanitizery wygl?du oraz uk?adu audio.
const GEOMETRY_FIELDS: Record<string, Sanitizer> = {
  radiusBox: numClamped(0, 32),
  radiusField: numClamped(0, 32),
  radiusSelector: numClamped(0, 32),
  sizeField: sizeMultiplier,
  sizeSelector: sizeMultiplier,
  border: numClamped(0, 4),
  depth: numClamped(0, 3),
  noise: numClamped(0, 1)
};

const AUDIO_LAYOUT_ELEMENT_IDS = [
  'visualization',
  'cover',
  'progress',
  'trackInfo',
  'controls',
  'lyrics',
  'favorite',
  'technical'
] as const;

const AUDIO_LAYOUT_ELEMENT_FIELDS: Record<string, Sanitizer> = {
  id: enumOf(AUDIO_LAYOUT_ELEMENT_IDS),
  x: numClamped(0, 100),
  y: numClamped(0, 100),
  width: numClamped(1, 100),
  height: numClamped(1, 100),
  opacity: numClamped(0, 100),
  layer: numClamped(1, 5),
  visible: bool,
  bg: bool,
  bgOpacity: numClamped(0, 100),
  variant: enumOf([
    'default',
    'rounded',
    'ring',
    'glass',
    'classic',
    'bare',
    'waveform',
    'minimal',
    'large',
    'thin',
    'neon',
    'standard',
    'compact',
    'solid',
    'gradient',
    'icon',
    'chip',
    'chips',
    'inline'
  ])
};

const layoutElement = obj(AUDIO_LAYOUT_ELEMENT_FIELDS);

/**
 * Jeden element na id. Starsze buildy potrafiły zapisać wpisy bez `id` (pole
 * wypadało w sanitizerze), a widok audio iterował po nich i czytał pozycję
 * z `null`. Przy duplikatach wygrywa pierwszy wpis — trzyma bieżące
 * położenie użytkownika.
 */
function layoutElements(v: unknown): unknown | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const value of v) {
    const cleaned = layoutElement(value);
    if (!isPlainObject(cleaned)) continue;
    const id = cleaned['id'];
    if (typeof id !== 'string') continue;
    if (!(AUDIO_LAYOUT_ELEMENT_IDS as readonly string[]).includes(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(cleaned);
  }
  return out;
}

const AUDIO_LAYOUT_FIELDS: Record<string, Sanitizer> = {
  elements: layoutElements,
  preset: enumOf(['compact', 'stacked', 'split', 'full', 'immersive']),
  hudOpacity: numClamped(0, 100),
  vizQuality: enumOf(['low', 'medium', 'high']),
  customLayouts: obj({
    compact: layoutElements,
    stacked: layoutElements,
    split: layoutElements,
    full: layoutElements,
    immersive: layoutElements
  })
};

export const APPEARANCE_FIELDS: Record<string, Sanitizer> = {
  theme: enumOf([
    'dark',
    'light',
    'midnight',
    'spotify',
    'luxury',
    'cyberpunk',
    'aqua',
    'black',
    'lemonade',
    'abyss',
    'custom'
  ]),
  customBase: enumOf([
    'dark',
    'light',
    'midnight',
    'spotify',
    'luxury',
    'cyberpunk',
    'aqua',
    'black',
    'lemonade',
    'abyss'
  ]),
  customColors: recordOf(hexStr),
  geometry: obj(GEOMETRY_FIELDS),
  glassAlpha: numClamped(0, 100),
  glassBlur: numClamped(0, 32),
  fontSize: numClamped(8, 48),
  sidebarPosition: enumOf(['left', 'right']),
  sidebarCollapsed: bool,
  showPlaylists: bool,
  showAlbums: bool,
  locale: enumOf(['pl', 'en', 'auto']),
  animations: bool,
  audioPipDock: enumOf([
    'top',
    'bottom',
    'left',
    'right',
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right'
  ]),
  audioPipAutoShow: bool,
  audioPipAutoHide: bool,
  audioPipCornerElements: pipElementArray,
  audioPipEdgeElements: pipElementArray,
  audioPipMode: enumOf(['minimal', 'medium', 'max', 'wide']),
  audioPipOpacity: numClamped(0, 1),
  audioPipPosition: enumOf(['bottom-right', 'bottom-left', 'top-right', 'top-left']),
  audioPipEdgePosition: enumOf(['top', 'bottom', 'left', 'right']),
  audioLayout: obj(AUDIO_LAYOUT_FIELDS),
  previewAdblock: bool,
  alwaysOnTop: bool
};

export const VISUALIZATION_FIELDS: Record<string, Sanitizer> = {
  mode: enumOf([
    'splash',
    'circle',
    'bars',
    'particles',
    'wave',
    'radial',
    'spectrum',
    'rings',
    'none'
  ]),
  primaryColor: hexStr,
  secondaryColor: hexStr,
  sensitivity: numClamped(0, 1),
  smoothing: numClamped(0, 1),
  fpsCap: numClamped(15, 120)
};
