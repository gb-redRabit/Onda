import { readFile, stat } from 'fs/promises';
import { extname, join } from 'path';
import { loadMusicMetadata } from '../../utils/lazy-music-metadata';
import {
  getCachedDuration,
  setCachedDuration,
  deleteCachedDuration,
  invalidateCachedCover,
  PERSISTENT_COVER_DIR
} from '../cover/cover-cache';
import { readCoverMap, writeCoverMap } from '../cover/cover-map';
import { safeUnlink } from '../../utils/fs-atomic';
import { errMsg } from '../../../shared/helpers';
import { logger } from '../../../shared/logger';
import { runCommand } from '../../utils/exec';
import { isProtectedAppDataPath } from '../../utils/app-data';
import { resolveBin } from '../../binaries';
import { VIDEO_EXTS } from '../../../shared/constants';
import { isProtectedPath } from '../../path-policy';
import { coverEmbedSupported, embedCover } from '../../media/cover-embed';
import type { AudioTagField } from '../../../shared/types/tools';

// Mutujące operacje plikowe (zmiana nazwy, tagi, okładka) muszą przejść tę samą
// politykę co destrukcyjne kanały `fs:*`: odrzucamy wyłącznie korzenie wolumenów i
// katalogi systemowe (`isProtectedPath`). NIE używamy tu `isSensitivePath` — ta
// dotyczy przyznawania dostępu mediów (dane logowania), a nie prawa użytkownika do
// zarządzania własnymi plikami (np. `AppData\Local\Temp`).
export function isProtectedTarget(filePath: string): boolean {
  // Sam plik wystarczy: polityka dopasowuje katalogi systemowe po prefiksie,
  // a korzeń wolumenu obejmuje plik o jednym segmencie. Sprawdzanie `dirname`
  // blokowało legalne pliki bezpośrednio w folderach najwyższego poziomu
  // (`D:\Wideo\song.mp3`), bo `D:\Wideo` jest dzieckiem korzenia dysku.
  return isProtectedAppDataPath(filePath) || isProtectedPath(filePath);
}

// Tylko tekstowe ramki ID3. `node-id3` traktuje string `image` jako ścieżkę do
// wczytania z dysku, więc dowolny klucz z żądania renderera był wektorem
// eksfiltracji plików (np. `{ image: 'C:\\Users\\...\\id_rsa' }`).
export const ALLOWED_ID3_TEXT_TAGS = new Set([
  'title',
  'artist',
  'album',
  'albumArtist',
  'performerInfo',
  'year',
  'genre',
  'track',
  'trackNumber',
  'partOfSet',
  'discNumber',
  'composer',
  'publisher',
  'bpm',
  'comment',
  'copyright'
]);

// `writeAudioTags` (ffmpeg) obsługuje tylko te pola; reszta ramek ID3 jest
// bezpieczna wyłącznie w MP3. Mapowanie trzyma zgodność z `buildId3Tags`.
export const ID3_TO_AUDIO_TAG_FIELD: Readonly<Record<string, AudioTagField>> = {
  title: 'title',
  artist: 'artist',
  album: 'album',
  albumArtist: 'albumArtist',
  performerInfo: 'albumArtist',
  genre: 'genre',
  year: 'year',
  track: 'track',
  trackNumber: 'track',
  partOfSet: 'disc',
  discNumber: 'disc'
};

export const ALLOWED_COVER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp']);
export const MAX_COVER_BYTES = 20 * 1024 * 1024;

// Rozszerzenie nie wystarcza: przejęty renderer mógł skopiować sekret do
// `tmp/x.jpg`. Sprawdzamy sygnaturę, zanim bajty trafią do tagu.
function looksLikeImage(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true; // JPEG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true; // PNG
  }
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) return true; // BMP
  if (buffer.toString('ascii', 0, 4) === 'GIF8') return true; // GIF
  return (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  );
}

const VIDEO_EXT_SET = new Set(VIDEO_EXTS);

async function probeDuration(filePath: string): Promise<number> {
  const ffprobe = (await resolveBin('ffprobe')) || 'ffprobe';
  const stdout = await runCommand(
    ffprobe,
    ['-v', 'quiet', '-show_entries', 'format=duration', '-of', 'csv=p=0', '--', filePath],
    { timeout: 10000 }
  );
  return parseFloat(stdout.trim()) || 0;
}

async function rememberDuration(filePath: string, duration: number): Promise<number> {
  const s = await stat(filePath).catch(() => null);
  if (s) setCachedDuration(filePath, { duration, mtimeMs: s.mtimeMs });
  return duration;
}

export async function getDuration(filePath: string): Promise<number> {
  const cached = getCachedDuration(filePath);
  if (cached) {
    try {
      const { mtimeMs } = await stat(filePath);
      if (mtimeMs <= cached.mtimeMs) return cached.duration;
    } catch {
      // plik zniknął — przechodzimy dalej i sondujemy ponownie
    }
    deleteCachedDuration(filePath);
  }

  // music-metadata nie zna wszystkich kontenerów wideo (np. AVI kończy się
  // UnsupportedFileTypeError), a ffprobe i tak jest dla nich źródłem prawdy.
  // Dla wideo pytamy go od razu — bez fałszywego ostrzeżenia przy każdym pliku.
  if (VIDEO_EXT_SET.has(extname(filePath).toLowerCase())) {
    try {
      return await rememberDuration(filePath, await probeDuration(filePath));
    } catch (e) {
      logger.warn('media', `ffprobe duration failed for ${filePath}`, e);
      return 0;
    }
  }

  try {
    const { parseFile } = await loadMusicMetadata();
    const meta = await parseFile(filePath, { duration: true });
    return await rememberDuration(filePath, meta.format?.duration || 0);
  } catch (e) {
    logger.warn('media', `music-metadata failed for ${filePath}`, e);
    try {
      return await rememberDuration(filePath, await probeDuration(filePath));
    } catch (e2) {
      logger.warn('media', `ffprobe duration failed for ${filePath}`, e2);
      return 0;
    }
  }
}

// Wspólny writer okładek używany zarówno przez handler IPC `media:writeCover`, jak i przez
// pipeline pobierania (własne pliki okładek / wyodrębnione klatki). Wbudowuje
// obraz w tagi ID3 i unieważnia cache okładek dla pliku.
export async function writeCoverToAudioFile(
  filePath: string,
  imageSource: number[] | string,
  mimeOverride?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    // Okładkę osadzamy TYLKO w kontenerach, które ją bezpiecznie przyjmą. Wcześniej
    // NodeID3 był wołany bezwarunkowo i dla m4a/flac/opus doklejał blok ID3 na
    // początku pliku, uszkadzając kontener. `embedCover` dobiera metodę (ID3 vs
    // ffmpeg `attached_pic`) lub rzuca dla nieobsługiwanych formatów.
    if (!coverEmbedSupported(filePath)) {
      return {
        success: false,
        error: `cover embedding unsupported for ${extname(filePath).toLowerCase() || 'unknown'}`
      };
    }
    let imageBuffer: Buffer;
    let mime = 'image/jpeg';
    if (typeof imageSource === 'string') {
      imageBuffer = await readFile(imageSource);
      const ext = extname(imageSource).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.bmp': 'image/bmp'
      };
      mime = mimeMap[ext] || 'image/jpeg';
    } else {
      imageBuffer = Buffer.from(imageSource);
      if (mimeOverride) mime = mimeOverride;
    }
    if (imageBuffer.length === 0 || imageBuffer.length > MAX_COVER_BYTES) {
      return { success: false, error: 'Invalid image data' };
    }
    if (typeof imageSource === 'string' && !looksLikeImage(imageBuffer)) {
      return { success: false, error: 'Invalid image data' };
    }
    await embedCover(filePath, { buffer: imageBuffer, mime });
    invalidateCachedCover(filePath);
    // Mapa okładek żyje we własnym pliku JSON (`cover-map`), NIE w szyfrowanym
    // electron-store — wcześniej ta gałąź przepisywała całą konfigurację przy każdej
    // aktualizacji okładki.
    const cacheMap = await readCoverMap();
    const old = cacheMap[filePath];
    if (old) {
      await safeUnlink(join(PERSISTENT_COVER_DIR, old.cacheFile));
      delete cacheMap[filePath];
      await writeCoverMap(cacheMap);
    }
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: errMsg(e) };
  }
}
