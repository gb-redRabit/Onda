import { app } from 'electron';
import { join } from 'path';
import { handleIpc } from '../typed-handle';
import { addKeepRule, isCuratorKeepKind, loadKeepRules, removeKeepRule } from './curator-keep';

function keepFile(): string {
  return join(app.getPath('userData'), 'curator-keep.json');
}

export function registerCuratorKeepHandlers(): void {
  handleIpc('curator:keep:list', async () => loadKeepRules(keepFile()));

  handleIpc('curator:keep:add', async (_event, rule) => {
    if (!rule || !isCuratorKeepKind(rule.kind) || typeof rule.value !== 'string') {
      return loadKeepRules(keepFile());
    }
    return addKeepRule(keepFile(), rule.kind, rule.value);
  });

  handleIpc('curator:keep:remove', async (_event, kind, value) => {
    if (!isCuratorKeepKind(kind) || typeof value !== 'string') return loadKeepRules(keepFile());
    return removeKeepRule(keepFile(), kind, value);
  });
}
