import { getStore } from '../ipc/cover/cover-cache';
import type { QuarantineItem } from '../../shared/types/quarantine';
import { listQuarantine } from './quarantine';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_QUARANTINE_RETENTION_DAYS = 30;

/** Reads the configured retention window (days, clamped to 1..365) in milliseconds. */
export async function quarantineRetentionMs(): Promise<number> {
  try {
    const store = await getStore();
    const general = store.get('general') as { quarantineRetentionDays?: unknown } | undefined;
    const raw = general?.quarantineRetentionDays;
    const days =
      typeof raw === 'number' && Number.isFinite(raw) ? raw : DEFAULT_QUARANTINE_RETENTION_DAYS;
    return Math.max(1, Math.min(365, Math.round(days))) * DAY_MS;
  } catch {
    return DEFAULT_QUARANTINE_RETENTION_DAYS * DAY_MS;
  }
}

/** Removes expired quarantine entries using the user's retention setting. */
export async function purgeExpiredQuarantine(rootDir: string): Promise<QuarantineItem[]> {
  return listQuarantine(rootDir, await quarantineRetentionMs());
}
