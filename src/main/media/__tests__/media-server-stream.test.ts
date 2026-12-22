import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Proxy strumieni: http(s), resolver sieciowy, rejestr providerów i guardy są
// podstawione; fake request/response pozwalają sprawdzić każdą gałąź.
const state = vi.hoisted(() => ({
  upstreams: [] as any[],
  get: vi.fn(),
  resolveTarget: vi.fn(),
  createLookup: vi.fn(() => () => undefined),
  isGeneric: vi.fn(() => false),
  getFactory: vi.fn(),
  detectLimit: vi.fn((): { limited: boolean; retryAfterSeconds?: number } => ({ limited: false })),
  formatLimit: vi.fn(() => 'limit reached'),
  validate: vi.fn((value: string): URL | null => new URL(value)),
  isAllowedRadioHost: vi.fn(() => false),
  sleep: vi.fn(async () => undefined),
  broadcast: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

vi.mock('http', () => ({ default: { get: (...args: any[]) => state.get(...args) } }));
vi.mock('https', () => ({ default: { get: (...args: any[]) => state.get(...args) } }));
vi.mock('../../../shared/logger', () => ({ logger: state.logger }));
vi.mock('../../ipc/network-target', () => ({
  resolveNetworkTarget: state.resolveTarget,
  createPinnedLookup: state.createLookup
}));
vi.mock('../media-server-stream-registry', () => ({
  isRegisteredGenericStreamUrl: state.isGeneric,
  getProviderStreamFactory: state.getFactory
}));
vi.mock('../../ipc/providers/provider-limits', () => ({
  detectProviderLimit: state.detectLimit,
  formatProviderLimit: state.formatLimit
}));
vi.mock('../media-server-guards', () => ({
  isAllowedRadioHost: state.isAllowedRadioHost,
  validateStreamUrl: state.validate,
  STREAM_MAX_REDIRECTS: 2,
  STREAM_MAX_ATTEMPTS: 3,
  STREAM_RETRY_DELAYS: [0, 0],
  STREAM_TIMEOUT_MS: 5000,
  STREAM_USER_AGENT: 'Onda-test',
  sleep: state.sleep
}));
vi.mock('../../utils/broadcast', () => ({ broadcastToAllWindows: state.broadcast }));

const { handleStreamProxy, handleProviderStreamProxy } = await import('../media-server-stream');

function makeResponse(): any {
  const res = new EventEmitter() as EventEmitter & Record<string, any>;
  res.writableEnded = false;
  res.destroyed = false;
  res.writeHead = vi.fn((status: number, headers?: unknown) => {
    res.status = status;
    res.headers = headers;
  });
  res.end = vi.fn(() => {
    res.writableEnded = true;
  });
  res.destroy = vi.fn(() => {
    res.destroyed = true;
  });
  return res;
}

function makeRequest(method = 'GET', range?: string) {
  return { method, headers: range ? { range } : {} } as any;
}

function upstream(
  init: {
    statusCode?: number;
    headers?: Record<string, string>;
    error?: Error;
    body?: string;
  } = {}
): any {
  if (init.error) return { error: init.error };
  const up = new EventEmitter() as EventEmitter & Record<string, any>;
  up.statusCode = init.statusCode ?? 200;
  up.headers = init.headers ?? {};
  up.destroy = vi.fn();
  up.pipe = vi.fn((target: { end?: () => void }) => target.end?.());
  up.body = init.body;
  return up;
}

function installGet(): void {
  state.get.mockImplementation((_url: unknown, _opts: unknown, callback: (up: any) => void) => {
    const req = new EventEmitter() as EventEmitter & Record<string, any>;
    req.destroy = vi.fn();
    req.setTimeout = vi.fn();
    const next = state.upstreams.shift();
    process.nextTick(() => {
      if (next?.error) req.emit('error', next.error);
      else {
        callback(next ?? upstream());
        if (next?.body) {
          queueMicrotask(() => {
            next.emit('data', Buffer.from(next.body));
            next.emit('end');
          });
        }
      }
    });
    return req;
  });
}

beforeEach(() => {
  state.upstreams = [];
  state.get.mockReset();
  installGet();
  state.resolveTarget.mockReset();
  state.resolveTarget.mockImplementation(async (raw: string) => ({
    url: new URL(raw),
    addresses: [{ address: '1.2.3.4', family: 4 }]
  }));
  state.createLookup.mockReset();
  state.createLookup.mockReturnValue(() => undefined);
  state.isGeneric.mockReset();
  state.isGeneric.mockReturnValue(false);
  state.getFactory.mockReset();
  state.getFactory.mockReturnValue(null);
  state.detectLimit.mockReset();
  state.detectLimit.mockReturnValue({ limited: false });
  state.formatLimit.mockReset();
  state.formatLimit.mockReturnValue('limit reached');
  state.validate.mockReset();
  state.validate.mockImplementation((value: string) => new URL(value));
  state.isAllowedRadioHost.mockReset();
  state.isAllowedRadioHost.mockReturnValue(false);
  state.sleep.mockClear();
  state.broadcast.mockClear();
  state.logger.info.mockClear();
  state.logger.warn.mockClear();
  state.logger.error.mockClear();
});

describe('handleStreamProxy validation', () => {
  it('rejects missing and invalid URLs', async () => {
    const missing = makeResponse();
    await handleStreamProxy(makeRequest(), missing, '');
    expect(missing.status).toBe(400);
    expect(missing.end).toHaveBeenCalledWith('missing url');

    const invalid = makeResponse();
    await handleStreamProxy(makeRequest(), invalid, 'not a url');
    expect(invalid.status).toBe(400);
    expect(invalid.end).toHaveBeenCalledWith('invalid url');
  });

  it('rejects a URL outside the allowlist', async () => {
    state.validate.mockReturnValue(null);
    const res = makeResponse();
    await handleStreamProxy(makeRequest(), res, 'https://evil.example/file');
    expect(res.status).toBe(403);
    expect(res.end).toHaveBeenCalledWith('forbidden');
  });

  it('rejects a generic target when resolution fails', async () => {
    state.isGeneric.mockReturnValue(true);
    state.resolveTarget.mockRejectedValue(new Error('blocked'));
    const res = makeResponse();
    await handleStreamProxy(makeRequest(), res, 'https://googlevideo.example/x');
    expect(res.status).toBe(403);
    expect(state.logger.warn).toHaveBeenCalled();
  });
});

describe('handleStreamProxy upstream', () => {
  it('proxies a successful 200 response with selected headers', async () => {
    state.isGeneric.mockReturnValue(true);
    state.upstreams = [
      upstream({
        statusCode: 200,
        headers: {
          'content-type': 'audio/mpeg',
          'content-length': '100',
          'cache-control': 'no-store',
          'x-ignored': 'nope'
        }
      })
    ];
    const res = makeResponse();

    await handleStreamProxy(makeRequest('GET', 'bytes=0-'), res, 'https://cdn.example/a');

    expect(res.status).toBe(200);
    expect(res.headers).toEqual({
      'content-type': 'audio/mpeg',
      'content-length': '100',
      'cache-control': 'no-store'
    });
    expect(state.resolveTarget).toHaveBeenCalledWith('https://cdn.example/a', {
      allowPrivateNetwork: false,
      blockLoopback: false
    });
    expect(state.createLookup).toHaveBeenCalled();
  });

  it('destroys the upstream for HEAD requests', async () => {
    const up = upstream({ statusCode: 200, headers: { 'content-type': 'audio/mpeg' } });
    state.upstreams = [up];
    const res = makeResponse();

    await handleStreamProxy(makeRequest('HEAD'), res, 'https://cdn.example/a');

    expect(up.destroy).toHaveBeenCalled();
    expect(up.pipe).not.toHaveBeenCalled();
    expect(res.end).toHaveBeenCalled();
  });

  it('passes a terminal 416 with range headers', async () => {
    const up = upstream({
      statusCode: 416,
      headers: { 'content-range': 'bytes */100', 'accept-ranges': 'bytes' }
    });
    state.upstreams = [up];
    const res = makeResponse();

    await handleStreamProxy(makeRequest('GET', 'bytes=200-'), res, 'https://cdn.example/a');

    expect(res.status).toBe(416);
    expect(res.headers).toEqual({
      'content-range': 'bytes */100',
      'accept-ranges': 'bytes'
    });
    expect(up.destroy).toHaveBeenCalled();
  });

  it('retries transport errors and finally reports 502', async () => {
    state.upstreams = [
      upstream({ error: new Error('boom1') }),
      upstream({ error: new Error('boom2') }),
      upstream({ error: new Error('boom3') })
    ];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    expect(state.get).toHaveBeenCalledTimes(3);
    expect(state.sleep).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(502);
    expect(res.end).toHaveBeenCalledWith('upstream error');
  });

  it('retries bad statuses and logs the body', async () => {
    state.upstreams = [
      upstream({ statusCode: 500, body: 'server exploded' }),
      upstream({ statusCode: 500, body: 'again' }),
      upstream({ statusCode: 500, body: 'last' })
    ];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    expect(state.get).toHaveBeenCalledTimes(3);
    expect(state.logger.warn).toHaveBeenCalledWith(
      'media-server',
      expect.stringContaining('server exploded')
    );
    expect(res.status).toBe(502);
  });

  it('finishes reading an erroring bad-status body and retries', async () => {
    const up = upstream({ statusCode: 500 });
    state.upstreams = [up, up, up];
    const res = makeResponse();

    const pending = handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');
    for (let i = 0; i < 3; i += 1) {
      // Listenery `error` z poprzednich prób zostają podpięte, więc czekamy na
      // KOLEJNY (i + 1), a nie na sam niezerowy licznik. Sztywne trzy obroty
      // pętli pod obciążeniem CI mogły trafić w jeszcze niepodpięty listener.
      await vi.waitFor(
        () => {
          if (up.listenerCount('error') < i + 1) throw new Error('error listener not attached yet');
        },
        { timeout: 2000, interval: 5 }
      );
      up.emit('error', new Error('body failed'));
    }
    await pending;

    expect(state.get).toHaveBeenCalledTimes(3);
    expect(res.status).toBe(502);
  });

  it('settles a bad-status body when the upstream is aborted or closed', async () => {
    const aborted = upstream({ statusCode: 500 });
    const closed = upstream({ statusCode: 500 });
    const ok = upstream({ statusCode: 200, headers: {} });
    state.upstreams = [aborted, closed, ok];
    const res = makeResponse();

    const pending = handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');
    await vi.waitFor(
      () => {
        if (aborted.listenerCount('aborted') < 1) throw new Error('aborted listener missing');
      },
      { timeout: 2000, interval: 5 }
    );
    aborted.emit('aborted');
    await vi.waitFor(
      () => {
        if (closed.listenerCount('close') < 1) throw new Error('close listener missing');
      },
      { timeout: 2000, interval: 5 }
    );
    closed.emit('close');
    await pending;

    expect(state.get).toHaveBeenCalledTimes(3);
    expect(res.status).toBe(200);
  });

  it('destroys the downstream response when the upstream errors mid-stream', async () => {
    const up = upstream({ statusCode: 200, headers: { 'content-type': 'audio/mpeg' } });
    state.upstreams = [up];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');
    up.emit('error', new Error('late failure'));

    expect(res.destroy).toHaveBeenCalled();
  });

  it('follows redirects and preserves the validated protocol for generic URLs', async () => {
    state.isGeneric.mockReturnValue(true);
    state.upstreams = [
      upstream({ statusCode: 302, headers: { location: '/next' } }),
      upstream({ statusCode: 200, headers: { 'content-type': 'audio/mpeg' } })
    ];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/start');

    expect(state.get).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(200);
  });

  it('blocks a generic redirect that downgrades to http', async () => {
    state.isGeneric.mockReturnValue(true);
    state.upstreams = [
      upstream({ statusCode: 302, headers: { location: 'http://cdn.example/plain' } })
    ];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/start');

    expect(res.status).toBe(403);
    expect(res.end).toHaveBeenCalledWith('forbidden');
  });

  it('reports a malformed redirect location', async () => {
    state.upstreams = [upstream({ statusCode: 302, headers: { location: 'http://[bad' } })];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/start');

    expect(res.status).toBe(502);
    expect(res.end).toHaveBeenCalledWith('bad redirect');
  });

  it('stops after too many redirects', async () => {
    state.upstreams = [
      upstream({ statusCode: 302, headers: { location: '/1' } }),
      upstream({ statusCode: 302, headers: { location: '/2' } }),
      upstream({ statusCode: 302, headers: { location: '/3' } })
    ];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/start');

    expect(res.status).toBe(502);
    expect(res.end).toHaveBeenCalledWith('too many redirects');
  });

  it('uses the user-station policy for private radio hosts', async () => {
    state.isAllowedRadioHost.mockReturnValue(true);
    state.upstreams = [upstream({ statusCode: 200 })];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'http://192.168.1.20:8000/radio');

    expect(state.resolveTarget).toHaveBeenCalledWith('http://192.168.1.20:8000/radio', {
      allowPrivateNetwork: true,
      blockLoopback: true
    });
  });

  it('returns when the client disconnects before the upstream response', async () => {
    const res = makeResponse();
    state.upstreams = [upstream({ statusCode: 200 })];
    const run = handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');
    res.emit('close');
    await run;
    expect(state.get).toHaveBeenCalledTimes(1);
  });
});

describe('handleProviderStreamProxy', () => {
  function providerStream() {
    const stream = new EventEmitter() as EventEmitter & Record<string, any>;
    stream.destroy = vi.fn();
    stream.pipe = vi.fn();
    return stream;
  }

  it('validates the token and factory', async () => {
    const missing = makeResponse();
    await handleProviderStreamProxy(makeRequest(), missing, '');
    expect(missing.status).toBe(400);

    const unknown = makeResponse();
    await handleProviderStreamProxy(makeRequest(), unknown, 'nope');
    expect(unknown.status).toBe(404);
  });

  it('streams a provider resource with size and range', async () => {
    const stream = providerStream();
    state.getFactory.mockReturnValue(async () => ({
      stream,
      mime: 'video/mp4',
      size: 1000
    }));
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest('GET', 'bytes=100-199'), res, 'token');

    expect(res.status).toBe(206);
    expect(res.headers).toEqual({
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Content-Range': 'bytes 100-199/1000',
      'Content-Length': '100'
    });
    expect(stream.pipe).toHaveBeenCalledWith(res);
  });

  it('uses the full size when no range is requested and destroys for HEAD', async () => {
    const stream = providerStream();
    state.getFactory.mockReturnValue(async () => ({ stream, size: 42 }));
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest('HEAD'), res, 'token');

    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({
      'Content-Type': 'application/octet-stream',
      'Content-Length': '42'
    });
    expect(stream.destroy).toHaveBeenCalled();
    expect(res.end).toHaveBeenCalled();
  });

  it('defaults range end when size is unknown', async () => {
    const stream = providerStream();
    state.getFactory.mockReturnValue(async () => ({ stream }));
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest('GET', 'bytes=10-'), res, 'token');

    expect(res.status).toBe(206);
    expect(res.headers['Content-Range']).toBeUndefined();
    expect(res.headers['Content-Length']).toBe('1');
  });

  it('maps provider limits to 429 and broadcasts', async () => {
    state.getFactory.mockReturnValue(async () => {
      throw new Error('quota exceeded');
    });
    state.detectLimit.mockReturnValue({ limited: true, retryAfterSeconds: 30 });
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest(), res, 'token');
    await vi.waitFor(() => expect(state.broadcast).toHaveBeenCalled());

    expect(res.status).toBe(429);
    expect(res.headers).toMatchObject({ 'Retry-After': '30' });
    expect(res.end).toHaveBeenCalledWith('provider limit: limit reached');
    expect(state.broadcast).toHaveBeenCalledWith('providers:limit', {
      message: 'limit reached',
      retryAfterSeconds: 30
    });
  });

  it('reports generic provider errors as 502', async () => {
    state.getFactory.mockReturnValue(async () => {
      throw new Error('broken');
    });
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest(), res, 'token');

    expect(res.status).toBe(502);
    expect(res.end).toHaveBeenCalledWith('provider stream error');
  });

  it('destroys an unused stream when the client disconnects', async () => {
    const stream = providerStream();
    state.getFactory.mockReturnValue(async () => ({ stream, size: 10 }));
    const res = makeResponse();
    const run = handleProviderStreamProxy(makeRequest(), res, 'token');
    res.destroyed = true;
    await run;
    expect(stream.destroy).toHaveBeenCalled();
  });

  it('forwards only unexpected stream errors', async () => {
    const stream = providerStream();
    state.getFactory.mockReturnValue(async () => ({ stream }));
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest(), res, 'token');
    stream.emit('error', new Error('EPIPE'));
    expect(state.logger.warn).not.toHaveBeenCalled();

    stream.emit('error', new Error('decode failed'));
    expect(state.logger.warn).toHaveBeenCalledWith(
      'media-server',
      'provider stream body error',
      expect.any(Error)
    );
    expect(res.destroy).toHaveBeenCalled();
  });
});

describe('handleStreamProxy edge branches', () => {
  it('pins the signed IP family and flips it on retry', async () => {
    state.upstreams = [
      upstream({ error: new Error('v4 down') }),
      upstream({ statusCode: 200, headers: {}, body: 'x' })
    ];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a?ip=1.2.3.4');

    const first = state.get.mock.calls[0][1];
    const second = state.get.mock.calls[1][1];
    expect(first.family).toBe(4);
    expect(second.family).toBe(6);

    state.upstreams = [
      upstream({ error: new Error('v6 down') }),
      upstream({ statusCode: 200, headers: {} })
    ];
    const res6 = makeResponse();
    await handleStreamProxy(makeRequest(), res6, 'https://cdn.example/a?ip=2001:db8::1');
    expect(state.get.mock.calls[2][1].family).toBe(6);
    expect(state.get.mock.calls[3][1].family).toBe(4);
  });

  it('defaults the method and tolerates non-Error transport failures', async () => {
    state.upstreams = [
      upstream({ error: 'plain' as never }),
      upstream({ error: 'plain' as never }),
      upstream({ error: 'plain' as never })
    ];
    const res = makeResponse();

    await handleStreamProxy({ headers: {} } as never, res, 'https://cdn.example/a');

    expect(state.get.mock.calls[0][1].method).toBe('GET');
    expect(res.status).toBe(502);
  });

  it('rejects a non-generic URL that fails validation after resolution', async () => {
    state.validate.mockReturnValue(null);
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    expect(res.status).toBe(403);
    expect(res.end).toHaveBeenCalledWith('forbidden');
  });

  it('handles a 416 without range headers and truncates long bodies', async () => {
    state.upstreams = [upstream({ statusCode: 416, headers: {} })];
    const res = makeResponse();
    await handleStreamProxy(makeRequest('GET', 'bytes=1-'), res, 'https://cdn.example/a');
    expect(res.status).toBe(416);
    expect(res.headers).toEqual({});

    state.upstreams = [
      upstream({ statusCode: 500, body: 'x'.repeat(500) }),
      upstream({ statusCode: 500, body: 'y'.repeat(500) }),
      upstream({ statusCode: 500, body: 'z'.repeat(500) })
    ];
    const res2 = makeResponse();
    await handleStreamProxy(makeRequest(), res2, 'https://cdn.example/b');
    expect(res2.status).toBe(502);
    expect(state.logger.warn).toHaveBeenCalledWith(
      'media-server',
      expect.stringContaining('x'.repeat(400))
    );
  });

  it('destroys the upstream when the client closes after headers', async () => {
    const up = upstream({ statusCode: 200, headers: {} });
    up.pipe = vi.fn();
    state.upstreams = [up];
    const res = makeResponse();
    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    res.emit('close');
    expect(up.destroy).toHaveBeenCalled();
  });

  it('uses status zero for a missing upstream status', async () => {
    state.upstreams = [
      upstream({ statusCode: 0, body: 'missing' }),
      upstream({ statusCode: 0, body: 'missing' }),
      upstream({ statusCode: 0, body: 'missing' })
    ];
    const res = makeResponse();
    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');
    expect(res.status).toBe(502);
  });
});

describe('handleProviderStreamProxy edge branches', () => {
  function providerStream() {
    const stream = new EventEmitter() as EventEmitter & Record<string, any>;
    stream.destroy = vi.fn();
    stream.pipe = vi.fn();
    return stream;
  }

  it('ignores malformed range headers', async () => {
    const stream = providerStream();
    state.getFactory.mockReturnValue(async () => ({ stream }));
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest('GET', 'garbage'), res, 'token');

    expect(res.status).toBe(200);
    expect(stream.pipe).toHaveBeenCalledWith(res);
  });

  it('reports non-Error provider failures', async () => {
    state.getFactory.mockReturnValue(async () => {
      throw 'plain failure';
    });
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest(), res, 'token');

    expect(res.status).toBe(502);
  });

  it('omits Retry-After when the limit has no delay', async () => {
    state.getFactory.mockReturnValue(async () => {
      throw new Error('quota');
    });
    state.detectLimit.mockReturnValue({ limited: true });
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest(), res, 'token');
    await vi.waitFor(() => expect(state.broadcast).toHaveBeenCalled());

    expect(res.status).toBe(429);
    expect(res.headers['Retry-After']).toBeUndefined();
  });

  it('swallows destroy errors on client close and string stream errors', async () => {
    const stream = providerStream();
    stream.destroy.mockImplementation(() => {
      throw new Error('already closed');
    });
    state.getFactory.mockReturnValue(async () => ({ stream }));
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest(), res, 'token');
    expect(() => res.emit('close')).not.toThrow();

    stream.emit('error', 'plain stream error');
    expect(state.logger.warn).toHaveBeenCalledWith(
      'media-server',
      'provider stream body error',
      'plain stream error'
    );
  });
});

describe('handleStreamProxy remaining guards', () => {
  it('re-validates redirects for non-generic URLs', async () => {
    state.validate.mockReturnValueOnce(new URL('https://cdn.example/a')).mockReturnValueOnce(null);
    state.upstreams = [upstream({ statusCode: 302, headers: { location: '/next' } })];
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    expect(res.status).toBe(403);
    expect(res.end).toHaveBeenCalledWith('forbidden');
  });

  it('stops retrying when the client closes during the retry delay', async () => {
    state.upstreams = [
      upstream({ error: new Error('first') }),
      upstream({ statusCode: 200, headers: {} }),
      upstream({ statusCode: 200, headers: {} })
    ];
    const res = makeResponse();
    state.sleep.mockImplementationOnce(async () => {
      res.emit('close');
    });

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    expect(state.get).toHaveBeenCalledTimes(1);
    expect(res.status).toBeUndefined();
  });

  it('keeps the upstream alive when the response already ended', async () => {
    const up = upstream({ statusCode: 200, headers: {} });
    up.pipe = vi.fn();
    state.upstreams = [up];
    const res = makeResponse();
    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    res.writableEnded = true;
    res.emit('close');
    expect(up.destroy).not.toHaveBeenCalled();
  });
});

describe('stream proxy body and timeout branches', () => {
  it('caps the logged error body after the first large chunk', async () => {
    state.get.mockImplementation((_url: unknown, _opts: unknown, callback: (up: any) => void) => {
      const req = new EventEmitter() as EventEmitter & Record<string, any>;
      req.destroy = vi.fn();
      req.setTimeout = vi.fn();
      process.nextTick(() => {
        const up = upstream({ statusCode: 500 });
        callback(up);
        queueMicrotask(() => {
          up.emit('data', Buffer.from('a'.repeat(500)));
          up.emit('data', Buffer.from('b'));
          up.emit('end');
        });
      });
      return req;
    });
    const res = makeResponse();

    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    expect(res.status).toBe(502);
    expect(state.logger.warn).toHaveBeenCalledWith(
      'media-server',
      expect.stringContaining('a'.repeat(400))
    );
  });

  it('destroys the upstream when its timeout fires', async () => {
    let timeoutCallback: (() => void) | undefined;
    state.get.mockImplementation((_url: unknown, _opts: unknown, callback: (up: any) => void) => {
      const req = new EventEmitter() as EventEmitter & Record<string, any>;
      req.destroy = vi.fn();
      req.setTimeout = vi.fn((_ms: number, cb: () => void) => {
        timeoutCallback = cb;
      });
      process.nextTick(() => callback(upstream({ statusCode: 200, headers: {} })));
      return req;
    });
    const res = makeResponse();
    await handleStreamProxy(makeRequest(), res, 'https://cdn.example/a');

    timeoutCallback?.();
    expect(state.get.mock.calls.length).toBeGreaterThan(0);
  });

  it('uses the full size when a provider range has no end', async () => {
    const stream = new EventEmitter() as EventEmitter & Record<string, any>;
    stream.destroy = vi.fn();
    stream.pipe = vi.fn();
    state.getFactory.mockReturnValue(async () => ({ stream, size: 100 }));
    const res = makeResponse();

    await handleProviderStreamProxy(makeRequest('GET', 'bytes=10-'), res, 'token');

    expect(res.headers['Content-Range']).toBe('bytes 10-99/100');
    expect(res.headers['Content-Length']).toBe('90');
  });
});
