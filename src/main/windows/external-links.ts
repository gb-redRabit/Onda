import { dialog, shell } from 'electron';
import type { BrowserWindow } from 'electron';
import { logger } from '../../shared/logger';
import { mainMessages } from '../i18n-main';

// Otwieranie linków zewnętrznych z renderera. Znane domeny otwierają się od razu,
// nieznane wymagają jawnego potwierdzenia użytkownika — treść z providerów/pluginów
// nie może po cichu otworzyć w przeglądarce dowolnej strony (phishing, dziwne schematy).
const TRUSTED_DOMAINS = ['github.com', 'youtube.com', 'youtu.be', 'soundcloud.com', 'discord.com'];

const ALLOWED_PROTOCOLS = new Set(['https:', 'http:', 'mailto:']);

/** Parsuje URL i przepuszcza tylko http(s)/mailto; reszta (file:, javascript:, ...) → null. */
export function parseExternalUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;
    return url;
  } catch {
    return null;
  }
}

function isTrustedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return TRUSTED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** True dla http(s) na zaufanej domenie (lub jej subdomenie). `mailto:` zawsze pyta. */
export function isTrustedExternalUrl(url: URL): boolean {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  return isTrustedHost(url.hostname);
}

let consentPromptOpen = false;

async function openExternal(rawUrl: string): Promise<void> {
  try {
    await shell.openExternal(rawUrl);
  } catch (e) {
    logger.warn('window', `failed to open external URL '${rawUrl}'`, e);
  }
}

/**
 * Otwiera link zewnętrzny po walidacji protokołu. Zaufane domeny idą od razu,
 * pozostałe po potwierdzeniu w oknie dialogowym (domyślnie Anuluj). Równoległe
 * żądania w trakcie otwartego pytania są odrzucane, żeby nie spamować okienkami.
 */
export async function openExternalWithConsent(
  parent: BrowserWindow,
  rawUrl: string
): Promise<void> {
  const url = parseExternalUrl(rawUrl);
  if (!url) return;
  if (isTrustedExternalUrl(url)) {
    await openExternal(url.href);
    return;
  }
  if (consentPromptOpen) {
    logger.warn('window', 'external link prompt already open - ignoring request');
    return;
  }
  consentPromptOpen = true;
  try {
    const m = mainMessages();
    const { response } = await dialog.showMessageBox(parent, {
      type: 'warning',
      title: m.externalLinkTitle,
      message: m.externalLinkTitle,
      detail: m.externalLinkMessage(url.href),
      buttons: [m.openExecCancel, m.openExecOpen],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    if (response === 1) await openExternal(url.href);
  } catch (e) {
    logger.warn('window', 'failed to confirm external URL', e);
  } finally {
    consentPromptOpen = false;
  }
}
