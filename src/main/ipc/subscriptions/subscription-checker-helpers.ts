import { readdir } from 'fs/promises';
import { extname, join } from 'path';
import { AUDIO_EXTS, VIDEO_EXTS } from '../../../shared/constants';
import type { Subscription } from '../../../shared/types/online';
import type { IpcDownloadJobInput } from '../../../shared/types/ipc/download';
import { getStore } from '../cover/cover-cache';
import { fetchChannelAll } from '../youtube/youtube-handlers';
import { scProfileSnapshot, sanitizeFileName } from '../soundcloud/soundcloud-client';
import type { OutputFileRef } from './subscription-file-match';

const AUDIO_EXT_SET = new Set(AUDIO_EXTS);
const VIDEO_EXT_SET = new Set(VIDEO_EXTS);
const MAX_BACKFILL_FILES = 20000;
const MAX_BACKFILL_DEPTH = 4;

export type SubPlatform = 'youtube' | 'soundcloud';

export interface ChannelVideoSummary {
  id: string;
  title: string;
  thumbnail: string;
  // Kanoniczny URL strony — ustawiany dla utworów SoundCloud (permalink potrzebny do
  // zadania pobierania; id YT są odtwarzane w URL-e watch).
  url?: string;
}

export interface ChannelSnapshot {
  items: ChannelVideoSummary[];
  thumbnail: string;
  title: string;
}

export interface AutoDownloadSettings {
  enabled: boolean;
  defaultPath: string;
  defaultAudioFormat: string;
  defaultVideoQuality: string;
  filenameTemplate: string;
  defaultKind: string;
  defaultSubs: boolean;
  defaultSubsLangs: string;
  defaultAudioQuality: string;
}

export function platformOf(sub: { platform?: SubPlatform }): SubPlatform {
  return sub.platform === 'soundcloud' ? 'soundcloud' : 'youtube';
}

// Lista plików w katalogu pobrań subskrypcji — do uzupełnienia mapy videoId→ścieżka
// dla pobrań sprzed wprowadzenia `downloadedFiles`.
export async function collectOutputFiles(root: string): Promise<OutputFileRef[]> {
  const out: OutputFileRef[] = [];
  const queue: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];
  while (queue.length > 0 && out.length < MAX_BACKFILL_FILES) {
    const current = queue.shift()!;
    let entries;
    try {
      entries = await readdir(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (out.length >= MAX_BACKFILL_FILES) break;
      if (entry.isDirectory()) {
        if (current.depth < MAX_BACKFILL_DEPTH) {
          queue.push({ dir: join(current.dir, entry.name), depth: current.depth + 1 });
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (!AUDIO_EXT_SET.has(ext) && !VIDEO_EXT_SET.has(ext)) continue;
      out.push({ name: entry.name, path: join(current.dir, entry.name) });
    }
  }
  return out;
}

// Pobiera WSZYSTKIE wideo kanału w JEDNYM wywołaniu `--flat-playlist -J`
// (bez stronicowania) — dzięki temu „sprawdź kanał" nie wydaje dziesiątek
// osobnych procesów yt-dlp. Dla SC — jeden snapshot profilu przez api-v2
// (paginacja do cap po stronie klienta).
export async function fetchAllChannelVideos(
  channelId: string,
  platform: SubPlatform
): Promise<ChannelSnapshot> {
  if (platform === 'soundcloud') {
    const res = await scProfileSnapshot(`https://soundcloud.com/${channelId}`, 200);
    return {
      items: res.items.map((item) => ({
        id: item.id,
        title: item.title,
        thumbnail: item.thumbnail || '',
        url: item.url
      })),
      thumbnail: res.channel.thumbnail || '',
      title: res.channel.title || ''
    };
  }
  const url = `https://www.youtube.com/channel/${channelId}`;
  const res = await fetchChannelAll({ url, tab: 'videos' });
  const out: ChannelVideoSummary[] = res.items.map((item) => ({
    id: item.id,
    title: item.title,
    thumbnail: item.thumbnail || ''
  }));
  return {
    items: out,
    thumbnail: res.channel?.thumbnail || '',
    title: res.channel?.title || ''
  };
}

export async function readAutoDownloadSettings(): Promise<AutoDownloadSettings> {
  try {
    const store = await getStore();
    const download = store.get('download') as
      | {
          autoDownloadSubscriptions?: boolean;
          defaultPath?: string;
          defaultAudioFormat?: string;
          defaultAudioQuality?: string;
          defaultVideoQuality?: string;
          filenameTemplate?: string;
          defaultKind?: string;
          defaultSubs?: boolean;
          defaultSubsLangs?: string;
        }
      | undefined;
    return {
      enabled: !!download?.autoDownloadSubscriptions,
      defaultPath: download?.defaultPath || '',
      defaultAudioFormat: download?.defaultAudioFormat || 'mp3',
      defaultVideoQuality: download?.defaultVideoQuality || 'best',
      filenameTemplate: download?.filenameTemplate || '{title} - {artist}',
      defaultKind: download?.defaultKind || 'audio',
      defaultSubs: !!download?.defaultSubs,
      defaultSubsLangs: download?.defaultSubsLangs || 'pl,en',
      defaultAudioQuality: download?.defaultAudioQuality || 'best'
    };
  } catch {
    return {
      enabled: false,
      defaultPath: '',
      defaultAudioFormat: 'mp3',
      defaultVideoQuality: 'best',
      filenameTemplate: '{title} - {artist}',
      defaultKind: 'audio',
      defaultSubs: false,
      defaultSubsLangs: 'pl,en',
      defaultAudioQuality: 'best'
    };
  }
}

export function buildSoundCloudDownloadJobs(
  items: readonly ChannelVideoSummary[],
  sub: Subscription,
  channelTitle: string,
  config: AutoDownloadSettings
): IpcDownloadJobInput[] {
  // SC: progressive MP3 przez api-v2 — job soundcloud rozwiązuje świeży
  // podpisany URL przy każdej próbie. Okładki/napisy/tagi pominięte
  // (surowe MP3 128 kbps).
  return items.map((i) => ({
    url: i.url || `https://soundcloud.com/${sub.channelId}`,
    title: i.title,
    thumbnail: i.thumbnail,
    kind: 'audio' as const,
    format: 'mp3',
    quality: '',
    outputDir: sub.downloadPrefs?.outputDir || config.defaultPath,
    filenameTemplate: sub.downloadPrefs?.filenameTemplate || config.filenameTemplate,
    videoId: i.id,
    channelId: sub.channelId,
    channelTitle,
    addToLibrary: sub.downloadPrefs?.addToLibrary,
    source: {
      mode: 'soundcloud' as const,
      fileName: `${sanitizeFileName(i.title)}.mp3`
    }
  }));
}

export function buildYouTubeDownloadJobs(
  items: readonly ChannelVideoSummary[],
  sub: Subscription,
  config: AutoDownloadSettings
): IpcDownloadJobInput[] {
  // Publiczne filmy można pobierać anonimowo; yt-dlp zgłasza konkretny
  // błąd dla treści z ograniczeniem wiekowym / prywatnych / tylko dla członków, który
  // menedżer pobierania klasyfikuje i pokazuje w UI.
  return items.map((i) => ({
    url: `https://www.youtube.com/watch?v=${i.id}`,
    title: i.title,
    thumbnail: i.thumbnail,
    kind: (sub.downloadPrefs?.kind || config.defaultKind) as 'audio' | 'video',
    format: sub.downloadPrefs?.format || config.defaultAudioFormat,
    quality: sub.downloadPrefs?.quality || config.defaultVideoQuality,
    outputDir: sub.downloadPrefs?.outputDir || config.defaultPath,
    filenameTemplate: sub.downloadPrefs?.filenameTemplate || config.filenameTemplate,
    videoId: i.id,
    channelId: sub.channelId,
    channelTitle: sub.channelTitle,
    audioQuality: sub.downloadPrefs?.audioQuality || config.defaultAudioQuality,
    audioLanguage: sub.downloadPrefs?.audioLanguage,
    cover: sub.downloadPrefs?.cover,
    subsLangs:
      sub.downloadPrefs?.subsLangs ?? (config.defaultSubs ? config.defaultSubsLangs : undefined),
    subsFormat: sub.downloadPrefs?.subsFormat,
    subsMode: sub.downloadPrefs?.subsMode,
    subsFolder: sub.downloadPrefs?.subsFolder,
    metaOverride: sub.downloadPrefs?.metaOverride,
    sponsorBlock: sub.downloadPrefs?.sponsorBlock,
    trimStart: sub.downloadPrefs?.trimStart,
    trimEnd: sub.downloadPrefs?.trimEnd,
    addToLibrary: sub.downloadPrefs?.addToLibrary
  }));
}
