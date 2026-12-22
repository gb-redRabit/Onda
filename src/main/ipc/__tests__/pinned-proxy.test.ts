import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer, request, type Server } from 'node:http';
import { connect } from 'node:net';
import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import type { AddressInfo } from 'node:net';
import {
  parseConnectTarget,
  pipeSockets,
  startPinnedProxy,
  type PinnedProxy
} from '../pinned-proxy';

const servers: Server[] = [];
const proxies: PinnedProxy[] = [];

async function startTarget(): Promise<{ server: Server; port: number }> {
  const server = createServer((req, res) => {
    res.end(`ok:${req.url}`);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

async function startProxy(allowPrivateNetwork: boolean): Promise<PinnedProxy> {
  const proxy = await startPinnedProxy({ allowPrivateNetwork, blockLoopback: false });
  proxies.push(proxy);
  return proxy;
}

function proxyPort(proxy: PinnedProxy): number {
  return Number(new URL(proxy.url).port);
}

async function httpThroughProxy(proxy: PinnedProxy, targetPort: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: proxyPort(proxy),
        path: `http://127.0.0.1:${targetPort}/hello`,
        headers: { host: `127.0.0.1:${targetPort}` }
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function rawProxyRequest(proxy: PinnedProxy, path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port: proxyPort(proxy), path, headers: { host: 'example.com' } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function connectStatus(proxy: PinnedProxy, target: string): Promise<string> {
  const socket = connect(proxyPort(proxy), '127.0.0.1');
  await once(socket, 'connect');
  socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`);
  const [chunk] = await once(socket, 'data');
  socket.destroy();
  return chunk.toString();
}

afterEach(async () => {
  for (const proxy of proxies.splice(0)) await proxy.close();
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

describe('parseConnectTarget', () => {
  it('defaults to port 443 and rejects invalid ports', () => {
    expect(parseConnectTarget('example.com')).toEqual({
      url: 'https://example.com:443',
      port: 443
    });
    expect(parseConnectTarget('example.com:8443').port).toBe(8443);
    expect(() => parseConnectTarget('example.com:0')).toThrow('invalid port');
    expect(() => parseConnectTarget('example.com:99999')).toThrow();
    expect(() => parseConnectTarget('')).toThrow();
  });
});

describe('pipeSockets', () => {
  it('destroys the peer when either side errors', () => {
    const client = new PassThrough();
    const upstream = new PassThrough();
    const destroyClient = vi.spyOn(client, 'destroy');
    const destroyUpstream = vi.spyOn(upstream, 'destroy');

    pipeSockets(client, upstream);
    client.emit('error', new Error('client'));
    upstream.emit('error', new Error('upstream'));

    expect(destroyUpstream).toHaveBeenCalled();
    expect(destroyClient).toHaveBeenCalled();
  });

  it('destroys the peer when either side closes', () => {
    const client = new PassThrough();
    const upstream = new PassThrough();
    const destroyClient = vi.spyOn(client, 'destroy');
    const destroyUpstream = vi.spyOn(upstream, 'destroy');

    pipeSockets(client, upstream);
    client.emit('close');
    expect(destroyUpstream).toHaveBeenCalled();
    upstream.emit('close');
    expect(destroyClient).toHaveBeenCalled();
  });
});

describe('pinned proxy', () => {
  it('forwards absolute-form HTTP through a pinned address', async () => {
    const { port } = await startTarget();
    const proxy = await startProxy(true);

    await expect(httpThroughProxy(proxy, port)).resolves.toBe(200);
  });

  it('tunnels CONNECT traffic to the pinned address', async () => {
    const { port } = await startTarget();
    const proxy = await startProxy(true);
    const socket = connect(proxyPort(proxy), '127.0.0.1');
    await once(socket, 'connect');
    socket.write(`CONNECT 127.0.0.1:${port} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`);

    let received = '';
    socket.on('data', (chunk) => {
      received += chunk.toString();
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CONNECT timeout')), 3000);
      const check = (): void => {
        if (received.includes('200 Connection Established')) {
          clearTimeout(timer);
          resolve();
        }
      };
      socket.on('data', check);
      check();
    });

    socket.write(`GET /tunnel HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`);
    await once(socket, 'close');
    expect(received).toContain('ok:/tunnel');
  });

  it('forwards early tunnel bytes sent with the CONNECT request', async () => {
    const { port } = await startTarget();
    const proxy = await startProxy(true);
    const socket = connect(proxyPort(proxy), '127.0.0.1');
    await once(socket, 'connect');
    let received = '';
    socket.on('data', (chunk) => {
      received += chunk.toString();
    });
    socket.write(
      `CONNECT 127.0.0.1:${port} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n` +
        `GET /early HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`
    );
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CONNECT timeout')), 3000);
      const check = (): void => {
        if (received.includes('ok:/early')) {
          clearTimeout(timer);
          resolve();
        }
      };
      socket.on('data', check);
      check();
    });
    socket.destroy();
    expect(received).toContain('200 Connection Established');
  });

  it('rejects private targets by default', async () => {
    const { port } = await startTarget();
    const proxy = await startProxy(false);

    await expect(httpThroughProxy(proxy, port)).resolves.toBe(502);
  });

  it('rejects malformed and non-CONNECT HTTPS requests', async () => {
    const proxy = await startProxy(true);

    await expect(rawProxyRequest(proxy, '/relative')).resolves.toBe(400);
    await expect(rawProxyRequest(proxy, 'https://example.com/')).resolves.toBe(501);
  });

  it('returns 502 when the target refuses the connection', async () => {
    const { server, port } = await startTarget();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    servers.splice(servers.indexOf(server), 1);
    const proxy = await startProxy(true);

    await expect(httpThroughProxy(proxy, port)).resolves.toBe(502);
  });

  it('returns 502 when a CONNECT target refuses the connection', async () => {
    const { server, port } = await startTarget();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    servers.splice(servers.indexOf(server), 1);
    const proxy = await startProxy(true);

    await expect(connectStatus(proxy, `127.0.0.1:${port}`)).resolves.toContain('502');
  });

  it('rejects CONNECT to private or invalid targets', async () => {
    const { port } = await startTarget();
    const proxy = await startProxy(false);

    await expect(connectStatus(proxy, `127.0.0.1:${port}`)).resolves.toContain('502');
    await expect(connectStatus(proxy, 'bad:99999')).resolves.toContain('502');
  });
});
