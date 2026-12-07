import { ipcMain } from 'electron';
import type { PresenceKind, PresenceState } from '../../shared/types/discord';
import { handleIpc } from '../ipc/typed-handle';
import { configureDiscord, getDiscordStatus, updatePresence } from './rich-presence';
import { normalizeCoverQuery, resolveCoverUrl } from './cover-lookup';
import { resolveLocalCover } from './cover-upload';
import { getStore } from '../ipc/cover/cover-cache';

const KINDS = new Set<PresenceKind>(['audio', 'video', 'stream']);

function optionalText(value: unknown, max = 256): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text ? text.slice(0, max) : undefined;
}

function nonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Normalizuje ładunek z renderera — nic nie ufamy jego kształtowi. */
export function sanitizePresence(value: unknown): PresenceState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const kind =
    typeof input.kind === 'string' && KINDS.has(input.kind as PresenceKind)
      ? (input.kind as PresenceKind)
      : 'audio';
  const state: PresenceState = {
    title: optionalText(input.title) ?? 'Unknown',
    kind,
    isPlaying: input.isPlaying === true
  };
  const artist = optionalText(input.artist);
  if (artist) state.artist = artist;
  const album = optionalText(input.album);
  if (album) state.album = album;
  const coverUrl = optionalText(input.coverUrl, 512);
  if (coverUrl && /^https?:\/\//.test(coverUrl)) state.coverUrl = coverUrl;
  const positionSec = nonNegative(input.positionSec);
  if (positionSec !== undefined) state.positionSec = positionSec;
  const durationSec = nonNegative(input.durationSec);
  if (durationSec !== undefined) state.durationSec = durationSec;
  return state;
}

export function registerDiscordHandlers(): void {
  handleIpc('discord:configure', async (_event, options: unknown): Promise<void> => {
    configureDiscord(options);
  });
  handleIpc('discord:getStatus', () => getDiscordStatus());
  handleIpc('discord:resolveCover', async (_event, query: unknown): Promise<string | null> => {
    const normalized = normalizeCoverQuery(query);
    return normalized ? resolveCoverUrl(normalized) : null;
  });
  handleIpc(
    'discord:resolveLocalCover',
    async (_event, filePath: unknown): Promise<string | null> => {
      // Opt-in jest egzekwowany w main, nie tylko w rendererze: bez tego
      // przejęty renderer wysyłał prywatne okładki/klatki do publicznego catbox.
      const general = (await getStore()).get('general') as
        { discordUploadLocalCovers?: boolean } | undefined;
      if (general?.discordUploadLocalCovers !== true) return null;
      return resolveLocalCover(filePath);
    }
  );
  ipcMain.on('discord:update', (_event, state: unknown) => {
    updatePresence(sanitizePresence(state));
  });
}
