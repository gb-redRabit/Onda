export type AutomationTrigger = 'manual' | 'daily';

export type AutomationAction = 'move' | 'quarantine';

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  sourceFolder: string;
  /** Lowercase extensions without dot; empty means all files. */
  extensions: string[];
  action: AutomationAction;
  /** Required for `move`; unused for `quarantine`. */
  targetFolder?: string;
}

export interface AutomationRunResult {
  matched: number;
  moved: number;
  failed: number;
  errors: string[];
}
