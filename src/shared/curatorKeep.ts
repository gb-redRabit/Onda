import type { CuratorKeepRule } from './types/curator';
import type { MediaFile } from './types/media';

function normalizePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function isInside(path: string, folder: string): boolean {
  const p = normalizePath(path);
  const f = normalizePath(folder);
  return p === f || p.startsWith(`${f}/`);
}

/** Checks whether a library file is protected by one of the keep rules. */
export function matchesCuratorKeepRule(rule: CuratorKeepRule, file: MediaFile): boolean {
  const value = rule.value.trim().toLowerCase();
  if (!value) return false;
  if (rule.kind === 'path') return normalizePath(file.path) === normalizePath(rule.value);
  if (rule.kind === 'folder') return isInside(file.path, rule.value);
  if (rule.kind === 'album') return (file.metadata?.album ?? '').toLowerCase() === value;
  return (file.metadata?.artist ?? '').toLowerCase() === value;
}

export function filterKeptFiles(
  files: readonly MediaFile[],
  rules: readonly CuratorKeepRule[]
): MediaFile[] {
  if (rules.length === 0) return [...files];
  return files.filter((file) => !rules.some((rule) => matchesCuratorKeepRule(rule, file)));
}

/** Parent directory of a path using either separator, or empty when none. */
export function parentFolderOf(path: string): string {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return index > 0 ? path.slice(0, index) : '';
}
