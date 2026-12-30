import { app } from 'electron';
import { join } from 'path';
import { handleIpc } from '../ipc/typed-handle';
import { logger } from '../../shared/logger';
import type { QuarantineBatchEntry, QuarantineItem } from '../../shared/types/quarantine';
import { isSafeAbsolutePath } from '../utils/validate';
import { isDangerousPathDeep, type PathGuardOptions } from '../utils/path-guard';
import { listQuarantine, purgeQuarantine, quarantineFile, restoreQuarantine } from './quarantine';
import { quarantineRetentionMs } from './quarantine-retention';

const MAX_QUARANTINE_BATCH = 500;

function quarantineRoot(): string {
  return join(app.getPath('userData'), 'quarantine');
}

function guardOptions(): PathGuardOptions {
  return {
    extraRoots: [app.getPath('home'), app.getPath('appData'), app.getPath('userData')],
    appDataRoot: app.getPath('userData')
  };
}

async function quarantineOne(filePath: string): Promise<QuarantineItem | null> {
  if (!isSafeAbsolutePath(filePath) || (await isDangerousPathDeep(filePath, guardOptions()))) {
    return null;
  }
  try {
    return await quarantineFile(quarantineRoot(), filePath);
  } catch (e) {
    logger.warn('quarantine', `quarantine failed for ${filePath}`, e);
    return null;
  }
}

export function registerQuarantineHandlers(): void {
  handleIpc('fs:quarantine', async (_event, filePath: string) => quarantineOne(filePath));

  handleIpc('fs:quarantineMany', async (_event, paths: string[]) => {
    if (!Array.isArray(paths)) return [];
    const results: QuarantineBatchEntry[] = [];
    for (const raw of paths.slice(0, MAX_QUARANTINE_BATCH)) {
      if (typeof raw !== 'string') {
        results.push({ path: String(raw), ok: false });
        continue;
      }
      const item = await quarantineOne(raw);
      results.push(item ? { path: raw, ok: true, id: item.id } : { path: raw, ok: false });
    }
    return results;
  });

  handleIpc('fs:quarantine:list', async () =>
    listQuarantine(quarantineRoot(), await quarantineRetentionMs())
  );

  handleIpc('fs:quarantine:restore', async (_event, id: string) => {
    if (typeof id !== 'string' || !id) return { success: false, error: 'invalid' };
    return restoreQuarantine(quarantineRoot(), id, guardOptions());
  });

  handleIpc('fs:quarantine:purge', async (_event, id: string) => {
    if (typeof id !== 'string' || !id) return false;
    return purgeQuarantine(quarantineRoot(), id);
  });
}
