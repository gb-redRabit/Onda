import { access, copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'fs/promises';
import { basename, dirname, extname, join } from 'path';
import type { AutomationRule, AutomationRunResult } from '../../shared/types/automation';
import { isSafeAbsolutePath } from '../utils/validate';
import { quarantineFile } from '../fs/quarantine';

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
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ version: 1, rules }, null, 2), 'utf-8');
}

export async function saveAutomationRule(
  file: string,
  rule: AutomationRule
): Promise<AutomationRule[]> {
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
}

export async function deleteAutomationRule(file: string, id: string): Promise<AutomationRule[]> {
  const current = await loadRaw(file);
  const next = current.filter((rule) => rule.id !== id);
  if (next.length !== current.length) await saveRules(file, next);
  return next;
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

export async function runAutomationRule(
  rule: AutomationRule,
  quarantineRoot: string
): Promise<AutomationRunResult> {
  const result: AutomationRunResult = { matched: 0, moved: 0, failed: 0, errors: [] };
  if (!isSafeAbsolutePath(rule.sourceFolder)) {
    result.errors.push('Invalid source folder');
    return result;
  }
  if (rule.action === 'move' && (!rule.targetFolder || !isSafeAbsolutePath(rule.targetFolder))) {
    result.errors.push('Invalid target folder');
    return result;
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
          await quarantineFile(quarantineRoot, source);
        } else {
          const targetDir = rule.targetFolder!;
          await mkdir(targetDir, { recursive: true });
          const destination = await uniqueMoveTarget(targetDir, entry.name);
          await copyFile(source, destination);
          await unlink(source);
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
