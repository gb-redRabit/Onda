import { access, mkdir, readFile, readdir } from 'fs/promises';
import { basename, extname, join } from 'path';
import type { AutomationRule, AutomationRunResult } from '../../shared/types/automation';
import { createWriteLock, writeJsonAtomic } from '../utils/write-queue';
import { moveFile } from '../utils/move-file';
import { isDangerousPathDeep, type PathGuardOptions } from '../utils/path-guard';
import { quarantineFile } from '../fs/quarantine';

const rulesLock = createWriteLock();

async function loadRaw(file: string): Promise<AutomationRule[]> {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf-8')) as { rules?: unknown } | unknown[];
    const raw = Array.isArray(parsed) ? parsed : parsed?.rules;
    if (!Array.isArray(raw)) return [];
    return raw.filter(isAutomationRule);
  } catch {
    return [];
  }
}

function isAutomationRule(value: unknown): value is AutomationRule {
  if (!value || typeof value !== 'object') return false;
  const rule = value as Partial<AutomationRule>;
  return (
    typeof rule.id === 'string' &&
    typeof rule.name === 'string' &&
    typeof rule.enabled === 'boolean' &&
    (rule.trigger === 'manual' || rule.trigger === 'daily') &&
    typeof rule.sourceFolder === 'string' &&
    Array.isArray(rule.extensions) &&
    rule.extensions.every((ext) => typeof ext === 'string') &&
    (rule.action === 'move' || rule.action === 'quarantine') &&
    (rule.targetFolder === undefined || typeof rule.targetFolder === 'string')
  );
}

export async function loadAutomationRules(file: string): Promise<AutomationRule[]> {
  return loadRaw(file);
}

async function saveRules(file: string, rules: AutomationRule[]): Promise<void> {
  await writeJsonAtomic(file, { version: 1, rules });
}

export function saveAutomationRule(file: string, rule: AutomationRule): Promise<AutomationRule[]> {
  return rulesLock(async () => {
    const cleanId = rule.id || `rule_${Date.now().toString(36)}`;
    const clean: AutomationRule = {
      id: cleanId,
      name: rule.name.trim() || cleanId,
      enabled: rule.enabled === true,
      trigger: rule.trigger === 'daily' ? 'daily' : 'manual',
      sourceFolder: rule.sourceFolder.trim(),
      extensions: rule.extensions
        .map((ext) => ext.trim().toLowerCase().replace(/^\./, ''))
        .filter((ext) => ext.length > 0),
      action: rule.action === 'quarantine' ? 'quarantine' : 'move',
      ...(rule.targetFolder ? { targetFolder: rule.targetFolder.trim() } : {})
    };
    const current = await loadRaw(file);
    const next = current.some((entry) => entry.id === clean.id)
      ? current.map((entry) => (entry.id === clean.id ? clean : entry))
      : [...current, clean];
    await saveRules(file, next);
    return next;
  });
}

export function deleteAutomationRule(file: string, id: string): Promise<AutomationRule[]> {
  return rulesLock(async () => {
    const current = await loadRaw(file);
    const next = current.filter((rule) => rule.id !== id);
    if (next.length !== current.length) await saveRules(file, next);
    return next;
  });
}

async function uniqueMoveTarget(directory: string, name: string): Promise<string> {
  const ext = extname(name);
  const base = basename(name, ext);
  let candidate = join(directory, name);
  let counter = 1;
  while (
    await access(candidate).then(
      () => true,
      () => false
    )
  ) {
    candidate = join(directory, `${base} (${counter})${ext}`);
    counter++;
  }
  return candidate;
}

function sameDirectory(a: string, b: string): boolean {
  const normalize = (value: string) => value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return normalize(a) === normalize(b);
}

export async function runAutomationRule(
  rule: AutomationRule,
  quarantineRoot: string,
  pathOptions: PathGuardOptions = {}
): Promise<AutomationRunResult> {
  const result: AutomationRunResult = { matched: 0, moved: 0, failed: 0, errors: [] };
  if (await isDangerousPathDeep(rule.sourceFolder, pathOptions)) {
    result.errors.push('Invalid source folder');
    return result;
  }
  if (rule.action === 'move') {
    const targetFolder = rule.targetFolder;
    if (
      !targetFolder ||
      (await isDangerousPathDeep(targetFolder, pathOptions)) ||
      sameDirectory(rule.sourceFolder, targetFolder)
    ) {
      result.errors.push('Invalid target folder');
      return result;
    }
  }
  try {
    const entries = await readdir(rule.sourceFolder, { withFileTypes: true });
    const exts = new Set(rule.extensions.map((ext) => ext.toLowerCase().replace(/^\./, '')));
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = extname(entry.name).slice(1).toLowerCase();
      if (exts.size > 0 && !exts.has(ext)) continue;
      const source = join(rule.sourceFolder, entry.name);
      result.matched++;
      try {
        if (rule.action === 'quarantine') {
          await quarantineFile(quarantineRoot, source, pathOptions);
        } else {
          const targetDir = rule.targetFolder!;
          await mkdir(targetDir, { recursive: true });
          const destination = await uniqueMoveTarget(targetDir, entry.name);
          await moveFile(source, destination);
        }
        result.moved++;
      } catch (e) {
        result.failed++;
        result.errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  } catch (e) {
    result.errors.push(e instanceof Error ? e.message : String(e));
  }
  return result;
}
