import { BrowserWindow, dialog } from 'electron';
import { applySourceTrust, loadSources, sanitizeSource } from './sources-store';
import type { MediaSource } from '../../../shared/types/sources';
import { mainMessages } from '../../i18n-main';

/**
 * Resolves the source used for fetch/test. Trust — private network access and API
 * credentials — is tied to the SAVED record matched by id, never to a flag or base URL
 * supplied by the renderer. A draft gets none of it, so a compromised renderer cannot
 * pair a real API key with an attacker host or reach loopback/LAN addresses.
 */
export async function resolveTrustedSource(
  raw: unknown,
  sourcesFile: string
): Promise<MediaSource | null> {
  const source = sanitizeSource(raw);
  if (!source) return null;
  const stored = (await loadSources(sourcesFile)).find((s) => s.id === source.id);
  return applySourceTrust(source, stored);
}

export function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

/**
 * Private network access cannot come from the renderer payload alone. A new origin or
 * enabling the flag requires confirmation in the main process; a previously saved
 * origin keeps its consent without asking again.
 */
export async function confirmPrivateNetwork(event: Electron.IpcMainInvokeEvent): Promise<boolean> {
  const m = mainMessages();
  const options: Electron.MessageBoxOptions = {
    type: 'warning',
    buttons: [m.sourcesPrivateCancel, m.sourcesPrivateAllow],
    defaultId: 0,
    cancelId: 0,
    title: m.sourcesPrivateTitle,
    message: m.sourcesPrivateMessage,
    detail: m.sourcesPrivateDetail
  };
  const win = BrowserWindow.fromWebContents(event.sender);
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options);
  return response === 1;
}
