import { handleIpc } from './typed-handle';
import type { IpcArgs, IpcInvokeChannel, IpcResult } from '../../shared/ipc/contract';
import { readdir, readFile, mkdir, unlink } from 'fs/promises';
import { join, extname, basename, dirname } from 'path';
import { getTempDir } from './cover/cover-cache';
import { resolveBin } from '../binaries';
import { logger } from '../../shared/logger';
import { runCommand } from '../utils/exec';
import { isNonNegativeInt } from '../../shared/helpers';
import { isSafeAbsolutePath } from '../utils/validate';
import { isReadableMediaPath } from '../media/read-access';
import {
  readTextFileWithinBounds,
  SUBTITLE_EXTS,
  SUBTITLE_MAX_BYTES
} from '../utils/read-text-file';
import { fontCacheStats, clearFontCache } from './font-cache';
import { extractSubtitleAttachments } from './subtitle-attachments';
import { uniqueId } from '../utils/ids';

// Prosty semafor: te kanały spawnują ffprobe/ffmpeg, więc przejęty renderer mógł
// nimi zalewać system procesami. Limit współbieżności jest globalny (nie per okno),
// bo zasobem jest proces, nie wywołujący.
const MAX_SUBTITLE_PROCS = 4;
let subtitleProcs = 0;
const subtitleWaiters: Array<() => void> = [];

async function withSubtitleSlot<T>(task: () => Promise<T>): Promise<T> {
  if (subtitleProcs >= MAX_SUBTITLE_PROCS) {
    await new Promise<void>((resolve) => subtitleWaiters.push(resolve));
  }
  subtitleProcs++;
  try {
    return await task();
  } finally {
    subtitleProcs--;
    const next = subtitleWaiters.shift();
    if (next) next();
  }
}

/** Rejestruje handler spawnujący procesy pod globalnym limitem współbieżności. */
function handleSpawnSubtitle<C extends IpcInvokeChannel>(
  channel: C,
  listener: (event: Electron.IpcMainInvokeEvent, ...args: IpcArgs<C>) => Promise<IpcResult<C>>
): void {
  handleIpc(channel, (event, ...args) => withSubtitleSlot(() => listener(event, ...args)));
}

export function registerSubtitleHandlers(): void {
  handleSpawnSubtitle(
    'subtitles:listEmbedded',
    async (
      _event,
      filePath: string
    ): Promise<Array<{ index: number; language: string; title: string; codec: string }>> => {
      if (!isSafeAbsolutePath(filePath) || !isReadableMediaPath(filePath)) return [];
      try {
        const ffprobe = (await resolveBin('ffprobe')) || 'ffprobe';
        const stdout = await runCommand(
          ffprobe,
          [
            '-v',
            'quiet',
            '-select_streams',
            's',
            '-show_entries',
            'stream=index,codec_name:stream_tags=language,title',
            '-of',
            'json',
            '--',
            filePath
          ],
          { timeout: 10000 }
        );
        const parsed = JSON.parse(stdout);
        return (parsed.streams || []).map((s: Record<string, unknown>) => ({
          index: s.index as number,
          language: ((s.tags as Record<string, string>)?.language || 'und') as string,
          title: ((s.tags as Record<string, string>)?.title || '') as string,
          codec: (s.codec_name as string) || 'unknown'
        }));
      } catch (err) {
        logger.warn('subtitles', `listEmbedded ffprobe failed for ${filePath}`, err);
        return [];
      }
    }
  );

  handleSpawnSubtitle(
    'subtitles:extractEmbedded',
    async (
      _event,
      filePath: string,
      streamIndex: number
    ): Promise<{ content: string; format: string } | null> => {
      if (!isSafeAbsolutePath(filePath) || !isReadableMediaPath(filePath)) return null;
      try {
        if (!isNonNegativeInt(streamIndex)) return null;
        await mkdir(getTempDir(), { recursive: true });
        // wykryj kodek, aby wybrać najlepszy format wyjściowy
        const ffprobe = (await resolveBin('ffprobe')) || 'ffprobe';
        const stdout = await runCommand(
          ffprobe,
          [
            '-v',
            'quiet',
            '-select_streams',
            String(streamIndex),
            '-show_entries',
            'stream=codec_name',
            '-of',
            'csv=p=0',
            '--',
            filePath
          ],
          { timeout: 10000 }
        );
        const codec = stdout.trim().toLowerCase();
        const TEXT_CODECS = new Set(['subrip', 'ass', 'ssa', 'webvtt', 'mov_text']);
        const ext = codec === 'ass' || codec === 'ssa' ? '.ass' : '.srt';
        const outPath = join(getTempDir(), `sub_${uniqueId()}${ext}`);
        const ffmpeg = (await resolveBin('ffmpeg')) || 'ffmpeg';

        if (TEXT_CODECS.has(codec)) {
          // kodek tekstowy: najpierw spróbuj wyodrębnić w natywnym formacie
          try {
            await runCommand(
              ffmpeg,
              [
                '-v',
                'error',
                '-i',
                filePath,
                '-map',
                `0:${streamIndex}`,
                '-c:s',
                'copy',
                '-y',
                outPath
              ],
              { timeout: 30000 }
            );
          } catch (e1) {
            logger.warn(
              'subtitles',
              `copy failed for stream ${streamIndex} (${codec}), trying transcode`,
              (e1 as Error).message?.split('\n')[0]
            );
            // kopiowanie nie powiodło się, spróbuj transkodować do srt
            const srtPath = join(getTempDir(), `sub_${uniqueId()}.srt`);
            await runCommand(
              ffmpeg,
              [
                '-v',
                'error',
                '-i',
                filePath,
                '-map',
                `0:${streamIndex}`,
                '-c:s',
                'srt',
                '-y',
                srtPath
              ],
              { timeout: 30000 }
            );
            const content = await readFile(srtPath, 'utf-8');
            await unlink(outPath).catch(() => {
              /* best-effort */
            });
            await unlink(srtPath).catch(() => {
              /* best-effort */
            });
            return { content, format: 'srt' };
          }
        } else {
          // kodek binarny (pgs, dvd_subtitle itp.): transkoduj do srt
          await runCommand(
            ffmpeg,
            [
              '-v',
              'error',
              '-i',
              filePath,
              '-map',
              `0:${streamIndex}`,
              '-c:s',
              'srt',
              '-y',
              outPath
            ],
            { timeout: 30000 }
          );
        }

        const content = await readFile(outPath, 'utf-8');
        await unlink(outPath).catch(() => {
          /* best-effort */
        });
        return { content, format: ext.slice(1) };
      } catch (err) {
        logger.error('subtitles', 'extractEmbedded failed', err);
        return null;
      }
    }
  );

  handleIpc(
    'subtitles:findExternal',
    async (
      _event,
      videoPath: string
    ): Promise<Array<{ name: string; path: string; format: string }>> => {
      if (!isSafeAbsolutePath(videoPath) || !isReadableMediaPath(videoPath)) return [];
      try {
        const dir = dirname(videoPath);
        const videoName = basename(videoPath, extname(videoPath));
        const subExts = ['.srt', '.ass', '.ssa', '.vtt', '.sub'];
        const files = await readdir(dir);
        return files
          .filter((f) => {
            const ext = extname(f).toLowerCase();
            const baseName = basename(f, ext);
            return (
              subExts.includes(ext) &&
              (baseName === videoName || baseName.startsWith(videoName + '.'))
            );
          })
          .map((f) => ({
            name: f,
            path: join(dir, f),
            format: extname(f).toLowerCase().slice(1)
          }));
      } catch {
        return [];
      }
    }
  );

  // Zwraca zawartość pliku do renderera, więc ścieżka jest ograniczona do rozszerzeń
  // napisów i pułapu rozmiaru — inaczej ten kanał czytałby dowolny plik, jaki może
  // otworzyć proces main (cookies sesji, konfiguracja, klucze).
  handleIpc('subtitles:readFile', async (_event, filePath: string): Promise<string | null> => {
    if (!isReadableMediaPath(filePath)) return null;
    const result = await readTextFileWithinBounds(
      filePath,
      SUBTITLE_EXTS,
      SUBTITLE_MAX_BYTES,
      'subtitles'
    );
    return result.ok ? result.text : null;
  });

  handleIpc('subtitles:extractAttachments', async (_event, filePath: string) =>
    extractSubtitleAttachments(filePath)
  );

  handleIpc(
    'subtitles:fontCacheStats',
    async (): Promise<{ files: number; bytes: number; videos: number }> => fontCacheStats()
  );

  handleIpc(
    'subtitles:fontCacheClear',
    async (): Promise<{ removed: number; bytesFreed: number }> => clearFontCache()
  );
}
