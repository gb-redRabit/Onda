import { CHROME_USER_AGENT } from '../../../shared/constants';
import { loadSources } from './sources-store';
import { resolveSourceHeaders } from '../generic-fetch';
import { scrapePlayerUrl } from '../player-scraper';
import { resolveNetworkTarget, privateNetworkAllowedForTarget } from '../network-target';
import { addDownloadJobs } from '../../downloads/download-manager';
import type { IpcDownloadJobInput, IpcDownloadTask } from '../../../shared/types/ipc';
import { logger } from '../../../shared/logger';
import { mapLimit } from '../../utils/map-limit';

// Concurrency for validating/queueing source items (DNS + scrape per item).
const ENQUEUE_CONCURRENCY = 6;

/** Validates and enqueues source download jobs, applying saved-source trust rules. */
export async function enqueueSourceDownloads(
  inputs: IpcDownloadJobInput[],
  sourcesFile: string
): Promise<IpcDownloadTask[]> {
  const list = Array.isArray(inputs)
    ? inputs.filter((i) => i && typeof i.url === 'string' && typeof i.title === 'string')
    : [];
  if (!list.length) return [];
  try {
    // Validate every source URL before handing it to the downloader. Private targets
    // require explicit per-source trust; one bad item does not block the valid ones in
    // a bulk queue. Limited concurrency avoids blocking the whole batch on sequential
    // DNS + scrape per item.
    const trustedOrigins = new Map<string, string>();
    // Origin of EVERY saved source's base URL — used to bind API keys.
    const baseOrigins = new Map<string, string>();
    for (const source of await loadSources(sourcesFile)) {
      if (source.baseUrl) {
        try {
          baseOrigins.set(source.id, new URL(source.baseUrl).origin);
        } catch {
          // invalid baseUrl grants nothing
        }
      }
      if (!source.allowPrivateNetwork || !source.baseUrl) continue;
      try {
        trustedOrigins.set(source.id, new URL(source.baseUrl).origin);
      } catch {
        // invalid baseUrl grants nothing
      }
    }
    const safeList = (
      await mapLimit(list, ENQUEUE_CONCURRENCY, async (input) => {
        try {
          // Private network trust is bound to the saved source ORIGIN, not just its id:
          // otherwise a trusted source could be paired with any loopback/LAN/metadata address.
          const sourceId = input.source?.sourceId;
          const trustedOrigin =
            typeof sourceId === 'string' ? trustedOrigins.get(sourceId) : undefined;
          const allowPrivateNetwork = trustedOrigin
            ? privateNetworkAllowedForTarget(input.url, trustedOrigin, true)
            : false;
          if (input.source) {
            input.source = { ...input.source, allowPrivateNetwork };
          }
          await resolveNetworkTarget(input.url, { allowPrivateNetwork });

          // Fallback for player embeds yt-dlp cannot resolve itself.
          if (input.source?.mode === 'ytdlp' && /^https:\/\//i.test(input.url)) {
            // Send API key ONLY when the target has the saved source's origin —
            // previously renderer apiKeyId/headerName could be paired with any public URL
            // and exfiltrate credentials.
            const targetOrigin = new URL(input.url).origin;
            const boundOrigin =
              typeof sourceId === 'string' ? baseOrigins.get(sourceId) : undefined;
            const authHeaders =
              boundOrigin && targetOrigin === boundOrigin
                ? await resolveSourceHeaders(input.source.apiKeyId, input.source.headerName)
                : {};
            const scraped = await scrapePlayerUrl(input.url, authHeaders, allowPrivateNetwork);
            if (scraped) {
              input.url = scraped.url;
              if (scraped.kind === 'hls') {
                input.source = {
                  ...input.source,
                  mode: 'ytdlp',
                  headers: {
                    ...(input.source.headers || {}),
                    Referer: scraped.referer,
                    'User-Agent': CHROME_USER_AGENT
                  }
                };
              } else {
                input.source = { ...input.source, mode: 'http' };
              }
            }
          }
          return input;
        } catch (e) {
          logger.warn('sources', `blocked download target for ${input.title}`, e);
          return null;
        }
      })
    ).filter((i): i is IpcDownloadJobInput => i !== null);
    return await addDownloadJobs(safeList);
  } catch (e) {
    logger.warn('sources', 'sources:enqueue failed', e);
    return [];
  }
}
