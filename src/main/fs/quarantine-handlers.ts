import { app } from 'electron';
import { join } from 'path';
import { handleIpc } from '../ipc/typed-handle';
import { logger } from '../../shared/logger';
import { isSafeAbsolutePath } from '../utils/validate';
import { isProtectedAppDataPath } from '../utils/app-data';
import { listQuarantine, purgeQuarantine, quarantineFile, restoreQuarantine } from './quarantine';

function quarantineRoot(): string {
  return join(app.getPath('userData'), 'quarantine');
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

  handleIpc('fs:quarantine:list', async () => listQuarantine(quarantineRoot()));

  handleIpc('fs:quarantine:restore', async (_event, id: string) => {
    if (typeof id !== 'string' || !id) return { success: false, error: 'invalid' };
    return restoreQuarantine(quarantineRoot(), id);
  });

  handleIpc('fs:quarantine:purge', async (_event, id: string) => {
    if (typeof id !== 'string' || !id) return false;
    return purgeQuarantine(quarantineRoot(), id);
  });
}
