import { createServer, request as httpRequest } from 'node:http';
import { connect as netConnect, type Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import {
  createPinnedLookup,
  resolveNetworkTarget,
  type NetworkTargetOptions,
  type ResolvedNetworkTarget
} from './network-target';

/**
 * Minimalny lokalny proxy HTTP(S) dla procesów, które same rozwiązują DNS
 * (yt-dlp, ffmpeg). Każde żądanie jest walidowane przez `resolveNetworkTarget`,
 * a połączenie idzie do przypiętego adresu IP — złośliwy DNS nie może podmienić
 * odpowiedzi między preflightem a rzeczywistym połączeniem.
 */
export interface PinnedProxy {
  url: string;
  close: () => Promise<void>;
}

export function parseConnectTarget(raw: string): { url: string; port: number } {
  const url = new URL(`https://${raw}`);
  if (!url.hostname) throw new Error('Proxy target has no host');
  const port = url.port ? Number(url.port) : 443;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Proxy target has an invalid port');
  }
  return { url: `https://${url.hostname}:${port}`, port };
}

async function connectToResolved(resolved: ResolvedNetworkTarget, port: number): Promise<Socket> {
  let lastError: unknown;
  for (const { address } of resolved.addresses) {
    try {
      return await new Promise<Socket>((resolve, reject) => {
        const socket = netConnect({ host: address, port });
        const onError = (error: Error): void => {
          socket.destroy();
          reject(error);
        };
        socket.once('error', onError);
        socket.once('connect', () => {
          socket.removeListener('error', onError);
          resolve(socket);
        });
      });
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Proxy target did not connect');
}

export function pipeSockets(client: Duplex, upstream: Duplex): void {
  client.on('error', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
  client.on('close', () => upstream.destroy());
  upstream.on('close', () => client.destroy());
  upstream.pipe(client);
  client.pipe(upstream);
}

async function handleConnect(
  rawTarget: string,
  client: Duplex,
  head: Buffer,
  options: NetworkTargetOptions
): Promise<void> {
  const target = parseConnectTarget(rawTarget);
  const resolved = await resolveNetworkTarget(target.url, options);
  const upstream = await connectToResolved(resolved, target.port);
  client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if (head.length > 0) upstream.write(head);
  pipeSockets(client, upstream);
}

async function handleHttp(
  rawUrl: string,
  req: import('node:http').IncomingMessage,
  res: import('node:http').ServerResponse,
  options: NetworkTargetOptions
): Promise<void> {
  if (!/^https?:\/\//i.test(rawUrl)) {
    res.writeHead(400, { Connection: 'close' });
    res.end('Proxy requires an absolute http(s) URL');
    return;
  }
  const resolved = await resolveNetworkTarget(rawUrl, options);
  const url = resolved.url;
  if (url.protocol !== 'http:') {
    res.writeHead(501, { Connection: 'close' });
    res.end('HTTPS requests must use CONNECT');
    return;
  }
  const upstream = httpRequest(
    {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || 80,
      method: req.method,
      path: `${url.pathname}${url.search}`,
      headers: { ...req.headers, host: url.host },
      lookup: createPinnedLookup(resolved.addresses)
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    }
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { Connection: 'close' });
    res.end();
  });
  req.pipe(upstream);
}

export async function startPinnedProxy(options: NetworkTargetOptions = {}): Promise<PinnedProxy> {
  const sockets = new Set<Duplex>();
  const server = createServer((req, res) => {
    void handleHttp(req.url || '', req, res, options).catch(() => {
      if (!res.headersSent) res.writeHead(502, { Connection: 'close' });
      res.end();
    });
  });

  server.on('connect', (req, client, head) => {
    sockets.add(client);
    client.on('close', () => sockets.delete(client));
    void handleConnect(req.url || '', client, head, options).catch(() => {
      client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Pinned proxy failed to bind');
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      })
  };
}
