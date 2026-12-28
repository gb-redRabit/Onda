import { app } from 'electron';
import { join } from 'path';
import { handleIpc } from '../ipc/typed-handle';
import { logger } from '../../shared/logger';
import { isSafeAbsolutePath } from '../utils/validate';
import { isProtectedAppDataPath } from '../utils/app-data';
import { getStore } from '../ipc/cover/cover-cache';
import { listQuarantine, purgeQuarantine, quarantineFile, restoreQuarantine } from './quarantine';

function quarantineRoot(): string {
  return join(app.getPath('userData'), 'quarantine');
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function retentionMs(): Promise<number> {
  try {
    const store = await getStore();
    const general = store.get('general') as { quarantineRetentionDays?: unknown } | undefined;
    const raw = general?.quarantineRetentionDays;
    const days = typeof raw === 'number' && Number.isFinite(raw) ? raw : 30;
    return Math.max(1, Math.min(365, Math.round(days))) * DAY_MS;
  } catch {
    return 30 * DAY_MS;
  }
}

export function registerQuarantineHandlers(): void {
  handleIpc('fs:quarantine', async (_event, filePath: string) => {
    if (!isSafeAbsolutePath(filePath) || isProtectedAppDataPath(filePath)) return null;
    try {
      return await quarantineFile(quarantineRoot(), filePath);
    } catch (e) {
      logger.warn('quarantine', `quarantine failed for ${filePath}`, e);
      return null;
    }
  });

  handleIpc('fs:quarantine:list', async () =>
    listQuarantine(quarantineRoot(), await retentionMs())
  );

  handleIpc('fs:quarantine:restore', async (_event, id: string) => {
    if (typeof id !== 'string' || !id) return { success: false, error: 'invalid' };
    return restoreQuarantine(quarantineRoot(), id);
  });

  handleIpc('fs:quarantine:purge', async (_event, id: string) => {
    if (typeof id !== 'string' || !id) return false;
    return purgeQuarantine(quarantineRoot(), id);
  });
}
