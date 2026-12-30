import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { listQuarantine, purgeQuarantine, quarantineFile, restoreQuarantine } from '../quarantine';

let root = '';
let sourceDir = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'onda-quarantine-root-'));
  sourceDir = await mkdtemp(join(tmpdir(), 'onda-quarantine-src-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(sourceDir, { recursive: true, force: true });
});

describe('quarantine store', () => {
  it('moves a file into quarantine and lists it newest first', async () => {
    const first = join(sourceDir, 'a.txt');
    const second = join(sourceDir, 'b.txt');
    await writeFile(first, 'alpha');
    await writeFile(second, 'beta');

    const item = await quarantineFile(root, first);
    const other = await quarantineFile(root, second);

    expect(item.originalPath).toBe(first);
    expect(item.name).toBe('a.txt');
    expect(item.size).toBe(5);
    const list = await listQuarantine(root);
    expect(list.map((entry) => entry.id)).toContain(item.id);
    expect(list.map((entry) => entry.id)).toContain(other.id);
    expect(list[0].quarantinedAt).toBeGreaterThanOrEqual(list[1].quarantinedAt);
    const stored = await readFile(join(root, 'files', item.id, item.name), 'utf-8');
    expect(stored).toBe('alpha');
  });

  it('rejects directories', async () => {
    await expect(quarantineFile(root, sourceDir)).rejects.toThrow('not a file');
  });

  it('rejects blocked source paths', async () => {
    await expect(quarantineFile(root, 'relative.txt')).rejects.toThrow('blocked path');
  });

  it('serializes concurrent quarantines without losing manifest entries', async () => {
    const names = ['a.txt', 'b.txt', 'c.txt', 'd.txt'];
    const files = names.map((name) => join(sourceDir, name));
    await Promise.all(files.map((file, index) => writeFile(file, String(index))));

    await Promise.all(files.map((file) => quarantineFile(root, file)));

    const list = await listQuarantine(root);
    expect(list).toHaveLength(names.length);
    expect(new Set(list.map((entry) => entry.name))).toEqual(new Set(names));
  });

  it('ignores malformed or unsafe manifest entries', async () => {
    const entry = {
      id: 'q_valid',
      originalPath: join(sourceDir, 'valid.txt'),
      name: 'valid.txt',
      size: 1,
      quarantinedAt: Date.now()
    };
    await mkdir(root, { recursive: true });
    await writeFile(
      join(root, 'manifest.json'),
      JSON.stringify({
        items: [
          null,
          'x',
          { ...entry, id: 1 },
          { ...entry, id: 'bad/id' },
          { ...entry, originalPath: 1 },
          { ...entry, originalPath: 'relative' },
          { ...entry, name: 1 },
          { ...entry, name: 'a/b' },
          { ...entry, name: '.' },
          { ...entry, name: '..' },
          { ...entry, size: '1' },
          { ...entry, quarantinedAt: '1' },
          entry
        ]
      })
    );
    expect(await listQuarantine(root)).toEqual([entry]);
  });

  it('restores a file to its original path and handles collisions', async () => {
    const file = join(sourceDir, 'track.txt');
    await writeFile(file, 'one');
    const item = await quarantineFile(root, file);
    await writeFile(file, 'two');

    const restored = await restoreQuarantine(root, item.id);
    expect(restored.success).toBe(true);
    expect(restored.path).toBe(join(sourceDir, 'track (1).txt'));
    expect(await readFile(restored.path!, 'utf-8')).toBe('one');
    expect(await readFile(file, 'utf-8')).toBe('two');

    const missing = await restoreQuarantine(root, 'nope');
    expect(missing).toEqual({ success: false, error: 'not-found' });
  });

  it('picks the next free restore name when several collisions exist', async () => {
    const file = join(sourceDir, 'song.txt');
    await writeFile(file, 'original');
    const item = await quarantineFile(root, file);
    await writeFile(file, 'one');
    await writeFile(join(sourceDir, 'song (1).txt'), 'two');

    const restored = await restoreQuarantine(root, item.id);
    expect(restored.success).toBe(true);
    expect(restored.path).toBe(join(sourceDir, 'song (2).txt'));
  });

  it('returns I/O errors when the stored copy is missing', async () => {
    const file = join(sourceDir, 'broken.txt');
    await writeFile(file, 'data');
    const item = await quarantineFile(root, file);
    await rm(join(root, 'files', item.id), { recursive: true, force: true });

    const result = await restoreQuarantine(root, item.id);
    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('refuses to restore into a blocked location', async () => {
    const file = join(sourceDir, 'blocked.txt');
    await writeFile(file, 'x');
    const item = await quarantineFile(root, file);

    const result = await restoreQuarantine(root, item.id, { appDataRoot: sourceDir });
    expect(result).toEqual({ success: false, error: 'blocked' });
    expect(await listQuarantine(root)).toHaveLength(1);
  });

  it('purges an entry and ignores unknown ids', async () => {
    const file = join(sourceDir, 'purge.txt');
    await writeFile(file, 'x');
    const item = await quarantineFile(root, file);

    expect(await purgeQuarantine(root, 'unknown')).toBe(false);
    expect(await purgeQuarantine(root, item.id)).toBe(true);
    expect(await listQuarantine(root)).toEqual([]);
  });

  it('cleans expired entries and tolerates malformed manifests', async () => {
    const file = join(sourceDir, 'old.txt');
    await writeFile(file, 'old');
    const item = await quarantineFile(root, file);
    const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf-8'));
    manifest.items[0].quarantinedAt = Date.now() - 100000;
    await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest));

    expect(await listQuarantine(root, 1000)).toEqual([]);

    await writeFile(join(root, 'manifest.json'), '{broken');
    expect(await listQuarantine(root)).toEqual([]);

    await writeFile(join(root, 'manifest.json'), JSON.stringify({ items: [{ bad: true }] }));
    expect(await listQuarantine(root)).toEqual([]);
    await writeFile(join(root, 'manifest.json'), JSON.stringify({ items: 'not-an-array' }));
    expect(await listQuarantine(root)).toEqual([]);
    await writeFile(
      join(root, 'manifest.json'),
      JSON.stringify({ items: [item, { ...item, id: 'fresh' }] })
    );
    expect(await listQuarantine(root, 100000)).toHaveLength(2);

    await writeFile(
      join(root, 'manifest.json'),
      JSON.stringify([{ ...item, quarantinedAt: Date.now() }])
    );
    expect(await listQuarantine(root)).toHaveLength(1);
  });

  it('creates nested root directories for restored files', async () => {
    const nested = join(sourceDir, 'nested', 'deeper', 'file.txt');
    await mkdir(join(sourceDir, 'nested', 'deeper'), { recursive: true });
    await writeFile(nested, 'nested');
    const item = await quarantineFile(root, nested);
    await rm(join(sourceDir, 'nested'), { recursive: true, force: true });

    const restored = await restoreQuarantine(root, item.id);
    expect(restored.success).toBe(true);
    expect(await readFile(nested, 'utf-8')).toBe('nested');
  });
});
