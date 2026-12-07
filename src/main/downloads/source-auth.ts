import { app } from 'electron';
import { join } from 'path';
import type { IpcDownloadSource } from '../../shared/types/ipc/download';
import { loadSources } from '../ipc/sources/sources-store';
import { logger } from '../../shared/logger';

// Klucze API są rozwiązywane wyłącznie w main, ale `yt:download:add` przyjmuje
// `apiKeyId`/`headerName` z renderera. Bez powiązania z zapisanym źródłem przejęty
// renderer mógł wskazać dowolny URL i wysłać tam dowolny klucz. Ten moduł wiąże
// poświadczenia z `sourceId` ORAZ originem `baseUrl` zapisanego źródła.

export interface SourceAuthEntry {
  origin: string;
  apiKeyId?: string;
  headerName?: string;
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Indeks zapisanych źródeł: `id → origin + skonfigurowany klucz API`. */
export async function loadSourceAuthIndex(): Promise<Map<string, SourceAuthEntry>> {
  const index = new Map<string, SourceAuthEntry>();
  try {
    const sources = await loadSources(join(app.getPath('userData'), 'sources.json'));
    for (const source of sources) {
      const origin = originOf(source.baseUrl);
      if (!origin) continue;
      const auth = source.auth;
      index.set(source.id, {
        origin,
        apiKeyId: auth?.type === 'apikey' ? auth.apiKeyId : undefined,
        headerName: auth?.type === 'apikey' ? auth.headerName : undefined
      });
    }
  } catch (e) {
    logger.warn('downloads', 'could not read sources for download auth binding', e);
  }
  return index;
}

/**
 * Usuwa poświadczenia, które nie pochodzą z zapisanego źródła o tym samym
 * originie co URL zadania. `headerName` zawsze bierzemy z zapisanego źródła —
 * wartość z renderera nie może zmienić nazwy nagłówka.
 */
export function bindDownloadSourceAuth(
  source: IpcDownloadSource | undefined,
  url: string,
  index: Map<string, SourceAuthEntry>
): IpcDownloadSource | undefined {
  if (!source?.apiKeyId) return source;
  const targetOrigin = originOf(url);
  const stored = typeof source.sourceId === 'string' ? index.get(source.sourceId) : undefined;
  const matches =
    !!stored &&
    !!stored.apiKeyId &&
    !!targetOrigin &&
    targetOrigin === stored.origin &&
    stored.apiKeyId === source.apiKeyId;
  if (!matches) {
    logger.warn('downloads', 'dropped download credentials not bound to a stored source origin');
    return { ...source, apiKeyId: undefined, headerName: undefined };
  }
  return { ...source, apiKeyId: stored.apiKeyId, headerName: stored.headerName };
}
