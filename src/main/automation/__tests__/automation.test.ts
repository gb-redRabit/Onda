import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  deleteAutomationRule,
  loadAutomationRules,
  runAutomationRule,
  saveAutomationRule
} from '../automation';
import type { AutomationRule } from '../../../shared/types/automation';
import { listQuarantine } from '../../fs/quarantine';

let dir = '';
let source = '';
let target = '';
let rulesFile = '';
let quarantineRoot = '';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'onda-auto-'));
  source = join(dir, 'source');
  target = join(dir, 'target');
  quarantineRoot = join(dir, 'quarantine');
  rulesFile = join(dir, 'rules.json');
  await mkdir(source, { recursive: true });
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function rule(overrides: Partial<AutomationRule> = {}): AutomationRule {
  return {
    id: 'r1',
    name: 'Move mp3',
    enabled: true,
    trigger: 'manual',
    sourceFolder: source,
    extensions: ['mp3'],
    action: 'move',
    targetFolder: target,
    ...overrides
  };
}

describe('automation store', () => {
  it('returns empty rules for missing or invalid files', async () => {
    expect(await loadAutomationRules(rulesFile)).toEqual([]);
    await writeFile(rulesFile, '{broken');
    expect(await loadAutomationRules(rulesFile)).toEqual([]);
    await writeFile(rulesFile, JSON.stringify([{ bad: true }]));
    expect(await loadAutomationRules(rulesFile)).toEqual([]);
    const base = rule({ targetFolder: 'C:/out' });
    await writeFile(
      rulesFile,
      JSON.stringify({
        rules: [
          null,
          'x',
          { ...base, id: 1 },
          { ...base, name: 1 },
          { ...base, enabled: 'yes' },
          { ...base, trigger: 'x' },
          { ...base, sourceFolder: 1 },
          { ...base, extensions: 'x' },
          { ...base, extensions: [1] },
          { ...base, action: 'x' },
          { ...base, targetFolder: 1 },
          base
        ]
      })
    );
    expect(await loadAutomationRules(rulesFile)).toHaveLength(1);
    await writeFile(rulesFile, JSON.stringify({ rules: 'not-an-array' }));
    expect(await loadAutomationRules(rulesFile)).toEqual([]);
    await writeFile(rulesFile, JSON.stringify({ rules: [rule()] }));
    expect(await loadAutomationRules(rulesFile)).toHaveLength(1);
  });

  it('updates one rule without disturbing others', async () => {
    await saveAutomationRule(rulesFile, rule({ id: 'r1', name: 'First' }));
    await saveAutomationRule(rulesFile, rule({ id: 'r2', name: 'Second' }));
    const updated = await saveAutomationRule(rulesFile, rule({ id: 'r1', name: 'Updated' }));
    expect(updated).toHaveLength(2);
    expect(updated.find((entry) => entry.id === 'r1')?.name).toBe('Updated');
    expect(updated.find((entry) => entry.id === 'r2')?.name).toBe('Second');
  });

  it('saves, sanitizes, updates and deletes rules', async () => {
    const created = await saveAutomationRule(
      rulesFile,
      rule({ id: '', name: '', extensions: [' .MP3 ', '', ' flac'], trigger: 'weird' as never })
    );
    expect(created).toHaveLength(1);
    expect(created[0].id).toMatch(/^rule_/);
    expect(created[0].name).toBe(created[0].id);
    expect(created[0].extensions).toEqual(['mp3', 'flac']);
    expect(created[0].trigger).toBe('manual');

    const updated = await saveAutomationRule(rulesFile, {
      ...created[0],
      name: 'Updated',
      action: 'quarantine',
      targetFolder: ''
    });
    expect(updated[0]).toMatchObject({ name: 'Updated', action: 'quarantine' });
    expect(updated[0].targetFolder).toBeUndefined();

    const daily = await saveAutomationRule(rulesFile, {
      ...created[0],
      trigger: 'daily',
      action: 'move'
    });
    expect(daily[0].trigger).toBe('daily');

    const missing = await deleteAutomationRule(rulesFile, 'nope');
    expect(missing).toHaveLength(1);
    expect(await deleteAutomationRule(rulesFile, created[0].id)).toEqual([]);
  });

  it('serializes concurrent saves without losing rules', async () => {
    const base = rule();
    await Promise.all([
      saveAutomationRule(rulesFile, { ...base, id: 'a' }),
      saveAutomationRule(rulesFile, { ...base, id: 'b' })
    ]);
    expect((await loadAutomationRules(rulesFile)).map((entry) => entry.id).sort()).toEqual([
      'a',
      'b'
    ]);
  });
});

describe('automation runner', () => {
  it('rejects relative source and target folders', async () => {
    expect(
      (await runAutomationRule(rule({ sourceFolder: 'relative' }), quarantineRoot)).errors
    ).toEqual(['Invalid source folder']);
    expect(
      (await runAutomationRule(rule({ targetFolder: 'relative' }), quarantineRoot)).errors
    ).toEqual(['Invalid target folder']);
    expect(
      (await runAutomationRule(rule({ targetFolder: undefined }), quarantineRoot)).errors
    ).toEqual(['Invalid target folder']);
  });

  it('rejects blocked folders and moving into the source directory', async () => {
    expect(
      (await runAutomationRule(rule(), quarantineRoot, { extraRoots: [source] })).errors
    ).toEqual(['Invalid source folder']);
    expect(
      (await runAutomationRule(rule(), quarantineRoot, { extraRoots: [target] })).errors
    ).toEqual(['Invalid target folder']);
    expect(
      (await runAutomationRule(rule({ targetFolder: source }), quarantineRoot)).errors
    ).toEqual(['Invalid target folder']);
  });

  it('moves matching files, skips directories and avoids name collisions', async () => {
    await writeFile(join(source, 'a.mp3'), 'audio');
    await writeFile(join(source, 'b.txt'), 'text');
    await mkdir(join(source, 'nested'));
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'a.mp3'), 'existing');

    const result = await runAutomationRule(rule(), quarantineRoot);

    expect(result).toMatchObject({ matched: 1, moved: 1, failed: 0 });
    expect(await readFile(join(target, 'a (1).mp3'), 'utf-8')).toBe('audio');
    expect(await readFile(join(source, 'b.txt'), 'utf-8')).toBe('text');
  });

  it('moves all files when extensions are empty', async () => {
    await writeFile(join(source, 'one.bin'), '1');
    const result = await runAutomationRule(rule({ extensions: [] }), quarantineRoot);
    expect(result.moved).toBe(1);
  });

  it('quarantines matching files', async () => {
    await writeFile(join(source, 'a.mp3'), 'audio');
    const result = await runAutomationRule(rule({ action: 'quarantine' }), quarantineRoot);
    expect(result.moved).toBe(1);
    expect(await listQuarantine(quarantineRoot).then((items) => items.map((i) => i.name))).toEqual([
      'a.mp3'
    ]);
  });

  it('reports readdir and per-file failures without throwing', async () => {
    const missing = await runAutomationRule(
      rule({ sourceFolder: join(dir, 'missing') }),
      quarantineRoot
    );
    expect(missing.errors).toHaveLength(1);

    await writeFile(join(source, 'a.mp3'), 'audio');
    const targetFile = join(dir, 'not-a-dir');
    await writeFile(targetFile, 'x');
    const failed = await runAutomationRule(rule({ targetFolder: targetFile }), quarantineRoot);
    expect(failed.failed).toBe(1);
    expect(failed.errors).toHaveLength(1);
  });
});
