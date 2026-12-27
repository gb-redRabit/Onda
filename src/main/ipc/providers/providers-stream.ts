import http from 'node:http';
import https from 'node:https';
import { logger } from '../../../shared/logger';
import { createPinnedLookup, resolveNetworkTarget } from '../network-target';
import type { ResolvedNetworkTarget } from '../network-target';
import type { ProviderStreamRange } from '../../media/media-server-stream-registry';

const MAX_STREAM_REDIRECTS = 5;
const STREAM_UPSTREAM_TIMEOUT_MS = 30_000;

export async function openHttpStream(
  url: string,
  headers: Record<string, string>,
  range?: ProviderStreamRange,
  fallbackMime?: string
): Promise<{ stream: NodeJS.ReadableStream; mime?: string; size?: number }> {
  const baseHeaders: Record<string, string> = { ...headers };
  if (range) baseHeaders.Range = `bytes=${range.start}-${range.end ?? ''}`;
  let currentUrl = url;
  let reqHeaders = baseHeaders;

  for (let hop = 0; hop <= MAX_STREAM_REDIRECTS; hop++) {
    // Walidacja SSRF ORAZ PRZYPIĘCIE połączenia do zwalidowanych adresów IP.
    // Wcześniej walidowano `resolveNetworkTarget`, ale połączenie szło przez globalny
    // `fetch()`, który samodzielnie rozwiązuje DNS — domena kontrolowana przez
    // atakującego mogła zwrócić publiczny adres przy walidacji, a prywatny przy
    // połączeniu (DNS-rebinding → dostęp do loopback/LAN/metadanych).
    const target = await resolveNetworkTarget(currentUrl);
    const res = await openPinnedStream(target, reqHeaders);
    const status = res.statusCode ?? 0;
    const location = res.headers.location;
    if (status >= 300 && status < 400 && location) {
      res.resume();
      if (hop === MAX_STREAM_REDIRECTS) throw new Error('Too many redirects');
      const nextUrl = new URL(location, currentUrl).toString();
      // Przy zmianie originu zdejmij WSZYSTKIE nagłówki wywołującego (Cookie,
      // Authorization, Referer, podszywany UA), a nie tylko dwa pierwsze.
      if (new URL(nextUrl).origin !== new URL(currentUrl).origin) reqHeaders = {};
      currentUrl = nextUrl;
      continue;
    }
    if (status !== 200 && status !== 206) {
      res.resume();
      throw new Error(`HTTP ${status}`);
    }
    const upstreamCt = res.headers['content-type'] || '';
    logger.info(
      'providers',
      `stream upstream ${status} ct=${upstreamCt || '?'} host=${(() => {
        try {
          return new URL(currentUrl).hostname;
        } catch {
          return '?';
        }
      })()}`
    );
    // Preferuj konkretny typ multimedialny z upstreamu; inaczej użyj podpowiedzi z rozszerzenia
    // (PikPak/MEGA często serwują `application/octet-stream`, którego <video> nie odtworzy).
    const mime = /^(video|audio|image)\//i.test(upstreamCt)
      ? upstreamCt
      : fallbackMime || upstreamCt || 'application/octet-stream';
    const contentRange = res.headers['content-range'] || '';
    const size =
      Number(contentRange.split('/')[1] || res.headers['content-length'] || 0) || undefined;
    return { stream: res, mime, size };
  }
  throw new Error('Too many redirects');
}

// Otwiera strumień przez `http(s).request` z przypiętym DNS (`createPinnedLookup`),
// więc połączenie trafia dokładnie w adresy zwalidowane przez `resolveNetworkTarget`.
function openPinnedStream(
  target: ResolvedNetworkTarget,
  headers: Record<string, string>
): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const transport = target.url.protocol === 'https:' ? https : http;
    const req = transport.request(
      target.url,
      { method: 'GET', headers, lookup: createPinnedLookup(target.addresses) },
      resolve
    );
    req.setTimeout(STREAM_UPSTREAM_TIMEOUT_MS, () => {
      req.destroy(new Error('upstream timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

// Czeka na pierwszy bajt strumienia, żeby wykryć błąd providera (np. limit) ZANIM
// odtwarzacz przejmie widok. Timeout uznajemy za sukces (nie blokujemy odtwarzania).
export function probeReadable(stream: NodeJS.ReadableStream, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (err?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        (stream as import('stream').Readable).destroy?.();
      } catch {
        /* już zamknięty */
      }
      if (err) reject(err);
      else resolve();
    };
    const timer = setTimeout(() => done(), timeoutMs);
    stream.once('data', () => done());
    stream.once('end', () => done());
    stream.once('error', (e) => done(e instanceof Error ? e : new Error(String(e))));
  });
}
