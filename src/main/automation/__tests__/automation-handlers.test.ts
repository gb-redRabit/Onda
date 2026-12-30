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

const { registerAutomationHandlers, runQuarantineMaintenance } =
  await import('../automation-handlers');

function invoke(channel: string, ...args: unknown[]) {
  const fn = state.handlers.get(channel);
  if (!fn) throw new Error(`missing ${channel}`);
  return fn({}, ...args);
}

let userData = '';
let source = '';

beforeEach(async () => {
  userData = await mkdtemp(join(tmpdir(), 'onda-auto-h-'));
  source = await mkdtemp(join(tmpdir(), 'onda-auto-src-'));
  state.userData = userData;
  state.handlers.clear();
  state.getStore.mockReset().mockResolvedValue({ get: () => ({ quarantineRetentionDays: 30 }) });
  registerAutomationHandlers();
});

afterEach(async () => {
  await rm(userData, { recursive: true, force: true });
  await rm(source, { recursive: true, force: true });
});

describe('automation handlers', () => {
  it('lists, saves, runs and deletes rules through IPC', async () => {
    const empty = await invoke('automation:run', '');
    expect(empty).toEqual({ matched: 0, moved: 0, failed: 0, errors: [] });
    expect(await invoke('automation:delete', '')).toEqual([]);
    const missing = await invoke('automation:run', 'missing');
    expect(missing.errors).toEqual(['Rule not found']);

    const rules = await invoke('automation:save', {
      id: 'r1',
      name: 'Move',
      enabled: true,
      trigger: 'manual',
      sourceFolder: source,
      extensions: ['txt'],
      action: 'move',
      targetFolder: join(source, 'out')
    });
    expect(rules).toHaveLength(1);
    expect(await invoke('automation:list')).toHaveLength(1);
    await writeFile(join(source, 'a.txt'), 'x');
    const result = await invoke('automation:run', 'r1');
    expect(result.moved).toBe(1);
    expect(await readFile(join(source, 'out', 'a.txt'), 'utf-8')).toBe('x');
    expect(await invoke('automation:delete', 'r1')).toEqual([]);
  });

  it('rejects malformed rules and blocked folders', async () => {
    const base = {
      id: 'r1',
      name: 'Move',
      enabled: true,
      trigger: 'manual' as const,
      sourceFolder: source,
      extensions: ['txt'],
      action: 'move' as const,
      targetFolder: join(source, 'out')
    };
    expect(await invoke('automation:save', null)).toEqual([]);
    expect(await invoke('automation:save', 'bad')).toEqual([]);
    expect(await invoke('automation:save', { sourceFolder: 1 })).toEqual([]);
    expect(await invoke('automation:save', { ...base, sourceFolder: userData })).toEqual([]);
    expect(
      await invoke('automation:save', { ...base, targetFolder: join(userData, 'out') })
    ).toEqual([]);
    expect(await invoke('automation:save', { ...base, targetFolder: undefined })).toEqual([]);

    const quarantineRule = { ...base, id: 'q1', action: 'quarantine' as const };
    const saved = await invoke('automation:save', quarantineRule);
    expect(saved).toHaveLength(1);

    await writeFile(
      join(userData, 'automation-rules.json'),
      JSON.stringify({
        version: 1,
        rules: [{ ...base, id: 'blocked', sourceFolder: userData }]
      })
    );
    const result = await invoke('automation:run', 'blocked');
    expect(result.errors).toEqual(['Invalid source folder']);
  });

  it('runs quarantine maintenance with the configured retention', async () => {
    expect(await runQuarantineMaintenance()).toEqual([]);
    expect(state.getStore).toHaveBeenCalled();
  });

  it('falls back when saving fails', async () => {
    await mkdir(join(userData, 'automation-rules.json'), { recursive: true });
    const result = await invoke('automation:save', {
      id: 'r1',
      name: 'Move',
      enabled: true,
      trigger: 'manual',
      sourceFolder: source,
      extensions: [],
      action: 'quarantine'
    });
    expect(result).toEqual([]);
  });
});
