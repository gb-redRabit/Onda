import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IpcDownloadSource } from '../../../shared/types/ipc/download';

const h = vi.hoisted(() => ({
  getPath: vi.fn(() => 'C:/userData'),
  loadSources: vi.fn(),
  warn: vi.fn()
}));

vi.mock('electron', () => ({ app: { getPath: h.getPath } }));
vi.mock('../../ipc/sources/sources-store', () => ({ loadSources: h.loadSources }));
vi.mock('../../../shared/logger', () => ({
  logger: { warn: h.warn, info: vi.fn(), error: vi.fn() }
}));

import { bindDownloadSourceAuth, loadSourceAuthIndex } from '../source-auth';

function source(over: Partial<IpcDownloadSource>): IpcDownloadSource {
  return { mode: 'http', ...over } as IpcDownloadSource;
}

beforeEach(() => {
  h.loadSources.mockReset();
  h.warn.mockReset();
  h.loadSources.mockResolvedValue([
    {
      id: 'src-1',
      name: 'Source',
      baseUrl: 'https://api.example.com/v1',
      auth: { type: 'apikey', apiKeyId: 'key-1', headerName: 'X-Api-Key' }
    }
  ]);
});

describe('bindDownloadSourceAuth', () => {
  it('keeps a key only when the source and origin match', async () => {
    const index = await loadSourceAuthIndex();
    const bound = bindDownloadSourceAuth(
      source({ sourceId: 'src-1', apiKeyId: 'key-1', headerName: 'X-Evil' }),
      'https://api.example.com/v1/media/1',
      index
    );
    expect(bound?.apiKeyId).toBe('key-1');
    // Header name comes from the stored source, never from the renderer.
    expect(bound?.headerName).toBe('X-Api-Key');
  });

  it('drops the key for a different origin', async () => {
    const index = await loadSourceAuthIndex();
    const bound = bindDownloadSourceAuth(
      source({ sourceId: 'src-1', apiKeyId: 'key-1' }),
      'https://attacker.example/collect',
      index
    );
    expect(bound?.apiKeyId).toBeUndefined();
    expect(bound?.headerName).toBeUndefined();
    expect(h.warn).toHaveBeenCalled();
  });

  it('drops a key that is not configured on the stored source', async () => {
    const index = await loadSourceAuthIndex();
    const bound = bindDownloadSourceAuth(
      source({ sourceId: 'src-1', apiKeyId: 'other-key' }),
      'https://api.example.com/v1/media/1',
      index
    );
    expect(bound?.apiKeyId).toBeUndefined();
  });

  it('drops a key when the source id is missing or unknown', async () => {
    const index = await loadSourceAuthIndex();
    expect(
      bindDownloadSourceAuth(
        source({ apiKeyId: 'key-1' }),
        'https://api.example.com/v1/media/1',
        index
      )?.apiKeyId
    ).toBeUndefined();
    expect(
      bindDownloadSourceAuth(
        source({ sourceId: 'missing', apiKeyId: 'key-1' }),
        'https://api.example.com/v1/media/1',
        index
      )?.apiKeyId
    ).toBeUndefined();
  });

  it('returns non-credential sources unchanged', () => {
    const index = new Map();
    const input = source({ sourceId: 'src-1' });
    expect(bindDownloadSourceAuth(input, 'https://api.example.com/x', index)).toBe(input);
  });

  it('skips malformed stored source urls and keeps sources without auth', async () => {
    h.loadSources.mockResolvedValueOnce([
      { id: 'bad', name: 'Bad', baseUrl: 'not a url' },
      { id: 'noauth', name: 'No auth', baseUrl: 'https://api.example.com' },
      {
        id: 'ok',
        name: 'OK',
        baseUrl: 'https://api.example.com',
        auth: { type: 'apikey', apiKeyId: 'key-1', headerName: 'X-Api-Key' }
      }
    ]);
    const index = await loadSourceAuthIndex();

    expect(index.has('bad')).toBe(false);
    expect(index.get('noauth')).toEqual({
      origin: 'https://api.example.com',
      apiKeyId: undefined,
      headerName: undefined
    });
    expect(index.get('ok')?.apiKeyId).toBe('key-1');
  });

  it('drops credentials when the target url is invalid', async () => {
    const index = await loadSourceAuthIndex();
    const bound = bindDownloadSourceAuth(
      source({ sourceId: 'src-1', apiKeyId: 'key-1' }),
      'not a url',
      index
    );

    expect(bound?.apiKeyId).toBeUndefined();
    expect(h.warn).toHaveBeenCalled();
  });
});
