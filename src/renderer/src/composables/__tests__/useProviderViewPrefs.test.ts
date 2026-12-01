import { beforeEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import {
  PROVIDER_VIEW_DEFAULTS,
  sanitizeProviderViewPrefs,
  useProviderViewPrefs
} from '../useProviderViewPrefs';

const KEY = 'onda.providersView';

beforeEach(() => {
  localStorage.clear();
});

describe('sanitizeProviderViewPrefs', () => {
  it('falls back to the defaults for junk', () => {
    expect(sanitizeProviderViewPrefs(null)).toEqual(PROVIDER_VIEW_DEFAULTS);
    expect(sanitizeProviderViewPrefs({ layout: 'hacked', cardWidth: 'wide' })).toEqual(
      PROVIDER_VIEW_DEFAULTS
    );
  });

  it('clamps sizes and keeps valid booleans', () => {
    expect(
      sanitizeProviderViewPrefs({
        layout: 'list',
        cardWidth: 9999,
        previewHeight: 1,
        showCover: false,
        showTitle: 'yes',
        showSize: false
      })
    ).toEqual({
      layout: 'list',
      cardWidth: 360,
      previewHeight: 60,
      showCover: false,
      showTitle: true,
      showSize: false
    });
  });
});

describe('useProviderViewPrefs', () => {
  it('reads stored preferences and persists updates', async () => {
    localStorage.setItem(KEY, JSON.stringify({ layout: 'list', cardWidth: 300 }));

    const { prefs, update } = useProviderViewPrefs();
    expect(prefs.value.layout).toBe('list');
    expect(prefs.value.cardWidth).toBe(300);

    update({ showCover: false });
    await nextTick();

    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({
      layout: 'list',
      cardWidth: 300,
      showCover: false
    });
  });

  it('resets to the defaults', async () => {
    const { prefs, update, reset } = useProviderViewPrefs();
    update({ layout: 'list', showTitle: false });
    reset();
    await nextTick();

    expect(prefs.value).toEqual(PROVIDER_VIEW_DEFAULTS);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(PROVIDER_VIEW_DEFAULTS);
  });
});
