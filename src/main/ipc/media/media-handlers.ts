import { handleIpc } from '../typed-handle';
import { stat, realpath } from 'fs/promises';
import { dirname } from 'path';
import { clearCoverCache } from '../cover/cover-cache';
import { errMsg } from '../../../shared/helpers';
import { logger } from '../../../shared/logger';
import { runCommand } from '../../utils/exec';
import { isReadableMediaPath } from '../../media/read-access';
import { resolveBin } from '../../binaries';
import { notifyMissingFile } from '../../utils/missing-file-notifier';
import { getThumbnail, batchThumbnails } from './media-thumbnails';
import { getWaveform } from './waveform';
import {
  transcodeAudioChunk,
  transcodeAudio,
  transcodeVideo,
  cleanupOldTranscodes
} from './media-transcode';
import { isSafeAbsolutePath, isSafeStringArray } from '../../utils/validate';
import { mapLimit } from '../../utils/map-limit';
import { isProtectedPath, isSensitivePath, isSystemTempPath } from '../../path-policy';
import { isPathWithinAllowedRoots, addAllowedRoot } from '../../media/media-server';
import type { IpcTranscodeProgress } from '../../../shared/types/ipc/media';
import { getDuration } from './media-metadata';
import { registerMediaTagHandlers } from './media-tag-handlers';
export { getDuration, MAX_COVER_BYTES, writeCoverToAudioFile } from './media-metadata';

// Miniatury systemowe (`nativeImage.createThumbnailFromPath`) potrafią wyrenderować
// podgląd PDF-ów i dokumentów Office, więc przejęty renderer mógłby odczytać dowolny
// plik na dysku. Ograniczamy je do zkanonizowanych ścieżek w dozwolonych korzeniach
// serwera mediów (biblioteka + jawnie przyznane katalogi).
async function isThumbnailPathAllowed(filePath: string): Promise<boolean> {
  try {
    return isPathWithinAllowedRoots(await realpath(filePath));
  } catch (e) {
    // Miniatura to jawne zapytanie o element biblioteki/eksploratora — brak
    // pliku jest dobrą okazją, żeby usunąć nieaktualny wpis, zamiast pytać
    // o niego w kółko. Inne błędy (np. brak uprawnień) nie oznaczają braku pliku.
    if ((e as NodeJS.ErrnoException | null)?.code === 'ENOENT') notifyMissingFile(filePath);
    return false;
  }
}

export function registerMediaHandlers(): void {
  handleIpc(
    'media:getThumbnail',
    async (_event, filePath: string, maxSize: number = 320): Promise<string | null> => {
      if (!isSafeAbsolutePath(filePath)) return null;
      if (!(await isThumbnailPathAllowed(filePath))) return null;
      return getThumbnail(filePath, maxSize);
    }
  );

  handleIpc(
    'media:batchThumbnails',
    async (_event, files: string[], maxSize: number = 320): Promise<Record<string, string>> => {
      if (!isSafeStringArray(files)) return {};
      // Bound both the work and the array: a compromised renderer could
      // otherwise ask for tens of thousands of realpath+thumbnail operations.
      const limited = files.slice(0, 2000);
      const checked = await mapLimit(limited, 16, async (file) => {
        if (!isSafeAbsolutePath(file)) return null;
        return (await isThumbnailPathAllowed(file)) ? file : null;
      });
      const allowed = checked.filter((file): file is string => !!file);
      return batchThumbnails(allowed, maxSize);
    }
  );

  registerMediaTagHandlers();

  handleIpc(
    'media:checkAudioCodec',
    async (_event, filePath: string): Promise<{ codec: string; supported: boolean } | null> => {
      if (!isSafeAbsolutePath(filePath)) return null;
      if (!isReadableMediaPath(filePath)) return null;
      try {
        const ffprobe = (await resolveBin('ffprobe')) || 'ffprobe';
        const stdout = await runCommand(
          ffprobe,
          [
            '-v',
            'quiet',
            '-select_streams',
            'a:0',
            '-show_entries',
            'stream=codec_name',
            '-of',
            'csv=p=0',
            '--',
            filePath
          ],
          { timeout: 15000 }
        );
        const codec = stdout.trim().toLowerCase();
        // Plik bez ścieżki audio (np. nieme wideo) nie ma czego transkodować.
        // Wcześniej pusty wynik dawał `supported: false`, co wyciszało wideo
        // i uruchamiało ffmpeg z `-map 0:a:0`, kończąc się błędem.
        if (!codec) return null;
        const supported = [
          'aac',
          'mp3',
          'mp2',
          'opus',
          'vorbis',
          'flac',
          'pcm_s16le',
          'pcm_s16be',
          'pcm_s24le',
          'pcm_f32le'
        ].includes(codec);
        // Uwaga: alac/truehd są celowo POZA listą — Chromium ich nie dekoduje,
        // więc muszą iść przez transkodowanie (inaczej wideo bez dźwięku).
        return { codec, supported };
      } catch (e) {
        logger.warn('media', `checkAudioCodec failed for ${filePath}`, e);
        return null;
      }
    }
  );

  handleIpc(
    'media:transcodeAudioChunk',
    async (
      _event,
      filePath: string,
      startTime: number,
      duration: number
    ): Promise<string | null> => {
      if (!isSafeAbsolutePath(filePath)) return null;
      if (!isReadableMediaPath(filePath)) return null;
      return transcodeAudioChunk(filePath, startTime, duration);
    }
  );

  handleIpc('media:transcodeAudio', async (_event, filePath: string): Promise<string | null> => {
    if (!isSafeAbsolutePath(filePath)) return null;
    if (!isReadableMediaPath(filePath)) return null;
    return transcodeAudio(filePath);
  });

  handleIpc('media:transcodeVideo', async (event, filePath: string): Promise<string | null> => {
    if (!isSafeAbsolutePath(filePath)) return null;
    if (!isReadableMediaPath(filePath)) return null;
    const sender = event.sender;
    if (typeof sender?.send !== 'function') return transcodeVideo(filePath);
    // Czas trwania jest potrzebny tylko do procentów; ffprobe i tak jest cache'owany.
    const durationSec = await getDuration(filePath);
    return transcodeVideo(filePath, {
      durationSec,
      onProgress: (progress) => {
        if (sender.isDestroyed()) return;
        const payload: IpcTranscodeProgress = { path: filePath, ...progress };
        sender.send('media:transcodeVideo:progress', payload);
      }
    });
  });

  // posprzątaj stare transkodowane pliki przy starcie
  cleanupOldTranscodes();

  // Przyznaje serwerowi mediów dostęp do folderu pliku (lub do samego folderu),
  // wywoływane przez renderer, gdy użytkownik jawnie otwiera plik mediów.
  //
  // Nadanie jest zapisywane, więc nie może być sposobem na wręczenie serwerowi mediów
  // (a więc i przejętemu rendererowi) katalogu systemowego. `extraRoots` to
  // zwykła lista ścieżek bez innej bramy, więc poniższe sprawdzenia są wszystkim, co
  // dzieli wywołującego od dostępu do odczytu tego, co może otworzyć proces main.
  handleIpc('media:grantAccess', async (_event, filePath: unknown): Promise<boolean> => {
    if (!isSafeAbsolutePath(filePath)) return false;
    let real: string;
    try {
      // Symlink może wskazywać do profilu/`.ssh`; polityka musi dotyczyć celu.
      real = await realpath(filePath);
    } catch (e) {
      logger.warn('media', `media:grantAccess rejected missing path: ${filePath}`);
      if ((e as NodeJS.ErrnoException | null)?.code === 'ENOENT') notifyMissingFile(filePath);
      return false;
    }
    if (!isSystemTempPath(real) && (isProtectedPath(real) || isSensitivePath(real))) {
      logger.warn('media', `media:grantAccess rejected protected path: ${real}`);
      return false;
    }
    // Plik z biblioteki jest już objęty rootem; dopisywanie jego katalogu do
    // `extraRoots` zużywałoby limit 200 bez potrzeby.
    if (isReadableMediaPath(real)) return true;
    // Nadanie dla czegoś, czego nie ma, może tylko rozdąć allowlistę, więc
    // jest odrzucane od razu. Istnienie to także jedyny dowód, jaki ma
    // proces main, że to prawdziwy plik mediów, a nie zgadywanie.
    let isFile: boolean;
    try {
      isFile = (await stat(real)).isFile();
    } catch (e) {
      logger.warn('media', `media:grantAccess rejected missing path: ${real}`);
      if ((e as NodeJS.ErrnoException | null)?.code === 'ENOENT') notifyMissingFile(real);
      return false;
    }

    // Katalog zawierający to, czego odtwarzanie faktycznie potrzebuje. Dodawanie samego
    // pliku jako rootu jest przydatne tylko, gdy nic innego go nie obejmuje, a dodawanie
    // obu podwajało listę w typowym przypadku jednego utworu w folderze.
    const parent = dirname(real);
    if (!isFile) {
      return addAllowedRoot(real, { external: true });
    }
    const parentAdded = await addAllowedRoot(parent, { external: true });
    if (parentAdded) return true;
    // Rodzic jest już nadany lub lista jest pełna — sam plik wciąż
    // wystarczy, aby odtworzyć ten jeden utwór.
    return addAllowedRoot(real, { external: true });
  });

  handleIpc('media:getDuration', async (_event, filePath: string): Promise<number> => {
    if (!isSafeAbsolutePath(filePath)) return 0;
    if (!isReadableMediaPath(filePath)) return 0;
    try {
      return await getDuration(filePath);
    } catch (err) {
      logger.warn('media', `media:getDuration failed for ${filePath}: ${err}`);
      return 0;
    }
  });

  handleIpc(
    'media:getWaveform',
    async (_event, filePath: unknown, durationSec?: unknown): Promise<number[]> => {
      if (!isSafeAbsolutePath(filePath)) return [];
      if (!isReadableMediaPath(filePath)) return [];
      const duration =
        typeof durationSec === 'number' && Number.isFinite(durationSec) ? durationSec : 0;
      try {
        return await getWaveform(filePath, duration);
      } catch (err) {
        logger.warn('media', `media:getWaveform failed for ${filePath}: ${err}`);
        return [];
      }
    }
  );

  // Wsadowe pobieranie długości (plan 1.7): masowe kolejkowanie kiedyś odpalało jedno wywołanie IPC
  // na utwór. Ograniczona współbieżność nie pozwala procesowi main uruchamiać setek
  // parsowań naraz.
  handleIpc(
    'media:batchDurations',
    async (_event, paths: string[]): Promise<Record<string, number>> => {
      const out: Record<string, number> = {};
      if (!Array.isArray(paths)) return out;
      const safe = paths
        .filter(
          (p): p is string =>
            typeof p === 'string' && isSafeAbsolutePath(p) && isReadableMediaPath(p)
        )
        .slice(0, 2000);
      let cursor = 0;
      const workers = Array.from({ length: Math.min(8, safe.length) }, async () => {
        while (cursor < safe.length) {
          const p = safe[cursor++];
          try {
            out[p] = await getDuration(p);
          } catch {
            out[p] = 0;
          }
        }
      });
      await Promise.all(workers);
      return out;
    }
  );

  handleIpc('coverCache:clear', async () => {
    try {
      const r = await clearCoverCache();
      return { success: true, removed: r.removed, bytesFreed: r.bytesFreed };
    } catch (e) {
      return { success: false, error: errMsg(e) };
    }
  });
}
