import http from 'http';
import fs from 'fs';
import crypto from 'crypto';
import { pipeline } from 'stream';
import { logger } from '../../shared/logger';
import { getMimeType } from '../../shared/mime';
import {
  timingSafeEqualString,
  allowedOrigin,
  isAllowedStreamHost,
  validateStreamUrl
} from './media-server-guards';
import { handleStreamProxy, handleProviderStreamProxy } from './media-server-stream';
import { getRootsCount, resolveAllowedMediaPath, statSize } from './media-server-roots';
export { isAllowedStreamHost, validateStreamUrl };
export {
  addAllowedRoot,
  getExtraRoots,
  getRootsVersion,
  isPathWithinAllowedRoots,
  setAllowedRoots,
  setRootsChangedHandler
} from './media-server-roots';
export type { AddAllowedRootOptions } from './media-server-roots';

export interface MediaServer {
  port: number;
  token: string;
  close: () => void;
}

// Korzenie biblioteki są wymieniane w całości przy każdej zmianie biblioteki;
// przyznane korzenie (jawnie otwarte pliki/foldery lub katalogi wyjściowe pobrań)
// akumulują się i muszą przetrwać restarty, więc są śledzone osobno i zapisywane.
export function serveFileRange(
  res: http.ServerResponse,
  file: string,
  start: number | null,
  end: number | null,
  label: string
): void {
  const stream =
    start === null || end === null
      ? fs.createReadStream(file)
      : fs.createReadStream(file, { start, end });
  pipeline(stream, res, (err) => {
    if (err && (err as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      logger.warn('media-server', `stream error (${label}) ${file}: ${err.message}`);
    }
  });
}

/**
 * Synchroniczny test, czy ZKANONIZOWANA (realpath) ścieżka leży w którymś z
 * dozwolonych korzeni. Używany m.in. przez handler `onda://` i `media:*Thumbnail`,
 * aby ograniczyć dostęp do plików spoza biblioteki/jawnie przyznanych katalogów.
 */
export function createMediaServer(): Promise<MediaServer> {
  return new Promise((resolve, reject) => {
    const token = crypto.randomUUID();

    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

        const origin = allowedOrigin(req.headers.origin);
        if (req.headers.origin && origin === null) {
          res.writeHead(403);
          res.end('forbidden');
          return;
        }
        if (origin !== null) {
          res.setHeader('access-control-allow-origin', origin);
          res.setHeader('access-control-allow-methods', 'GET, HEAD, OPTIONS');
          res.setHeader(
            'access-control-allow-headers',
            req.headers['access-control-request-headers'] || '*'
          );
          res.setHeader(
            'access-control-expose-headers',
            'content-range, accept-ranges, content-length'
          );
        }

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const pathSeg = url.pathname.replace(/^\/+/, '').split('/')[0] || '';
        if (!pathSeg || !timingSafeEqualString(pathSeg, token)) {
          res.writeHead(403);
          res.end('forbidden');
          return;
        }

        // Proxy zdalnego strumienia: /{token}/stream?url=<https stream url>
        // lub /{token}/stream?provider=<token> (strumień providera, np. MEGA).
        if (url.pathname.replace(/^\/+/, '').split('/')[1] === 'stream') {
          const providerToken = url.searchParams.get('provider');
          if (providerToken) {
            await handleProviderStreamProxy(req, res, providerToken);
            return;
          }
          await handleStreamProxy(req, res, url.searchParams.get('url') || '');
          return;
        }

        // Szybka ścieżka HEAD: zwraca nagłówki bez czytania pliku. MUSI przejść to
        // samo sprawdzenie korzenia co GET — inaczej metadane (istnienie, rozmiar, typ)
        // dowolnego lokalnego pliku były czytelne samym tokenem.
        if (req.method === 'HEAD') {
          const resolved = await resolveAllowedMediaPath(url.searchParams.get('path') || '');
          if (!resolved.ok) {
            res.writeHead(resolved.reason === 'invalid' ? 400 : 403);
            res.end(resolved.reason === 'invalid' ? 'invalid path' : 'forbidden');
            return;
          }
          try {
            const size = await statSize(resolved.path);
            res.writeHead(200, {
              'content-type': getMimeType(resolved.path),
              'content-length': String(size),
              'accept-ranges': 'bytes'
            });
            res.end();
          } catch {
            res.writeHead(404);
            res.end();
          }
          return;
        }

        const rawPath = url.searchParams.get('path') || '';
        if (!rawPath) {
          logger.warn('media-server', 'request missing path param');
          res.writeHead(400);
          res.end('missing path');
          return;
        }

        const resolved = await resolveAllowedMediaPath(rawPath);
        if (!resolved.ok) {
          if (resolved.reason === 'invalid') {
            logger.warn('media-server', `rejected non-absolute path: ${rawPath}`);
            res.writeHead(400);
            res.end('invalid path');
            return;
          }
          logger.warn(
            'media-server',
            `rejected path outside allowed roots: ${rawPath} (roots=${getRootsCount()})`
          );
          res.writeHead(403);
          res.end('forbidden');
          return;
        }
        const realPath = resolved.path;

        const fileSize = await statSize(realPath);
        const contentType = getMimeType(realPath);
        const range = req.headers.range;

        res.setHeader('accept-ranges', 'bytes');
        res.setHeader('content-type', contentType);

        if (range) {
          const suffixMatch = range.match(/^bytes=-(\d+)$/);
          if (suffixMatch) {
            const n = parseInt(suffixMatch[1], 10);
            if (n <= 0 || fileSize === 0) {
              res.writeHead(416);
              res.end();
              return;
            }
            const start = Math.max(fileSize - n, 0);
            const end = fileSize - 1;
            const chunkLen = end - start + 1;
            res.writeHead(206, {
              'content-range': `bytes ${start}-${end}/${fileSize}`,
              'content-length': String(chunkLen)
            });
            serveFileRange(res, realPath, start, end, 'suffix range');
            return;
          }
          const match = range.match(/bytes=(\d+)-(\d*)/);
          if (!match) {
            logger.warn('media-server', `invalid range header: ${range}`);
            res.writeHead(416);
            res.end();
            return;
          }
          const start = parseInt(match[1], 10);
          const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
          if (start > end || start >= fileSize) {
            res.writeHead(416);
            res.end();
            return;
          }
          const chunkLen = end - start + 1;

          res.writeHead(206, {
            'content-range': `bytes ${start}-${end}/${fileSize}`,
            'content-length': String(chunkLen)
          });

          serveFileRange(res, realPath, start, end, 'range');
        } else {
          res.writeHead(200, { 'content-length': String(fileSize) });
          serveFileRange(res, realPath, null, null, 'full');
        }
      } catch (e) {
        const err = e as { message?: string; code?: string };
        logger.error('media-server', `request failed: ${req.method} ${req.url}`, err.message ?? '');
        if (!res.headersSent) {
          res.writeHead(500);
          res.end();
        } else {
          res.destroy();
        }
      }
    });

    server.on('error', (err) => {
      logger.error('media-server', 'server error', err.message);
      reject(err);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ port, token, close: () => server.close() });
    });
  });
}
