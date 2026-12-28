import { access, copyFile, lstat, mkdir, readFile, rm, unlink, writeFile } from 'fs/promises';
import { basename, dirname, extname, join } from 'path';
import type { QuarantineItem, QuarantineRestoreResult } from '../../shared/types/quarantine';

export const QUARANTINE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function manifestPath(rootDir: string): string {
  return join(rootDir, 'manifest.json');
}

function filesDir(rootDir: string): string {
  return join(rootDir, 'files');
}

function itemDir(rootDir: string, id: string): string {
  return join(filesDir(rootDir), id);
}

async function readManifest(rootDir: string): Promise<QuarantineItem[]> {
  try {
    const raw = await readFile(manifestPath(rootDir), 'utf-8');
    const parsed = JSON.parse(raw) as { items?: unknown } | unknown[];
    const items = Array.isArray(parsed) ? parsed : parsed?.items;
    if (!Array.isArray(items)) return [];
    return items.filter(
      (item): item is QuarantineItem =>
        !!item &&
        typeof item.id === 'string' &&
        typeof item.originalPath === 'string' &&
        typeof item.name === 'string' &&
        typeof item.size === 'number' &&
        typeof item.quarantinedAt === 'number'
    );
  } catch {
    return [];
  }
}

async function writeManifest(rootDir: string, items: QuarantineItem[]): Promise<void> {
  await mkdir(rootDir, { recursive: true });
  await writeFile(manifestPath(rootDir), JSON.stringify({ version: 1, items }, null, 2), 'utf-8');
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

/** Moves a file into the application quarantine and returns its manifest item. */
export async function quarantineFile(rootDir: string, filePath: string): Promise<QuarantineItem> {
  const info = await lstat(filePath);
  if (info.isDirectory()) throw new Error('not a file');
  const name = basename(filePath);
  const id = `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const dir = itemDir(rootDir, id);
  await mkdir(dir, { recursive: true });
  const destination = join(dir, name);
  await copyFile(filePath, destination);
  await unlink(filePath);
  const item: QuarantineItem = {
    id,
    originalPath: filePath,
    name,
    size: info.size,
    quarantinedAt: Date.now()
  };
  const current = await readManifest(rootDir);
  await writeManifest(rootDir, [item, ...current]);
  return item;
}

/** Lists valid quarantine entries and removes expired items. */
export async function listQuarantine(
  rootDir: string,
  maxAgeMs: number = QUARANTINE_RETENTION_MS
): Promise<QuarantineItem[]> {
  const items = await readManifest(rootDir);
  const cutoff = Date.now() - maxAgeMs;
  const kept: QuarantineItem[] = [];
  for (const item of items) {
    if (item.quarantinedAt < cutoff) {
      await rm(itemDir(rootDir, item.id), { recursive: true, force: true });
    } else {
      kept.push(item);
    }
  }
  if (kept.length !== items.length) await writeManifest(rootDir, kept);
  return kept.sort((a, b) => b.quarantinedAt - a.quarantinedAt);
}

async function restoreDestination(originalPath: string): Promise<string> {
  if (!(await pathExists(originalPath))) return originalPath;
  const dir = dirname(originalPath);
  const ext = extname(originalPath);
  const base = basename(originalPath, ext);
  let counter = 1;
  while (true) {
    const candidate = join(dir, `${base} (${counter})${ext}`);
    if (!(await pathExists(candidate))) return candidate;
    counter++;
  }
}

/** Restores an item from quarantine; name collisions get a numeric suffix. */
export async function restoreQuarantine(
  rootDir: string,
  id: string
): Promise<QuarantineRestoreResult> {
  const items = await readManifest(rootDir);
  const item = items.find((entry) => entry.id === id);
  if (!item) return { success: false, error: 'not-found' };
  const source = join(itemDir(rootDir, id), item.name);
  try {
    const destination = await restoreDestination(item.originalPath);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
    await unlink(source);
    await rm(itemDir(rootDir, id), { recursive: true, force: true });
    await writeManifest(
      rootDir,
      items.filter((entry) => entry.id !== id)
    );
    return { success: true, path: destination };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

/** Permanently deletes one quarantine entry. */
export async function purgeQuarantine(rootDir: string, id: string): Promise<boolean> {
  const items = await readManifest(rootDir);
  if (!items.some((entry) => entry.id === id)) return false;
  await rm(itemDir(rootDir, id), { recursive: true, force: true });
  await writeManifest(
    rootDir,
    items.filter((entry) => entry.id !== id)
  );
  return true;
}
