import { app, BrowserWindow, dialog } from 'electron';
import { join } from 'path';
import { readFile, writeFile } from 'fs/promises';
import { loadSources, saveAllSources, sanitizeImportedSource } from './sources-store';
import { getStore } from '../cover/cover-cache';

/** Default download directory for sources: sourcesDir, defaultPath/api, or Downloads/api. */
export async function resolveSourcesDownloadDir(): Promise<string> {
  let dir: string;
  try {
    const store = await getStore();
    const dl = store.get('download') as { defaultPath?: string; sourcesDir?: string } | undefined;
    dir = dl?.sourcesDir?.trim() || (dl?.defaultPath?.trim() ? `${dl.defaultPath.trim()}/api` : '');
  } catch {
    dir = '';
  }
  return (dir || join(app.getPath('downloads'), 'api')).replace(/[\\/]+$/, '');
}

/** Exports sources to a JSON file using the native save dialog. */
export async function exportSourcesJson(
  sourcesFile: string,
  event: Electron.IpcMainInvokeEvent
): Promise<{ success: boolean; canceled?: boolean; error?: string }> {
  const win = BrowserWindow.fromWebContents(event.sender);
  const options = {
    title: 'Eksportuj źródła',
    defaultPath: 'onda-sources.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  };
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return { success: false, canceled: true };
  try {
    const list = await loadSources(sourcesFile);
    await writeFile(
      result.filePath,
      JSON.stringify({ version: 1, sources: list }, null, 2),
      'utf-8'
    );
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Imports sources from a JSON file using the native open dialog; every entry is sanitized. */
export async function importSourcesJson(
  sourcesFile: string,
  event: Electron.IpcMainInvokeEvent
): Promise<{ success: boolean; canceled?: boolean; count?: number; error?: string }> {
  const win = BrowserWindow.fromWebContents(event.sender);
  const options = {
    title: 'Importuj źródła',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile' as const]
  };
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled || !result.filePaths[0]) return { success: false, canceled: true };
  try {
    const raw = await readFile(result.filePaths[0], 'utf-8');
    const parsed = JSON.parse(raw) as { version?: number; sources?: unknown } | unknown[];
    const arr = Array.isArray(parsed) ? parsed : (parsed as { sources?: unknown[] }).sources;
    if (!Array.isArray(arr)) return { success: false, error: 'Invalid file' };
    const existing = await loadSources(sourcesFile);
    const seen = new Set(existing.map((s) => s.id));
    let count = 0;
    for (const v of arr) {
      const clean = sanitizeImportedSource(v);
      if (!clean) continue;
      clean.id = seen.has(clean.id) ? `import-${Date.now().toString(36)}-${count}` : clean.id;
      seen.add(clean.id);
      existing.push(clean);
      count++;
    }
    await saveAllSources(sourcesFile, existing);
    return { success: true, count };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) };
  }
}
