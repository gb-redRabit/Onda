import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

const state = vi.hoisted(() => ({
  userData: '',
  handlers: new Map<string, (...args: any[]) => any>(),
  getStore: vi.fn()
}));

vi.mock('electron', () => ({
  app: { getPath: () => state.userData },
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => any) => {
      state.handlers.set(channel, handler);
    }
  }
}));

vi.mock('../../ipc/cover/cover-cache', () => ({ getStore: state.getStore }));

const { registerQuarantineHandlers } = await import('../quarantine-handlers');
const { purgeExpiredQuarantine } = await import('../quarantine-retention');

async function load() {
  state.handlers.clear();
  registerQuarantineHandlers();
}
function invoke(channel: string, ...args: unknown[]) {
  const fn = state.handlers.get(channel);
  if (!fn) throw new Error(`missing ${channel}`);
  return fn({}, ...args);
}

let userData = '';
let sourceDir = '';

beforeEach(async () => {
  userData = await mkdtemp(join(tmpdir(), 'onda-qh-user-'));
  sourceDir = await mkdtemp(join(tmpdir(), 'onda-qh-src-'));
  state.userData = userData;
  state.getStore.mockReset().mockResolvedValue({ get: () => ({ quarantineRetentionDays: 30 }) });
  await load();
});

afterEach(async () => {
  await rm(userData, { recursive: true, force: true });
  await rm(sourceDir, { recursive: true, force: true });
});

describe('quarantine handlers', () => {
  it('validates, quarantines, lists, restores and purges through IPC', async () => {
    const file = join(sourceDir, 'a.txt');
    await writeFile(file, 'hello');

    expect(await invoke('fs:quarantine', 'relative.txt')).toBeNull();
    expect(await invoke('fs:quarantine', join(userData, 'secret.txt'))).toBeNull();
    expect(await invoke('fs:quarantine', sourceDir)).toBeNull();
    const item = await invoke('fs:quarantine', file);
    expect(item.name).toBe('a.txt');
    expect(await invoke('fs:quarantine:list')).toHaveLength(1);
    expect(await invoke('fs:quarantine:restore', '')).toEqual({
      success: false,
      error: 'invalid'
    });
    const restored = await invoke('fs:quarantine:restore', item.id);
    expect(restored.success).toBe(true);
    expect(await invoke('fs:quarantine:purge', '')).toBe(false);
  });

  it('quarantines batches and reports per-file results', async () => {
    const first = join(sourceDir, 'first.txt');
    const second = join(sourceDir, 'second.txt');
    await writeFile(first, '1');
    await writeFile(second, '2');

    expect(await invoke('fs:quarantineMany', null)).toEqual([]);
    const results = await invoke('fs:quarantineMany', [
      first,
      join(userData, 'blocked.txt'),
      42,
      join(sourceDir, 'missing.txt'),
      second
    ]);
    expect(results).toEqual([
      { path: first, ok: true, id: expect.any(String) },
      { path: join(userData, 'blocked.txt'), ok: false },
      { path: '42', ok: false },
      { path: join(sourceDir, 'missing.txt'), ok: false },
      { path: second, ok: true, id: expect.any(String) }
    ]);
  });

  it('purges expired quarantine entries through the maintenance helper', async () => {
    expect(await purgeExpiredQuarantine(join(userData, 'quarantine'))).toEqual([]);
  });

  it('rejects protected source paths and tampered restore targets', async () => {
    const blocked = process.platform === 'win32' ? 'C:/Windows/System32/win.ini' : '/etc/hosts';
    expect(await invoke('fs:quarantine', blocked)).toBeNull();

    const file = join(sourceDir, 'tampered.txt');
    await writeFile(file, 'x');
    const item = await invoke('fs:quarantine', file);
    expect(item).toBeTruthy();
    const manifestFile = join(userData, 'quarantine', 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestFile, 'utf-8'));
    manifest.items[0].originalPath = join(userData, 'escape.txt');
    await writeFile(manifestFile, JSON.stringify(manifest));
    expect(await invoke('fs:quarantine:restore', item.id)).toEqual({
      success: false,
      error: 'blocked'
    });
  });

  it('returns safe fallbacks when operations fail', async () => {
    expect(await invoke('fs:quarantine', join(sourceDir, 'missing.txt'))).toBeNull();
    await mkdir(join(userData, 'quarantine'), { recursive: true });
    await writeFile(join(userData, 'quarantine', 'manifest.json'), '{bad');
    expect(await invoke('fs:quarantine:list')).toEqual([]);
    expect(await invoke('fs:quarantine:purge', 'unknown')).toBe(false);
  });
  it('reads and clamps the configured retention days', async () => {
    const responses: Array<unknown> = [
      undefined,
      { get: () => ({ quarantineRetentionDays: 'bad' }) },
      { get: () => ({ quarantineRetentionDays: 999 }) },
      { get: () => ({ quarantineRetentionDays: 0 }) },
      { get: () => ({}) }
    ];
    for (const response of responses) {
      state.getStore.mockResolvedValueOnce(response);
      expect(await invoke('fs:quarantine:list')).toEqual([]);
    }
    state.getStore.mockRejectedValueOnce(new Error('store fail'));
    expect(await invoke('fs:quarantine:list')).toEqual([]);
  });
});
