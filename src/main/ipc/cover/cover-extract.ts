import { mkdir, readFile, unlink } from 'fs/promises';
import { join } from 'path';
import { loadSharp } from '../../utils/lazy-sharp';
import { uniqueId } from './cover-cache-helpers';
import { runCommand } from '../../utils/exec';
import { resolveBin } from '../../binaries';
import { logger } from '../../../shared/logger';
import { getTempDir } from './cover-persistent';

export async function extractVideoFrame(
  filePath: string,
  time = '00:00:00.5'
): Promise<string | null> {
  try {
    const ffmpeg = (await resolveBin('ffmpeg')) || 'ffmpeg';
    await mkdir(getTempDir(), { recursive: true });
    const outPath = join(getTempDir(), `frame_${uniqueId()}.jpg`);
    await runCommand(
      ffmpeg,
      [
        '-v',
        'quiet',
        '-ss',
        time,
        '-i',
        filePath,
        '-vframes',
        '1',
        '-q:v',
        '2',
        '-update',
        '1',
        outPath,
        '-y'
      ],
      { timeout: 15000 }
    );
    const buf = await readFile(outPath);
    await unlink(outPath).catch(() => {
      /* best-effort */
    });
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch (e) {
    logger.warn('cover', `extractVideoFrame failed for ${filePath}`, e);
    return null;
  }
}

export async function extractEmbeddedCover(filePath: string): Promise<string | null> {
  try {
    const ffmpeg = (await resolveBin('ffmpeg')) || 'ffmpeg';
    await mkdir(getTempDir(), { recursive: true });
    const outPath = join(getTempDir(), `cover_${uniqueId()}.jpg`);
    await runCommand(
      ffmpeg,
      ['-v', 'quiet', '-i', filePath, '-vframes', '1', '-q:v', '2', '-update', '1', outPath, '-y'],
      { timeout: 15000 }
    );
    const buf = await readFile(outPath);
    await unlink(outPath).catch(() => {
      /* best-effort */
    });
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function resizeCoverDataUrl(
  dataUrl: string,
  size: number,
  filePath: string
): Promise<string | null> {
  try {
    const sharp = await loadSharp();
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const buf = await sharp(Buffer.from(base64, 'base64'))
      .resize(size, size, { fit: 'cover', position: 'centre', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch (e) {
    logger.warn('cover', `cover resize failed for ${filePath}`, e);
    return null;
  }
}
