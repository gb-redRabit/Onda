import { ref, watch } from 'vue';
import { readJson, writeJson } from '@renderer/utils/localStore';

export type ProviderViewLayout = 'grid' | 'list';

export interface ProviderViewPrefs {
  layout: ProviderViewLayout;
  cardWidth: number;
  previewHeight: number;
  showCover: boolean;
  showTitle: boolean;
  showSize: boolean;
}

export const PROVIDER_VIEW_DEFAULTS: ProviderViewPrefs = {
  layout: 'grid',
  cardWidth: 220,
  previewHeight: 130,
  showCover: true,
  showTitle: true,
  showSize: true
};

const STORAGE_KEY = 'onda.providersView';
const MIN_WIDTH = 140;
const MAX_WIDTH = 360;
const MIN_HEIGHT = 60;
const MAX_HEIGHT = 260;

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Odrzuca uszkodzone/niepełne preferencje z localStorage. */
export function sanitizeProviderViewPrefs(raw: unknown): ProviderViewPrefs {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    layout: source.layout === 'list' ? 'list' : 'grid',
    cardWidth: clamp(source.cardWidth, MIN_WIDTH, MAX_WIDTH, PROVIDER_VIEW_DEFAULTS.cardWidth),
    previewHeight: clamp(
      source.previewHeight,
      MIN_HEIGHT,
      MAX_HEIGHT,
      PROVIDER_VIEW_DEFAULTS.previewHeight
    ),
    showCover: bool(source.showCover, true),
    showTitle: bool(source.showTitle, true),
    showSize: bool(source.showSize, true)
  };
}

export function useProviderViewPrefs() {
  const prefs = ref<ProviderViewPrefs>(sanitizeProviderViewPrefs(readJson(STORAGE_KEY)));

  watch(prefs, (value) => writeJson(STORAGE_KEY, value), { deep: true });

  function update(patch: Partial<ProviderViewPrefs>): void {
    prefs.value = sanitizeProviderViewPrefs({ ...prefs.value, ...patch });
  }

  function reset(): void {
    prefs.value = { ...PROVIDER_VIEW_DEFAULTS };
  }

  return { prefs, update, reset };
}
