import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import type { EffectScope } from 'vue';

const state = vi.hoisted(() => ({
  cache: new Map<string, string>(),
  setCached: vi.fn(),
  loggerWarn: vi.fn(),
  invoke: vi.fn()
}));

vi.mock('@renderer/utils/thumbLoader', () => ({
  cachedThumb: (path: string, size: number) => state.cache.get(`${path}|${size}`),
  setCachedThumb: (path: string, size: number, value: string) => {
    state.cache.set(`${path}|${size}`, value);
    state.setCached(path, size, value);
  },
  effectiveThumbSize: (size: number) => size
}));
vi.mock('@shared/logger', () => ({
  logger: { warn: state.loggerWarn, info: vi.fn(), error: vi.fn() }
}));

import { useMediaAssets } from '../useMediaAssets';

let scope: EffectScope | null = null;

function setup(size: number | (() => number) = 180) {
  scope = effectScope();
  return scope.run(() => useMediaAssets(size))!;
}

beforeEach(() => {
  vi.useFakeTimers();
  state.cache = new Map();
  state.setCached.mockReset();
  state.loggerWarn.mockReset();
  state.invoke.mockReset();
  state.invoke.mockResolvedValue({});
  (window as unknown as { api?: unknown }).api = { invoke: state.invoke };
});

afterEach(() => {
  scope?.stop();
  scope = null;
  vi.useRealTimers();
  delete (window as unknown as { api?: unknown }).api;
});

describe('request batching', () => {
  it('batches paths after the debounce window', async () => {
    state.invoke.mockResolvedValueOnce({ a: 'thumb-a', b: 'thumb-b' });
    const assets = setup(120);

    assets.request(['a', 'b']);
    expect(state.invoke).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(39);
    expect(state.invoke).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(state.invoke).toHaveBeenCalledWith('media:batchThumbnails', ['a', 'b'], 120);
    expect(assets.thumbs.value).toEqual({ 'a|120': 'thumb-a', 'b|120': 'thumb-b' });
    expect(state.setCached).toHaveBeenCalledWith('a', 120, 'thumb-a');
    expect(state.setCached).toHaveBeenCalledWith('b', 120, 'thumb-b');
  });

  it('merges repeated requests into one batch and deduplicates', async () => {
    const assets = setup();

    assets.request(['a', 'a']);
    await vi.advanceTimersByTimeAsync(20);
    assets.request(['a', 'b']);
    await vi.advanceTimersByTimeAsync(39);
    expect(state.invoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(state.invoke).toHaveBeenCalledTimes(1);
    expect(state.invoke).toHaveBeenCalledWith('media:batchThumbnails', ['a', 'b'], 180);
  });

  it('skips empty paths', async () => {
    const assets = setup();
    assets.request(['', undefined as unknown as string]);
    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).not.toHaveBeenCalled();
    expect(assets.thumbs.value).toEqual({});
  });

  it('does nothing for an empty batch', async () => {
    const assets = setup();
    await assets.flush();
    expect(state.invoke).not.toHaveBeenCalled();
  });

  it('serves pending paths from the shared cache when the flush runs', async () => {
    const assets = setup();
    assets.request(['a']);
    // Cache zapełnia się między requestem a flush (np. inny widok).
    state.cache.set('a|180', 'cached');

    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).not.toHaveBeenCalled();
    expect(assets.get('a')).toBe('cached');
  });

  it('re-resolves a size getter for each batch', async () => {
    const size = ref(120);
    const assets = setup(() => size.value);
    state.invoke.mockResolvedValueOnce({ a: 'small' });
    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).toHaveBeenLastCalledWith('media:batchThumbnails', ['a'], 120);
    expect(assets.get('a')).toBe('small');

    size.value = 320;
    state.invoke.mockResolvedValueOnce({ a: 'large' });
    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).toHaveBeenLastCalledWith('media:batchThumbnails', ['a'], 320);
    expect(assets.get('a')).toBe('large');
  });
});

describe('cache reuse', () => {
  it('fills from the shared cache without a request', async () => {
    state.cache.set('a|180', 'cached');
    const assets = setup();

    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).not.toHaveBeenCalled();
    expect(assets.thumbs.value).toEqual({ 'a|180': 'cached' });
  });

  it('fills from the local record without a request', async () => {
    const assets = setup();
    state.invoke.mockResolvedValueOnce({ a: 'thumb-a' });
    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);
    state.invoke.mockClear();

    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).not.toHaveBeenCalled();
  });

  it('prefers the local record in get()', async () => {
    const assets = setup();
    state.invoke.mockResolvedValueOnce({ a: 'fresh' });
    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(assets.get('a')).toBe('fresh');

    state.cache.set('b|180', 'cached');
    expect(assets.get('b')).toBe('cached');
    expect(assets.get('missing')).toBeUndefined();
  });

  it('keeps only the newest entries past the local limit', () => {
    const assets = setup();
    const paths = Array.from({ length: 2001 }, (_, i) => `p${i}`);
    for (const path of paths) state.cache.set(`${path}|180`, `thumb-${path}`);

    assets.request(paths);

    const keys = Object.keys(assets.thumbs.value);
    expect(keys).toHaveLength(2000);
    expect(keys[0]).toBe('p1|180');
    expect(keys[keys.length - 1]).toBe('p2000|180');
  });
});

describe('failures', () => {
  it('tolerates a missing result', async () => {
    state.invoke.mockResolvedValueOnce(undefined);
    const assets = setup();

    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(assets.thumbs.value).toEqual({});
  });

  it('logs bridge failures and keeps going', async () => {
    state.invoke.mockRejectedValueOnce(new Error('ipc'));
    const assets = setup();

    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(state.loggerWarn).toHaveBeenCalledWith(
      'thumbnails',
      'media:batchThumbnails failed',
      expect.any(Error)
    );
    expect(assets.thumbs.value).toEqual({});
  });

  it('works without the bridge', async () => {
    delete (window as unknown as { api?: unknown }).api;
    const assets = setup();

    assets.request(['a']);
    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).not.toHaveBeenCalled();
  });
});

describe('scope disposal', () => {
  it('cancels the pending flush', async () => {
    const assets = setup();
    assets.request(['a']);

    scope!.stop();
    scope = null;
    await vi.advanceTimersByTimeAsync(40);

    expect(state.invoke).not.toHaveBeenCalled();
  });
});
