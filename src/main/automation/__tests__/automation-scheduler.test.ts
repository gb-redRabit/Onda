import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { logger } from '../../../shared/logger';
import { runDueDailyRules, startAutomationScheduler } from '../automation-scheduler';
import { saveAutomationRule } from '../automation';
import type { AutomationRule } from '../../../shared/types/automation';

let dir = '';
let source = '';
let target = '';
let rulesFile = '';
let stateFile = '';
let quarantineRoot = '';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'onda-sched-'));
  source = join(dir, 'source');
  target = join(dir, 'target');
  rulesFile = join(dir, 'rules.json');
  stateFile = join(dir, 'state.json');
  quarantineRoot = join(dir, 'quarantine');
  await mkdir(source, { recursive: true });
});

afterEach(async () => {
  vi.useRealTimers();
  await rm(dir, { recursive: true, force: true });
});

const dailyRule = (id: string, overrides: Partial<AutomationRule> = {}): AutomationRule => ({
  id,
  name: id,
  enabled: true,
  trigger: 'daily',
  sourceFolder: source,
  extensions: ['txt'],
  action: 'move',
  targetFolder: target,
  ...overrides
});

describe('automation scheduler', () => {
  it('runs due daily rules once per day and skips manual or disabled rules', async () => {
    await saveAutomationRule(rulesFile, dailyRule('daily'));
    await saveAutomationRule(rulesFile, dailyRule('manual', { trigger: 'manual' }));
    await saveAutomationRule(rulesFile, dailyRule('disabled', { enabled: false }));
    await writeFile(join(source, 'a.txt'), 'x');

    const now = Date.now();
    const first = await runDueDailyRules(rulesFile, stateFile, quarantineRoot, now);
    expect(first.moved).toBe(1);

    await writeFile(join(source, 'b.txt'), 'y');
    const second = await runDueDailyRules(rulesFile, stateFile, quarantineRoot, now + 1000);
    expect(second.moved).toBe(0);

    const nextDay = await runDueDailyRules(
      rulesFile,
      stateFile,
      quarantineRoot,
      now + 25 * 60 * 60 * 1000
    );
    expect(nextDay.moved).toBe(1);
  });

  it('returns early without daily rules and normalizes stored state', async () => {
    const empty = await runDueDailyRules(rulesFile, stateFile, quarantineRoot, 1000);
    expect(empty).toEqual({ matched: 0, moved: 0, failed: 0, errors: [] });

    await saveAutomationRule(rulesFile, dailyRule('daily'));
    await writeFile(stateFile, '{broken');
    expect((await runDueDailyRules(rulesFile, stateFile, quarantineRoot, 1000)).moved).toBe(0);

    const day = 24 * 60 * 60 * 1000;
    await writeFile(stateFile, JSON.stringify({ lastRuns: { daily: 'bad', other: 5 } }));
    await writeFile(join(source, 'c.txt'), 'z');
    const result = await runDueDailyRules(rulesFile, stateFile, quarantineRoot, 2 * day);
    expect(result.moved).toBe(1);
    const pruned = JSON.parse(await readFile(stateFile, 'utf-8'));
    expect(Object.keys(pruned.lastRuns)).toEqual(['daily']);
    await writeFile(stateFile, JSON.stringify(null));
    await writeFile(join(source, 'd.txt'), 'w');
    expect((await runDueDailyRules(rulesFile, stateFile, quarantineRoot, 5 * day)).moved).toBe(1);
  });

  it('ticks on the configured schedule and stops cleanly', async () => {
    vi.useFakeTimers();
    const stop1 = startAutomationScheduler({
      rulesFile,
      stateFile,
      quarantineRoot,
      initialDelayMs: 10,
      intervalMs: 20
    });
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(20);
    stop1();
    stop1();

    const stop2 = startAutomationScheduler({
      rulesFile,
      stateFile,
      quarantineRoot,
      initialDelayMs: 1000
    });
    stop2();
    await vi.advanceTimersByTimeAsync(2000);
  });

  it('runs maintenance on ticks and logs its failures', async () => {
    const maintenance = vi.fn().mockRejectedValue(new Error('maint'));
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const stop = startAutomationScheduler({
      rulesFile,
      stateFile,
      quarantineRoot,
      initialDelayMs: 1,
      maintenance
    });
    await vi.waitFor(() => expect(maintenance).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(warn).toHaveBeenCalledWith('automation', 'maintenance failed', expect.any(Error))
    );
    stop();
    warn.mockRestore();
  });

  it('logs scheduler tick failures without throwing', async () => {
    await saveAutomationRule(rulesFile, dailyRule('daily'));
    const stateDir = join(dir, 'state-dir');
    await mkdir(stateDir);
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const stop = startAutomationScheduler({
      rulesFile,
      stateFile: stateDir,
      quarantineRoot,
      initialDelayMs: 1
    });
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    stop();
    warn.mockRestore();
  });
});
