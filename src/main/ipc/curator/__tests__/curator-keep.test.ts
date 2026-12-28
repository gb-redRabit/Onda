import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { addKeepRule, isCuratorKeepKind, loadKeepRules, removeKeepRule } from '../curator-keep';

let dir = '';
let file = '';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'onda-keep-'));
  file = join(dir, 'curator-keep.json');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('curator keep store', () => {
  it('validates kinds', () => {
    expect(isCuratorKeepKind('path')).toBe(true);
    expect(isCuratorKeepKind('folder')).toBe(true);
    expect(isCuratorKeepKind('bad')).toBe(false);
    expect(isCuratorKeepKind(null)).toBe(false);
  });

  it('loads empty and malformed files safely', async () => {
    expect(await loadKeepRules(file)).toEqual([]);
    await writeFile(file, '{broken');
    expect(await loadKeepRules(file)).toEqual([]);
    await writeFile(
      file,
      JSON.stringify({ rules: [{ kind: 'path', value: ' x ', addedAt: 1 }, { bad: true }] })
    );
    expect(await loadKeepRules(file)).toEqual([{ kind: 'path', value: 'x', addedAt: 1 }]);
    await writeFile(file, JSON.stringify({ nope: true }));
    expect(await loadKeepRules(file)).toEqual([]);
    await writeFile(file, JSON.stringify([{ kind: 'album', value: 'A', addedAt: 2 }]));
    expect(await loadKeepRules(file)).toHaveLength(1);
  });

  it('adds deduplicated rules and ignores empty values', async () => {
    expect(await addKeepRule(file, 'path', '   ')).toEqual([]);
    const first = await addKeepRule(file, 'path', ' C:/music/a.mp3 ');
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ kind: 'path', value: 'C:/music/a.mp3' });
    const same = await addKeepRule(file, 'path', 'c:/music/A.MP3');
    expect(same).toHaveLength(1);
    const saved = JSON.parse(await readFile(file, 'utf-8'));
    expect(saved.version).toBe(1);
  });

  it('removes matching rules case-insensitively and keeps others', async () => {
    await addKeepRule(file, 'album', 'Album');
    await addKeepRule(file, 'artist', 'Artist');
    const removed = await removeKeepRule(file, 'album', ' ALBUM ');
    expect(removed.map((rule) => rule.kind)).toEqual(['artist']);
    expect(await removeKeepRule(file, 'album', 'missing')).toHaveLength(1);
  });
});

describe('curator keep handlers', () => {
  it('registers list/add/remove with input validation', async () => {
    const handlers = new Map<string, (...args: any[]) => any>();
    const root = await mkdtemp(join(tmpdir(), 'onda-keep-h-'));
    vi.resetModules();
    vi.doMock('electron', () => ({
      app: { getPath: () => root },
      ipcMain: {
        handle: (channel: string, fn: (...args: any[]) => any) => handlers.set(channel, fn)
      }
    }));
    const mod = await import('../curator-keep-handlers');
    mod.registerCuratorKeepHandlers();
    const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
    try {
      expect(await call('curator:keep:list')).toEqual([]);
      expect(await call('curator:keep:add', { kind: 'bad', value: 'x' })).toEqual([]);
      expect(await call('curator:keep:add', null)).toEqual([]);
      const added = await call('curator:keep:add', { kind: 'path', value: 'C:/a.mp3' });
      expect(added).toHaveLength(1);
      expect(await call('curator:keep:remove', 'bad', 'x')).toHaveLength(1);
      expect(await call('curator:keep:remove', 'path', 'C:/a.mp3')).toEqual([]);
    } finally {
      vi.doUnmock('electron');
      await rm(root, { recursive: true, force: true });
    }
  });
});
