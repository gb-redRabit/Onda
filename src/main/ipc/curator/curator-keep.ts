import { readFile } from 'fs/promises';
import type { CuratorKeepKind, CuratorKeepRule } from '../../../shared/types/curator';
import { createWriteLock, writeJsonAtomic } from '../../utils/write-queue';

const KINDS: CuratorKeepKind[] = ['path', 'folder', 'album', 'artist'];
const keepLock = createWriteLock();

export function isCuratorKeepKind(value: unknown): value is CuratorKeepKind {
  return typeof value === 'string' && KINDS.includes(value as CuratorKeepKind);
}

export async function loadKeepRules(file: string): Promise<CuratorKeepRule[]> {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf-8')) as { rules?: unknown } | unknown[];
    const raw = Array.isArray(parsed) ? parsed : parsed?.rules;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (entry): entry is CuratorKeepRule =>
          !!entry &&
          typeof entry === 'object' &&
          isCuratorKeepKind((entry as { kind?: unknown }).kind) &&
          typeof (entry as { value?: unknown }).value === 'string' &&
          typeof (entry as { addedAt?: unknown }).addedAt === 'number' &&
          (entry as { value: string }).value.trim().length > 0
      )
      .map((entry) => ({ ...entry, value: entry.value.trim() }));
  } catch {
    return [];
  }
}

async function saveKeepRules(file: string, rules: CuratorKeepRule[]): Promise<void> {
  await writeJsonAtomic(file, { version: 1, rules });
}

export function addKeepRule(
  file: string,
  kind: CuratorKeepKind,
  rawValue: string
): Promise<CuratorKeepRule[]> {
  return keepLock(async () => {
    const value = rawValue.trim();
    const current = await loadKeepRules(file);
    if (!value) return current;
    if (
      current.some((rule) => rule.kind === kind && rule.value.toLowerCase() === value.toLowerCase())
    ) {
      return current;
    }
    const next = [...current, { kind, value, addedAt: Date.now() }];
    await saveKeepRules(file, next);
    return next;
  });
}

export function removeKeepRule(
  file: string,
  kind: CuratorKeepKind,
  rawValue: string
): Promise<CuratorKeepRule[]> {
  return keepLock(async () => {
    const value = rawValue.trim().toLowerCase();
    const current = await loadKeepRules(file);
    const next = current.filter(
      (rule) => !(rule.kind === kind && rule.value.toLowerCase() === value)
    );
    if (next.length !== current.length) await saveKeepRules(file, next);
    return next;
  });
}
