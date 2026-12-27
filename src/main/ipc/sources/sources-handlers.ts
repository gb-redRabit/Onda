import { app } from 'electron';
import { handleIpc } from '../typed-handle';
import { join } from 'path';
import {
  loadSources,
  saveSource,
  deleteSource,
  reorderSources,
  sanitizeSource,
  sanitizeEndpoint
} from './sources-store';
import {
  fetchSourceItems,
  testSourceConnection,
  fetchTableRows,
  registerPlayableMediaUrls
} from '../generic-fetch';
import { setSourceItemDownloadedHandler } from '../../downloads/download-manager';
import {
  appendDownloadedItem,
  getDownloadedForSource,
  removeDownloadedItems
} from './sources-downloaded-store';
import type { IpcDownloadJobInput } from '../../../shared/types/ipc';
import type { MediaSource, SourceEndpoint, SourceItem } from '../../../shared/types/sources';
import { confirmPrivateNetwork, resolveTrustedSource, sameOrigin } from './sources-security';
import {
  exportSourcesJson,
  importSourcesJson,
  resolveSourcesDownloadDir
} from './sources-transfer';
import { enqueueSourceDownloads } from './sources-enqueue';

function getSourcesFile(): string {
  return join(app.getPath('userData'), 'sources.json');
}

function getDownloadedFile(): string {
  return join(app.getPath('userData'), 'sources-downloaded.json');
}

export function registerSourcesHandlers(): void {
  // Ukończone pobrania źródeł są zapisywane per źródło, aby widok Źródeł mógł
  // oznaczać elementy pobrane w wcześniejszej sesji.
  setSourceItemDownloadedHandler((sourceId, itemId) => {
    void appendDownloadedItem(getDownloadedFile(), sourceId, itemId);
  });

  handleIpc('sources:list', async (): Promise<MediaSource[]> => loadSources(getSourcesFile()));

  handleIpc('sources:downloaded', async (_event, sourceId: string): Promise<string[]> =>
    getDownloadedForSource(getDownloadedFile(), typeof sourceId === 'string' ? sourceId : '')
  );

  // Odznaczanie pobranych: pusta lista `itemIds` czyści całą listę źródła.
  handleIpc(
    'sources:unmarkDownloaded',
    async (_event, sourceId: string, itemIds: string[]): Promise<string[]> =>
      removeDownloadedItems(
        getDownloadedFile(),
        typeof sourceId === 'string' ? sourceId : '',
        Array.isArray(itemIds) ? itemIds.filter((id): id is string => typeof id === 'string') : []
      )
  );

  /** Eksport źródeł do pliku JSON (natywny dialog zapisu). */
  handleIpc('sources:export', async (event) => exportSourcesJson(getSourcesFile(), event));

  handleIpc('sources:import', async (event) => importSourcesJson(getSourcesFile(), event));

  handleIpc('sources:downloadDir', async (): Promise<string> => resolveSourcesDownloadDir());

  handleIpc(
    'sources:save',
    async (
      event,
      raw: unknown
    ): Promise<{ list: MediaSource[]; saved: MediaSource | null; error?: string }> => {
      const source = sanitizeSource(raw);
      if (!source) return saveSource(getSourcesFile(), raw);
      const stored = (await loadSources(getSourcesFile())).find((s) => s.id === source.id);
      const storedAllowsPrivate =
        stored?.allowPrivateNetwork === true && sameOrigin(stored.baseUrl, source.baseUrl);
      if (storedAllowsPrivate) {
        source.allowPrivateNetwork = true;
      } else if (source.allowPrivateNetwork === true) {
        // Renderer nie może sam przyznać dostępu do loopback/LAN. Nowy origin
        // (albo pierwsze włączenie) wymaga zgody użytkownika w oknie main.
        // Zestaw E2E używa lokalnego serwera fixture; jawna zmienna środowiskowa
        // (tylko w rozpakowanym buildzie) pomija modal, bo nie ma go kto kliknąć.
        const e2eBypass = !app.isPackaged && process.env['ONDA_E2E_ALLOW_PRIVATE_NETWORK'] === '1';
        if (!e2eBypass && !(await confirmPrivateNetwork(event))) {
          source.allowPrivateNetwork = false;
        }
      }
      return saveSource(getSourcesFile(), source);
    }
  );

  handleIpc('sources:delete', async (_event, id: string): Promise<MediaSource[]> => {
    const sourceId = typeof id === 'string' ? id : '';
    const list = await deleteSource(getSourcesFile(), sourceId);
    // Usunięcie API usuwa też jego oznaczenia „pobrane" (nie zostawiamy sierot w store).
    if (sourceId) await removeDownloadedItems(getDownloadedFile(), sourceId, []);
    return list;
  });

  handleIpc('sources:reorder', async (_event, idsRaw: unknown): Promise<MediaSource[]> =>
    reorderSources(
      getSourcesFile(),
      Array.isArray(idsRaw) ? idsRaw.filter((id): id is string => typeof id === 'string') : []
    )
  );

  handleIpc(
    'sources:test',
    async (
      _event,
      sourceRaw: unknown,
      endpointRaw: unknown,
      contextRaw?: unknown,
      includeRaw?: unknown
    ) => {
      const source = await resolveTrustedSource(sourceRaw, getSourcesFile());
      const endpoint = source ? sanitizeEndpoint(endpointRaw ?? source.endpoints[0], 0) : null;
      if (!source || !endpoint) return { success: false, error: 'Invalid source' };
      const res = await testSourceConnection(source, endpoint, {
        context: contextRaw,
        includeRaw: includeRaw === true
      });
      return {
        success: res.success,
        error: res.error,
        sample: res.sample ?? null,
        raw: res.raw ?? null,
        headers: res.headers ?? null
      };
    }
  );

  handleIpc(
    'sources:fetch',
    async (
      _event,
      sourceRaw: unknown,
      endpointRaw: unknown,
      opts?: {
        query?: Record<string, string>;
        pageToken?: string;
        page?: number;
        context?: unknown;
      }
    ) => {
      const source = await resolveTrustedSource(sourceRaw, getSourcesFile());
      const endpoint: SourceEndpoint | null = source
        ? sanitizeEndpoint(endpointRaw ?? source.endpoints[0], 0)
        : null;
      if (!source || !endpoint) return { items: [], hasMore: false, error: 'Invalid source' };
      const res = await fetchSourceItems(source, endpoint, opts);
      // Odtwarzanie bez pobierania idzie przez proxy serwera mediów (`/stream?url=`) —
      // zarejestruj publiczne adresy elementów, zanim renderer zacznie je odtwarzać.
      registerPlayableMediaUrls(res.items);
      return res;
    }
  );

  handleIpc(
    'sources:tableRows',
    async (
      _event,
      sourceRaw: unknown,
      endpointRaw: unknown,
      opts?: { context?: unknown }
    ): Promise<SourceItem[]> => {
      const source = await resolveTrustedSource(sourceRaw, getSourcesFile());
      const endpoint: SourceEndpoint | null = source
        ? sanitizeEndpoint(endpointRaw ?? source.endpoints[0], 0)
        : null;
      if (!source || !endpoint) return [];
      return fetchTableRows(source, endpoint, opts);
    }
  );

  handleIpc('sources:enqueue', async (_event, inputs: IpcDownloadJobInput[]) =>
    enqueueSourceDownloads(inputs, getSourcesFile())
  );
}
