import type { AutomationRule, AutomationRunResult } from '../automation';

export interface AutomationChannels {
  'automation:list': { args: []; result: AutomationRule[] };
  'automation:save': { args: [rule: AutomationRule]; result: AutomationRule[] };
  'automation:delete': { args: [id: string]; result: AutomationRule[] };
  'automation:run': { args: [id: string]; result: AutomationRunResult };
}
