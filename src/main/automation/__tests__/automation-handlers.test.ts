import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

const state = vi.hoisted(() => ({
  userData: '',
  handlers: new Map<string, (...args: any[]) => any>()
}));

vi.mock('electron', () => ({
  app: { getPath: () => state.userData },
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => any) => {
      state.handlers.set(channel, handler);
    }
  }
}));

const { registerAutomationHandlers } = await import('../automation-handlers');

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
      targetFolder: join(userData, 'out')
    });
    expect(rules).toHaveLength(1);
    expect(await invoke('automation:list')).toHaveLength(1);
    await writeFile(join(source, 'a.txt'), 'x');
    const result = await invoke('automation:run', 'r1');
    expect(result.moved).toBe(1);
    expect(await invoke('automation:delete', 'r1')).toEqual([]);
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
