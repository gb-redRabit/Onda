import { app } from 'electron';
import { join } from 'path';
import { handleIpc } from '../ipc/typed-handle';
import { logger } from '../../shared/logger';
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

let stopScheduler: (() => void) | null = null;

export function registerAutomationHandlers(): void {
  stopScheduler?.();
  stopScheduler = startAutomationScheduler({
    rulesFile: rulesFile(),
    stateFile: join(app.getPath('userData'), 'automation-state.json'),
    quarantineRoot: quarantineRoot()
  });
  handleIpc('automation:list', async () => loadAutomationRules(rulesFile()));

  handleIpc('automation:save', async (_event, rule) => {
    try {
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
    return runAutomationRule(rule, quarantineRoot());
  });
}
