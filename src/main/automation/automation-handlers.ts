import { app } from 'electron';
import { join } from 'path';
import { handleIpc } from '../ipc/typed-handle';
import { logger } from '../../shared/logger';
import { isDangerousPathDeep, type PathGuardOptions } from '../utils/path-guard';
import { purgeExpiredQuarantine } from '../fs/quarantine-retention';
import type { QuarantineItem } from '../../shared/types/quarantine';
import {
  deleteAutomationRule,
  loadAutomationRules,
  runAutomationRule,
  saveAutomationRule
} from './automation';
import type { AutomationRunResult } from '../../shared/types/automation';
import { startAutomationScheduler } from './automation-scheduler';

function rulesFile(): string {
  return join(app.getPath('userData'), 'automation-rules.json');
}

function quarantineRoot(): string {
  return join(app.getPath('userData'), 'quarantine');
}

function guardOptions(): PathGuardOptions {
  return {
    extraRoots: [app.getPath('home'), app.getPath('appData'), app.getPath('userData')],
    appDataRoot: app.getPath('userData')
  };
}

let stopScheduler: (() => void) | null = null;

/** Runs expired-quarantine cleanup; also invoked periodically by the scheduler. */
export function runQuarantineMaintenance(): Promise<QuarantineItem[]> {
  return purgeExpiredQuarantine(quarantineRoot());
}

export function registerAutomationHandlers(): void {
  stopScheduler?.();
  stopScheduler = startAutomationScheduler({
    rulesFile: rulesFile(),
    stateFile: join(app.getPath('userData'), 'automation-state.json'),
    quarantineRoot: quarantineRoot(),
    pathOptions: guardOptions(),
    maintenance: runQuarantineMaintenance
  });
  handleIpc('automation:list', async () => loadAutomationRules(rulesFile()));

  handleIpc('automation:save', async (_event, rule) => {
    try {
      if (!rule || typeof rule !== 'object' || typeof rule.sourceFolder !== 'string') {
        return loadAutomationRules(rulesFile());
      }
      const options = guardOptions();
      if (await isDangerousPathDeep(rule.sourceFolder, options)) {
        logger.warn('automation', 'save rejected invalid source folder');
        return loadAutomationRules(rulesFile());
      }
      if (
        rule.action !== 'quarantine' &&
        (typeof rule.targetFolder !== 'string' ||
          (await isDangerousPathDeep(rule.targetFolder, options)))
      ) {
        logger.warn('automation', 'save rejected invalid target folder');
        return loadAutomationRules(rulesFile());
      }
      return await saveAutomationRule(rulesFile(), rule);
    } catch (e) {
      logger.warn('automation', 'save failed', e);
      return loadAutomationRules(rulesFile());
    }
  });

  handleIpc('automation:delete', async (_event, id) => {
    if (typeof id !== 'string' || !id) return loadAutomationRules(rulesFile());
    return deleteAutomationRule(rulesFile(), id);
  });

  handleIpc('automation:run', async (_event, id): Promise<AutomationRunResult> => {
    const empty: AutomationRunResult = { matched: 0, moved: 0, failed: 0, errors: [] };
    if (typeof id !== 'string' || !id) return empty;
    const rule = (await loadAutomationRules(rulesFile())).find((entry) => entry.id === id);
    if (!rule) return { ...empty, errors: ['Rule not found'] };
    return runAutomationRule(rule, quarantineRoot(), guardOptions());
  });
}
