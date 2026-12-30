import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quarantinePaths } from '../quarantineBatch';

const invoke = vi.fn();

beforeEach(() => {
  invoke.mockReset();
  (window as unknown as { api?: unknown }).api = { invoke };
});

afterEach(() => {
  delete (window as { api?: unknown }).api;
});

describe('quarantinePaths', () => {
  it('returns an empty list without calling the bridge', async () => {
    await expect(quarantinePaths([])).resolves.toEqual([]);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('returns batch outcomes in one call', async () => {
    invoke.mockResolvedValueOnce([
      { path: '/a', ok: true, id: 'q1' },
      { path: '/b', ok: false }
    ]);
    await expect(quarantinePaths(['/a', '/b'])).resolves.toEqual([
      { path: '/a', ok: true, id: 'q1' },
      { path: '/b', ok: false }
    ]);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('fs:quarantineMany', ['/a', '/b']);
  });

  it.each([
    undefined,
    true,
    [],
    [null, { path: '/a', ok: true }],
    ['bad', { path: '/b', ok: true }],
    [
      { path: 1, ok: true },
      { path: '/b', ok: true }
    ],
    [
      { path: '/a', ok: 1 },
      { path: '/b', ok: true }
    ]
  ])('falls back to per-file calls for malformed batch response %j', async (malformed) => {
    invoke.mockImplementation(async (channel: string, arg: unknown) => {
      if (channel === 'fs:quarantineMany') return malformed;
      if (channel === 'fs:quarantine') return { id: `q-${String(arg)}` };
      return undefined;
    });

    await expect(quarantinePaths(['/a', '/b'])).resolves.toEqual([
      { path: '/a', ok: true, id: 'q-/a' },
      { path: '/b', ok: true, id: 'q-/b' }
    ]);
  });

  it('maps rejected single calls to failed outcomes', async () => {
    invoke.mockImplementation(async (channel: string, path: unknown) => {
      if (channel === 'fs:quarantineMany') throw new Error('batch down');
      if (channel === 'fs:quarantine') {
        if (path === '/bad') throw new Error('single failed');
        return { id: 'q-ok' };
      }
      return undefined;
    });

    await expect(quarantinePaths(['/bad', '/ok'])).resolves.toEqual([
      { path: '/bad', ok: false },
      { path: '/ok', ok: true, id: 'q-ok' }
    ]);
  });

  it('supports legacy boolean, array and empty quarantine responses', async () => {
    invoke.mockImplementation(async (channel: string, path: unknown) => {
      if (channel === 'fs:quarantineMany') return undefined;
      if (channel === 'fs:quarantine') {
        if (path === '/bool-true' || path === '/bool-false') return true;
        if (path === '/array') return [];
        return null;
      }
      if (channel === 'fs:delete') {
        return path === '/bool-true' || path === '/array' ? true : false;
      }
      return undefined;
    });

    await expect(
      quarantinePaths(['/bool-true', '/bool-false', '/array', '/null'])
    ).resolves.toEqual([
      { path: '/bool-true', ok: true },
      { path: '/bool-false', ok: false },
      { path: '/array', ok: true },
      { path: '/null', ok: false, id: undefined }
    ]);
  });

  it('reports failure when the bridge is unavailable', async () => {
    delete (window as { api?: unknown }).api;
    await expect(quarantinePaths(['/a'])).resolves.toEqual([{ path: '/a', ok: false }]);
  });
});
