import { realpath } from 'fs/promises';
import { basename, join } from 'path';
import { isSafeAbsolutePath } from './validate';
import {
  isPersistencePath,
  isProtectedDestructivePath,
  isSensitivePath,
  isSystemTempPath,
  isWithinRoot,
  parentOf
} from '../path-policy';

export interface PathGuardOptions {
  /** Extra exact roots that destructive operations must not target (home, appData, ...). */
  extraRoots?: readonly string[];
  /** Application userData directory; nothing inside it may be touched through renderer IPC. */
  appDataRoot?: string | null;
}

/** Returns true for protected, sensitive or persistence paths that IPC must never mutate. */
export function isDangerousPath(target: string, options: PathGuardOptions = {}): boolean {
  if (
    isProtectedDestructivePath(target, process.platform, options.extraRoots ?? []) ||
    (isSensitivePath(target) && !isSystemTempPath(target)) ||
    isPersistencePath(target)
  ) {
    return true;
  }
  return !!options.appDataRoot && isWithinRoot(target, options.appDataRoot);
}

/** Resolves symlinks in the target, or in its nearest resolvable parent for new paths. */
export async function resolvePathForPolicy(target: string): Promise<string> {
  try {
    return await realpath(target);
  } catch {
    const parent = parentOf(target);
    if (!parent) return target;
    try {
      return join(await realpath(parent), basename(target));
    } catch {
      return target;
    }
  }
}

/** Validates both the raw path and its symlink-resolved form against the shared path policy. */
export async function isDangerousPathDeep(
  target: string,
  options: PathGuardOptions = {}
): Promise<boolean> {
  if (!isSafeAbsolutePath(target)) return true;
  if (isDangerousPath(target, options)) return true;
  const resolved = await resolvePathForPolicy(target);
  return resolved !== target && isDangerousPath(resolved, options);
}
