import { mkdir, readFile, readdir, realpath, rm, stat } from 'fs/promises';
import { join, basename, sep } from 'path';
import { getTempDir } from './cover/cover-cache';
import { resolveBin } from '../binaries';
import { logger } from '../../shared/logger';
import { runCommand } from '../utils/exec';
import { isSafeAbsolutePath } from '../utils/validate';
import { isReadableMediaPath } from '../media/read-access';
import { readCachedFonts, writeCachedFonts } from './font-cache';

// Załączniki-czcionki są wczytywane w całości do pamięci i wysyłane przez IPC.
// Bez limitu jeden plik MKV mógł wcisnąć setki MB do structured clone.
const MAX_FONT_BYTES = 25 * 1024 * 1024;
const MAX_FONTS_TOTAL_BYTES = 100 * 1024 * 1024;

// Nazwy plików załączników w metadanych MKV są kontrolowane przez autora —
// rozszerzeniu nie można ufać (może zawierać separatory ścieżki / traversal).
const FONT_EXTS = new Set(['ttf', 'otf', 'ttc', 'woff', 'woff2', 'eot']);
function safeFontExt(filename: string, fallback: string = 'ttf'): string {
  const last = (filename.split('.').pop() || '').toLowerCase();
  return FONT_EXTS.has(last) ? last : fallback;
}

export async function extractSubtitleAttachments(
  filePath: string
): Promise<Array<{ name: string; ext: string; data: number[] }>> {
  if (!isSafeAbsolutePath(filePath) || !isReadableMediaPath(filePath)) return [];
  // Trafienie w trwały cache pomija ffprobe + mkvextract/ffmpeg.
  const cached = await readCachedFonts(filePath);
  if (cached) return cached;
  const dumpDir = join(getTempDir(), `fonts_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  await mkdir(dumpDir, { recursive: true });
  const fonts: Array<{ name: string; ext: string; data: number[] }> = [];

  try {
    // wylistuj załączniki przez ffprobe
    let attachmentStreams: Array<{ index: number; filename: string }> = [];
    try {
      const ffprobe = (await resolveBin('ffprobe')) || 'ffprobe';
      const stdout = await runCommand(
        ffprobe,
        [
          '-v',
          'quiet',
          '-show_entries',
          'stream=index,codec_type:stream_tags=filename',
          '-of',
          'json',
          '--',
          filePath
        ],
        { timeout: 15000 }
      );
      const parsed = JSON.parse(stdout);
      attachmentStreams = (parsed.streams || [])
        .filter(
          (s: { codec_type?: string; tags?: { filename?: string } }) =>
            s.codec_type === 'attachment' && s.tags?.filename
        )
        .map((s: { index: number; tags: { filename: string } }) => ({
          index: s.index,
          filename: s.tags.filename
        }));
    } catch (err) {
      logger.warn('attachments', 'ffprobe list failed', err);
    }

    if (!attachmentStreams.length) return [];

    // najpierw spróbuj mkvextract
    let bin: string | null = null;
    try {
      bin = await resolveBin('mkvextract');
    } catch (e) {
      logger.warn('subtitles', 'mkvextract unavailable', e);
    }

    let allOk = true;

    for (const [i, s] of attachmentStreams.entries()) {
      const ext = safeFontExt(s.filename);
      const outPath = join(dumpDir, `att_${i}.${ext}`);

      if (bin) {
        try {
          // mkvextract numeruje załączniki od 1
          await runCommand(bin, [filePath, 'attachments', `${i + 1}:${outPath}`], {
            timeout: 30000
          });
          await stat(outPath);
        } catch {
          allOk = false;
        }
      } else {
        allOk = false;
      }
    }

    if (!allOk) {
      const ffmpeg = (await resolveBin('ffmpeg')) || 'ffmpeg';
      const args: string[] = ['-v', 'error', '-y'];
      for (const [i, s] of attachmentStreams.entries()) {
        const ext = safeFontExt(s.filename);
        args.push(`-dump_attachment:${s.index}`, `att_${i}.${ext}`);
      }
      // załączniki są w nagłówku kontenera; -t 0.001 zatrzymuje ffmpeg zaraz
      // po odczytaniu nagłówka, zamiast demuksować cały plik
      args.push('-t', '0.001', '-i', filePath, '-f', 'null', '-');
      try {
        await runCommand(ffmpeg, args, { timeout: 30000, cwd: dumpDir });
      } catch (e) {
        logger.warn('subtitles', `ffmpeg attachment dump failed for ${filePath}`, e);
      }
    }

    // odczytaj wszystkie zrzucone pliki (tylko te faktycznie wewnątrz dumpDir)
    const realDumpDir = await realpath(dumpDir);
    const dumped = await readdir(dumpDir);
    const seen = new Set<string>();
    // Zrzucone pliki to `att_<i>.<ext>`, a napisy dopasowują czcionki po NAZWIE
    // rodziny — mapujemy więc z powrotem na oryginalną nazwę załącznika.
    const nameByDump = new Map<string, string>();
    for (const [i, s] of attachmentStreams.entries()) {
      nameByDump.set(`att_${i}`, basename(s.filename).replace(/\.[^.]+$/, ''));
    }
    let totalBytes = 0;
    for (const fname of dumped) {
      if (seen.has(fname)) continue;
      seen.add(fname);
      const fpath = join(dumpDir, fname);
      try {
        const real = await realpath(fpath);
        if (real !== realDumpDir && !real.startsWith(realDumpDir + sep)) continue;
        const info = await stat(fpath);
        // Pomiń pojedyncze zbyt duże czcionki i przestań po globalnym budżecie —
        // dane lecą w całości przez structured clone do renderera.
        if (info.size > MAX_FONT_BYTES || totalBytes + info.size > MAX_FONTS_TOTAL_BYTES) {
          logger.warn('subtitles', `skipping oversized attachment ${fname} (${info.size}b)`);
          continue;
        }
        const buf = await readFile(fpath);
        totalBytes += buf.length;
        const ext = safeFontExt(fname);
        const base = fname.replace(/\.[^.]+$/, '');
        fonts.push({
          name: nameByDump.get(base) ?? base,
          ext,
          data: Array.from(buf)
        });
      } catch {
        /* pomiń nieczytelne */
      }
    }
  } catch (err) {
    logger.error('subtitles', 'extractAttachments failed', err);
  } finally {
    await rm(dumpDir, { recursive: true, force: true }).catch(() => {
      /* best-effort */
    });
  }

  if (fonts.length) await writeCachedFonts(filePath, fonts);
  return fonts;
}
