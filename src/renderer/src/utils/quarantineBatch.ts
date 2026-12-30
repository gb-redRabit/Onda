export interface QuarantineOutcome {
  path: string;
  ok: boolean;
  id?: string;
}

function isBatchOutcome(value: unknown, expectedLength: number): value is QuarantineOutcome[] {
  if (!Array.isArray(value) || value.length !== expectedLength) return false;
  return value.every((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const candidate = entry as Partial<QuarantineOutcome>;
    return typeof candidate.path === 'string' && typeof candidate.ok === 'boolean';
  });
}

async function quarantineSingle(path: string): Promise<{ ok: boolean; id?: string }> {
  const result = (await window.api?.invoke('fs:quarantine', path)) as
    { id?: string } | boolean | unknown[] | null | undefined;
  // Compatibility with older bridges/tests that only know fs:quarantine returning
  // an item or the bare fs:delete channel.
  if (result === undefined || typeof result === 'boolean' || Array.isArray(result)) {
    const ok = await window.api?.invoke('fs:delete', path);
    return { ok: ok === true };
  }
  return { ok: !!result, id: result?.id };
}

/**
 * Quarantines files using one batch IPC call; falls back to per-file calls for
 * older bridges or malformed responses. Never rejects for a single failed file.
 */
export async function quarantinePaths(paths: readonly string[]): Promise<QuarantineOutcome[]> {
  const list = [...paths];
  if (list.length === 0) return [];
  let batch: unknown;
  try {
    batch = await window.api?.invoke('fs:quarantineMany', list);
  } catch {
    batch = undefined;
  }
  if (isBatchOutcome(batch, list.length)) return batch;
  const settled = await Promise.allSettled(list.map((path) => quarantineSingle(path)));
  return list.map((path, index) => {
    const result = settled[index];
    return result.status === 'fulfilled' ? { path, ...result.value } : { path, ok: false };
  });
}
