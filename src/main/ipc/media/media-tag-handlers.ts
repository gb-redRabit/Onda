import { handleIpc } from '../typed-handle';
import { rename, realpath, stat } from 'fs/promises';
import { dirname, extname, join } from 'path';
import NodeID3 from 'node-id3';
import { errMsg } from '../../../shared/helpers';
import { logger } from '../../../shared/logger';
import { isReadableMediaPath } from '../../media/read-access';
import { isSafeAbsolutePath } from '../../utils/validate';
import { isSensitivePath, isPersistencePath, isSystemTempPath } from '../../path-policy';
import { isWritableTagFile, writeAudioTags } from '../../tools/tag-editor';
import type { AudioTagFields } from '../../../shared/types/tools';
import {
  ALLOWED_COVER_EXTS,
  ALLOWED_ID3_TEXT_TAGS,
  ID3_TO_AUDIO_TAG_FIELD,
  MAX_COVER_BYTES,
  isProtectedTarget,
  writeCoverToAudioFile
} from './media-metadata';

// Mutuj?ce operacje na tagach/ok?adkach plik?w medi?w (wydzielone z media-handlers).
export function registerMediaTagHandlers(): void {
  handleIpc(
    'media:writeTags',
    async (
      _event,
      filePath: string,
      tags: Record<string, string | undefined>
    ): Promise<{ success: boolean; error?: string }> => {
      if (!isSafeAbsolutePath(filePath)) return { success: false, error: 'Invalid path' };
      if (isProtectedTarget(filePath)) return { success: false, error: 'Protected path' };
      if (!tags || typeof tags !== 'object' || Array.isArray(tags)) {
        return { success: false, error: 'Invalid tags' };
      }
      try {
        // Symlink może wskazywać na plik systemowy; polityka musi dotyczyć
        // celu, a nie samej ścieżki z renderera.
        const real = await realpath(filePath);
        if (isProtectedTarget(real)) return { success: false, error: 'Protected path' };
        const toWrite: Record<string, string> = {};
        for (const [key, val] of Object.entries(tags)) {
          if (typeof val !== 'string' || !ALLOWED_ID3_TEXT_TAGS.has(key)) continue;
          toWrite[key] = val;
        }
        const extension = extname(real).toLowerCase();
        // `node-id3` dokleja ID3v2 na początek pliku. Dla MP3 to poprawny tag;
        // dla FLAC/M4A/OGG/OPUS/WAV niszczy kontener (nagłówek nie zaczyna się
        // już od `fLaC`/`ftyp`), więc te formaty idą przez ffmpeg `-c copy`.
        if (extension === '.mp3') {
          await NodeID3.Promise.update(toWrite, real);
          return { success: true };
        }
        if (!isWritableTagFile(real)) {
          return { success: false, error: `Unsupported audio format: ${extension || 'unknown'}` };
        }
        const fields: AudioTagFields = {};
        const unsupported: string[] = [];
        for (const [key, value] of Object.entries(toWrite)) {
          const field = ID3_TO_AUDIO_TAG_FIELD[key];
          if (!field) {
            unsupported.push(key);
            continue;
          }
          fields[field] = value;
        }
        if (unsupported.length > 0) {
          return {
            success: false,
            error: `Unsupported tag(s) for ${extension}: ${unsupported.join(', ')}`
          };
        }
        const [result] = await writeAudioTags([{ path: real, tags: fields }]);
        return result?.success
          ? { success: true }
          : { success: false, error: result?.error || 'Tag write failed' };
      } catch (e: unknown) {
        return { success: false, error: errMsg(e) };
      }
    }
  );

  handleIpc(
    'media:renameFile',
    async (
      _event,
      oldPath: string,
      newName: string
    ): Promise<{ success: boolean; error?: string; newPath?: string }> => {
      if (!isSafeAbsolutePath(oldPath)) return { success: false, error: 'Invalid path' };
      if (isProtectedTarget(oldPath)) return { success: false, error: 'Protected path' };
      try {
        const realOld = await realpath(oldPath).catch(() => null);
        if (!realOld) return { success: false, error: 'File not found' };
        if (
          isProtectedTarget(realOld) ||
          (isSensitivePath(realOld) && !isSystemTempPath(realOld)) ||
          isPersistencePath(realOld)
        ) {
          return { success: false, error: 'Protected path' };
        }
        const safeName = newName.trim().replace(/[<>:"/\\|?*]/g, '_');
        if (!safeName) {
          return { success: false, error: 'Nazwa nie może być pusta' };
        }
        const dir = dirname(oldPath);
        const oldExt = extname(oldPath).toLowerCase();
        const realExt = extname(realOld).toLowerCase();
        // Symlink o innym rozszerzeniu niż cel nie może zmienić reguł rozszerzenia.
        if (realExt !== oldExt) {
          return { success: false, error: 'Extension mismatch' };
        }
        const newExt = extname(safeName).toLowerCase();
        // Zmiana rozszerzenia była obejściem polityki odczytu: `id_rsa` →
        // `id_rsa.txt` w temp, a potem `fs:readTextFile`. Wolno tylko zachować
        // istniejące rozszerzenie albo je dopisać, gdy użytkownik go pominął.
        if (newExt && newExt !== oldExt) {
          return { success: false, error: 'Changing the file extension is not allowed' };
        }
        const finalName = newExt ? safeName : safeName + oldExt;
        const newPath = join(dir, finalName);
        await rename(oldPath, newPath);
        return { success: true, newPath };
      } catch (e: unknown) {
        return { success: false, error: errMsg(e) };
      }
    }
  );

  handleIpc(
    'media:writeCover',
    async (
      _event,
      filePath: string,
      imageSource: number[] | string
    ): Promise<{ success: boolean; error?: string }> => {
      if (!isSafeAbsolutePath(filePath)) return { success: false, error: 'Invalid path' };
      if (isProtectedTarget(filePath)) return { success: false, error: 'Protected path' };
      let realTarget: string;
      try {
        realTarget = await realpath(filePath);
      } catch {
        return { success: false, error: 'File inaccessible' };
      }
      if (isProtectedTarget(realTarget)) return { success: false, error: 'Protected path' };
      if (typeof imageSource === 'string') {
        if (!isSafeAbsolutePath(imageSource)) {
          return { success: false, error: 'Invalid image path' };
        }
        let realImage: string;
        try {
          realImage = await realpath(imageSource);
        } catch {
          return { success: false, error: 'Image file inaccessible' };
        }
        if (isSensitivePath(realImage) || isProtectedTarget(realImage)) {
          return { success: false, error: 'Invalid image path' };
        }
        if (!ALLOWED_COVER_EXTS.has(extname(realImage).toLowerCase())) {
          return { success: false, error: 'Invalid image path' };
        }
        try {
          const info = await stat(realImage);
          if (!info.isFile()) return { success: false, error: 'Invalid image path' };
          if (info.size > MAX_COVER_BYTES) {
            return { success: false, error: 'Image file too large' };
          }
        } catch {
          return { success: false, error: 'Image file inaccessible' };
        }
        return writeCoverToAudioFile(realTarget, realImage);
      }
      if (
        !Array.isArray(imageSource) ||
        imageSource.length === 0 ||
        imageSource.length > MAX_COVER_BYTES
      ) {
        return { success: false, error: 'Invalid image data' };
      }
      return writeCoverToAudioFile(realTarget, imageSource);
    }
  );

  handleIpc(
    'media:readCover',
    async (_event, filePath: string): Promise<{ mime?: string; data?: number[] } | null> => {
      if (!isSafeAbsolutePath(filePath)) return null;
      if (!isReadableMediaPath(filePath)) return null;
      try {
        const tags = await NodeID3.Promise.read(filePath);
        // Tylko osadzony bufor obrazu. Tag `image` typu string to ścieżka pliku
        // pochodząca z metadanych audio — czytanie jej pozwalało spreparowanemu
        // plikowi zmusić main do odczytania dowolnego pliku lokalnego i zwrócenia
        // go do renderera (eksfiltracja).
        if (tags?.image && typeof tags.image !== 'string') {
          const img = tags.image;
          if (img.imageBuffer && Buffer.isBuffer(img.imageBuffer)) {
            return { mime: img.mime || 'image/jpeg', data: Array.from(img.imageBuffer) };
          }
        }
        return null;
      } catch (e) {
        const isEnoent = Boolean(
          e && typeof e === 'object' && 'code' in e && (e as { code?: string }).code === 'ENOENT'
        );
        if (isEnoent) logger.info('media', `readCover file missing ${filePath}`);
        else logger.warn('media', `readCover failed for ${filePath}`, e);
        return null;
      }
    }
  );
}
