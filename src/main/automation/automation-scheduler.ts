import { readFile } from 'fs/promises';
import { logger } from '../../shared/logger';
import { writeJsonAtomic } from '../utils/write-queue';
import type { PathGuardOptions } from '../utils/path-guard';
import { loadAutomationRules, runAutomationRule } from './automation';
import type { AutomationRunResult } from '../../shared/types/automation';

const DAY_MS = 24 * 60 * 60 * 1000;

interface SchedulerState {
  lastRuns: Record<string, number>;
}

async function readState(file: string): Promise<SchedulerState> {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf-8')) as Partial<SchedulerState> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.lastRuns) return { lastRuns: {} };
    const lastRuns: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed.lastRuns)) {
      if (typeof value === 'number' && Number.isFinite(value)) lastRuns[id] = value;
    }
    return { lastRuns };
  } catch {
    return { lastRuns: {} };
  }
}

async function writeState(file: string, state: SchedulerState): Promise<void> {
  await writeJsonAtomic(file, { version: 1, lastRuns: state.lastRuns });
}

/** Runs enabled daily rules whose last run is at least 24h old. */
export async function runDueDailyRules(
  rulesFile: string,
  stateFile: string,
  quarantineRoot: string,
  now: number = Date.now(),
  pathOptions: PathGuardOptions = {}
): Promise<AutomationRunResult> {
  const total: AutomationRunResult = { matched: 0, moved: 0, failed: 0, errors: [] };
  const rules = (await loadAutomationRules(rulesFile)).filter(
    (rule) => rule.enabled && rule.trigger === 'daily'
  );
  if (rules.length === 0) return total;
  const state = await readState(stateFile);
  let changed = false;
  for (const rule of rules) {
    const last = state.lastRuns[rule.id] ?? 0;
    if (now - last < DAY_MS) continue;
    const result = await runAutomationRule(rule, quarantineRoot, pathOptions);
    total.matched += result.matched;
    total.moved += result.moved;
    total.failed += result.failed;
    total.errors.push(...result.errors);
    state.lastRuns[rule.id] = now;
    changed = true;
  }
  const activeIds = new Set(rules.map((rule) => rule.id));
  for (const id of Object.keys(state.lastRuns)) {
    if (!activeIds.has(id)) {
      delete state.lastRuns[id];
      changed = true;
    }
  }
  if (changed) await writeState(stateFile, state);
  return total;
}

export interface AutomationSchedulerOptions {
  rulesFile: string;
  stateFile: string;
  quarantineRoot: string;
  intervalMs?: number;
  initialDelayMs?: number;
  pathOptions?: PathGuardOptions;
  maintenance?: () => Promise<unknown>;
}

/** Starts the background daily-rule scheduler; returns a stop function. */
export function startAutomationScheduler(options: AutomationSchedulerOptions): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const tick = async (): Promise<void> => {
    if (stopped) return;
    try {
      await runDueDailyRules(
        options.rulesFile,
        options.stateFile,
        options.quarantineRoot,
        Date.now(),
        options.pathOptions
      );
    } catch (e) {
      logger.warn('automation', 'scheduler tick failed', e);
    }
    try {
      await options.maintenance?.();
    } catch (e) {
      logger.warn('automation', 'maintenance failed', e);
    }
    if (stopped) return;
    timer = setTimeout(() => void tick(), options.intervalMs ?? 60 * 60 * 1000);
    timer.unref?.();
  };
  timer = setTimeout(() => void tick(), options.initialDelayMs ?? 15_000);
  timer.unref?.();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  };
}
