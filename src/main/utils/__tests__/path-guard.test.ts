import { beforeEach, describe, expect, it, vi } from 'vitest';
import { join } from 'path';

const state = vi.hoisted(() => ({
  destructive: vi.fn(),
  sensitive: vi.fn(),
  temp: vi.fn(),
  persistence: vi.fn(),
  within: vi.fn(),
  realpath: vi.fn()
}));

vi.mock('../../path-policy', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../path-policy')>();
  return {
    ...actual,
    isProtectedDestructivePath: state.destructive,
    isSensitivePath: state.sensitive,
    isSystemTempPath: state.temp,
    isPersistencePath: state.persistence,
    isWithinRoot: state.within
  };
});

vi.mock('fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('fs/promises')>()),
  realpath: state.realpath
}));

import { isDangerousPath, isDangerousPathDeep, resolvePathForPolicy } from '../path-guard';

beforeEach(() => {
  state.destructive.mockReset().mockReturnValue(false);
  state.sensitive.mockReset().mockReturnValue(false);
  state.temp.mockReset().mockReturnValue(false);
  state.persistence.mockReset().mockReturnValue(false);
  state.within.mockReset().mockReturnValue(false);
  state.realpath.mockReset();
});

describe('path guard', () => {
  it('combines protected, sensitive, persistence and app-data policies', () => {
    expect(isDangerousPath('C:/safe/file')).toBe(false);
    expect(state.destructive).toHaveBeenCalledWith('C:/safe/file', process.platform, []);

    state.destructive.mockReturnValueOnce(true);
    expect(isDangerousPath('C:/protected')).toBe(true);

    state.sensitive.mockReturnValueOnce(true);
    expect(isDangerousPath('C:/secret')).toBe(true);

    state.sensitive.mockReturnValueOnce(true);
    state.temp.mockReturnValueOnce(true);
    expect(isDangerousPath('C:/temp/secret')).toBe(false);

    state.persistence.mockReturnValueOnce(true);
    expect(isDangerousPath('C:/Startup')).toBe(true);

    state.destructive.mockClear();
    const extraRoots = ['C:/Users/me'];
    state.within.mockReturnValueOnce(true);
    expect(isDangerousPath('C:/Users/me/file', { extraRoots, appDataRoot: 'C:/Users/me' })).toBe(
      true
    );
    expect(state.destructive).toHaveBeenCalledWith(
      'C:/Users/me/file',
      process.platform,
      extraRoots
    );
    expect(state.within).toHaveBeenCalledWith('C:/Users/me/file', 'C:/Users/me');

    state.within.mockReturnValueOnce(false);
    expect(isDangerousPath('C:/Users/me/file', { appDataRoot: 'C:/Users/me' })).toBe(false);
  });

  it('resolves symlinks or the nearest existing parent', async () => {
    state.realpath.mockResolvedValueOnce('C:/real/file');
    expect(await resolvePathForPolicy('C:/link/file')).toBe('C:/real/file');

    state.realpath.mockRejectedValueOnce(new Error('missing'));
    state.realpath.mockResolvedValueOnce('C:/real-parent');
    expect(await resolvePathForPolicy('C:/missing/file.txt')).toBe(
      join('C:/real-parent', 'file.txt')
    );

    state.realpath.mockRejectedValue(new Error('missing'));
    expect(await resolvePathForPolicy('/')).toBe('/');
    expect(await resolvePathForPolicy('C:/missing/file.txt')).toBe('C:/missing/file.txt');
  });

  it('validates both the raw path and the resolved path', async () => {
    expect(await isDangerousPathDeep('relative/file')).toBe(true);
    expect(state.realpath).not.toHaveBeenCalled();

    state.destructive.mockReturnValueOnce(true);
    expect(await isDangerousPathDeep('C:/protected')).toBe(true);
    expect(state.realpath).not.toHaveBeenCalled();

    state.realpath.mockResolvedValueOnce('C:/safe/file');
    expect(await isDangerousPathDeep('C:/safe/file')).toBe(false);

    state.realpath.mockResolvedValueOnce('C:/secret/file');
    state.sensitive.mockImplementation((p: string) => p === 'C:/secret/file');
    expect(await isDangerousPathDeep('C:/link/file')).toBe(true);

    state.realpath.mockResolvedValueOnce('C:/other/file');
    state.sensitive.mockReturnValue(false);
    expect(await isDangerousPathDeep('C:/link/file')).toBe(false);

    state.realpath.mockRejectedValueOnce(new Error('missing'));
    state.realpath.mockResolvedValueOnce('C:/real-parent');
    const resolvedSecret = join('C:/real-parent', 'secret.txt');
    state.sensitive.mockImplementation((p: string) => p === resolvedSecret);
    expect(await isDangerousPathDeep('C:/missing/secret.txt')).toBe(true);
  });
});
