/** Wspólne helpery ścieżek dla strony Selekcji (Windows i POSIX). */

function normalized(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '');
}

/** True, gdy `path` leży w `root` lub jest mu równy. */
export function isUnder(path: string, root: string): boolean {
  const child = normalized(path);
  const base = normalized(root);
  return child === base || child.startsWith(`${base}/`);
}

/** True tylko dla ścieżki leżącej głębiej niż `root`. */
export function isStrictUnder(path: string, root: string): boolean {
  const child = normalized(path);
  const base = normalized(root);
  return child !== base && child.startsWith(`${base}/`);
}

/** True, gdy `path` leży w którymkolwiek z korzeni. */
export function isUnderAny(path: string, roots: readonly string[]): boolean {
  return roots.some((root) => isUnder(path, root));
}

/** Ostatni segment ścieżki albo cała ścieżka, gdy nie da się jej rozbić. */
export function folderLabel(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() || path;
}
