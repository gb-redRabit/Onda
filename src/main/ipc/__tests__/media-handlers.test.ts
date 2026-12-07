import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Handlery mediów: sprawdzamy bramki bezpieczeństwa i delegację do usług.
// System plików działa naprawdę (stat/rename/readFile), a metadata, ID3,
// binarki i usługi mediów są podstawione.
const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
  readable: new Set<string>(),
  protectedPaths: new Set<string>(),
  sensitive: new Set<string>(),
  temp: new Set<string>(),
  withinRoots: new Set<string>(),
  realpathThrows: false,
  realpathMap: new Map<string, string>(),
  id3Update: vi.fn(async () => undefined),
  id3Read: vi.fn(async () => ({}) as unknown),
  parseFile: vi.fn(async () => ({ format: { duration: 0 } })),
  getCachedDuration: vi.fn((): { duration: number; mtimeMs: number } | undefined => undefined),
  setCachedDuration: vi.fn(),
  deleteCachedDuration: vi.fn(),
  invalidateCachedCover: vi.fn(),
  clearCoverCache: vi.fn(async () => ({ removed: 2, bytesFreed: 1024 })),
  readCoverMap: vi.fn(
    async (): Promise<Record<string, { cacheFile: string; mtime: number }>> => ({})
  ),
  writeCoverMap: vi.fn(async () => undefined),
  safeUnlink: vi.fn(async () => undefined),
  runCommand: vi.fn(async (_bin?: string, _args?: string[], _opts?: unknown) => ''),
  resolveBin: vi.fn(async () => '/usr/bin/ffprobe'),
  getThumbnail: vi.fn(async () => 'thumb'),
  batchThumbnails: vi.fn(async () => ({})),
  getWaveform: vi.fn(async () => [1, 2, 3]),
  transcodeAudioChunk: vi.fn(async () => 'chunk.mp3'),
  transcodeAudio: vi.fn(async () => 'audio.m4a'),
  transcodeVideo: vi.fn(
    async (_path: string, _options?: { onProgress?: (progress: unknown) => void }) => 'video.mp4'
  ),
  cleanupOldTranscodes: vi.fn(),
  isPathWithinAllowedRoots: vi.fn((path: string) => mocks.withinRoots.has(path)),
  addAllowedRoot: vi.fn(async (_path: string) => true),
  coverEmbedSupported: vi.fn(() => true),
  embedCover: vi.fn(async () => undefined),
  writeAudioTags: vi.fn(
    async (
      _entries: Array<{ path: string; tags: Record<string, string> }>
    ): Promise<Array<{ path: string; success: boolean; error?: string }>> => []
  ),
  loggerWarn: vi.fn(),
  loggerInfo: vi.fn(),
  notifyMissingFile: vi.fn()
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => any) => {
      mocks.handlers.set(channel, handler);
    }
  }
}));
vi.mock('fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs/promises')>();
  return {
    ...actual,
    // The handlers canonicalise paths before checking media roots. Keep the
    // test independent of OS spelling: Windows CI uses 8.3 names and macOS
    // maps /var to /private/var, where sync and async realpath can disagree.
    // `realpathThrows` exercises the deny path for paths that cannot be
    // canonicalised at all (deleted or inaccessible files).
    realpath: async (path: string) => {
      if (mocks.realpathThrows) {
        const error = new Error(`ENOENT: ${path}`) as NodeJS.ErrnoException;
        error.code = 'ENOENT';
        throw error;
      }
      return mocks.realpathMap.get(path) ?? path;
    }
  };
});
vi.mock('node-id3', () => ({
  default: { Promise: { update: mocks.id3Update, read: mocks.id3Read } }
}));
vi.mock('../../utils/lazy-music-metadata', () => ({
  loadMusicMetadata: async () => ({ parseFile: mocks.parseFile })
}));
vi.mock('../cover/cover-cache', () => ({
  getCachedDuration: mocks.getCachedDuration,
  setCachedDuration: mocks.setCachedDuration,
  deleteCachedDuration: mocks.deleteCachedDuration,
  invalidateCachedCover: mocks.invalidateCachedCover,
  PERSISTENT_COVER_DIR: '/persistent-covers',
  clearCoverCache: mocks.clearCoverCache
}));
vi.mock('../cover/cover-map', () => ({
  readCoverMap: mocks.readCoverMap,
  writeCoverMap: mocks.writeCoverMap
}));
vi.mock('../../utils/fs-atomic', () => ({ safeUnlink: mocks.safeUnlink }));
vi.mock('../../../shared/logger', () => ({
  logger: { warn: mocks.loggerWarn, info: mocks.loggerInfo, error: vi.fn() }
}));
vi.mock('../../utils/exec', () => ({ runCommand: mocks.runCommand }));
vi.mock('../../utils/missing-file-notifier', () => ({
  notifyMissingFile: mocks.notifyMissingFile
}));
vi.mock('../../media/read-access', () => ({
  isReadableMediaPath: (path: string) => mocks.readable.has(path)
}));
vi.mock('../../binaries', () => ({ resolveBin: mocks.resolveBin }));
vi.mock('../media/media-thumbnails', () => ({
  getThumbnail: mocks.getThumbnail,
  batchThumbnails: mocks.batchThumbnails
}));
vi.mock('../media/waveform', () => ({ getWaveform: mocks.getWaveform }));
vi.mock('../media/media-transcode', () => ({
  transcodeAudioChunk: mocks.transcodeAudioChunk,
  transcodeAudio: mocks.transcodeAudio,
  transcodeVideo: mocks.transcodeVideo,
  cleanupOldTranscodes: mocks.cleanupOldTranscodes
}));
vi.mock('../../path-policy', () => ({
  isProtectedPath: (path: string) => mocks.protectedPaths.has(path),
  isSensitivePath: (path: string) => mocks.sensitive.has(path),
  isPersistencePath: () => false,
  isSystemTempPath: (path: string) => mocks.temp.has(path)
}));
vi.mock('../../media/media-server', () => ({
  isPathWithinAllowedRoots: mocks.isPathWithinAllowedRoots,
  addAllowedRoot: mocks.addAllowedRoot
}));
vi.mock('../../media/cover-embed', () => ({
  coverEmbedSupported: mocks.coverEmbedSupported,
  embedCover: mocks.embedCover
}));
vi.mock('../../tools/tag-editor', () => ({
  isWritableTagFile: (filePath: string) =>
    ['.mp3', '.flac', '.m4a', '.m4b', '.ogg', '.oga', '.opus', '.wav'].some((ext) =>
      filePath.toLowerCase().endsWith(ext)
    ),
  writeAudioTags: mocks.writeAudioTags
}));

const { registerMediaHandlers, getDuration, writeCoverToAudioFile, MAX_COVER_BYTES } =
  await import('../media/media-handlers');
registerMediaHandlers();

const root = mkdtempSync(join(tmpdir(), 'onda-media-handlers-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function handler(channel: string): (...args: any[]) => any {
  const found = mocks.handlers.get(channel);
  if (!found) throw new Error(`${channel} was not registered`);
  return found;
}

function tempFile(name: string, content: string | Buffer = 'x'): string {
  const path = join(root, name);
  writeFileSync(path, content);
  return path;
}

// Duży plik bez realnego zapisu danych — `stat` widzi rozmiar, więc test limitu
// nie alokuje 20 MB w pamięci.
function sparseFile(name: string, size: number): string {
  const path = join(root, name);
  const fd = openSync(path, 'w');
  try {
    ftruncateSync(fd, size);
  } finally {
    closeSync(fd);
  }
  return path;
}

beforeEach(() => {
  mocks.readable.clear();
  mocks.protectedPaths.clear();
  mocks.sensitive.clear();
  mocks.temp.clear();
  mocks.withinRoots.clear();
  mocks.realpathThrows = false;
  mocks.realpathMap.clear();
  mocks.id3Update.mockClear();
  mocks.writeAudioTags.mockReset();
  mocks.writeAudioTags.mockResolvedValue([]);
  mocks.id3Read.mockReset();
  mocks.id3Read.mockResolvedValue({});
  mocks.parseFile.mockReset();
  mocks.parseFile.mockResolvedValue({ format: { duration: 0 } });
  mocks.getCachedDuration.mockReset();
  mocks.setCachedDuration.mockClear();
  mocks.deleteCachedDuration.mockClear();
  mocks.invalidateCachedCover.mockClear();
  mocks.clearCoverCache.mockReset();
  mocks.clearCoverCache.mockResolvedValue({ removed: 2, bytesFreed: 1024 });
  mocks.readCoverMap.mockReset();
  mocks.readCoverMap.mockResolvedValue({});
  mocks.writeCoverMap.mockClear();
  mocks.safeUnlink.mockClear();
  mocks.runCommand.mockReset();
  mocks.runCommand.mockResolvedValue('');
  mocks.notifyMissingFile.mockReset();
  mocks.resolveBin.mockResolvedValue('/usr/bin/ffprobe');
  mocks.getThumbnail.mockClear();
  mocks.batchThumbnails.mockReset();
  mocks.batchThumbnails.mockResolvedValue({});
  mocks.getWaveform.mockReset();
  mocks.getWaveform.mockResolvedValue([1, 2, 3]);
  mocks.transcodeAudioChunk.mockClear();
  mocks.transcodeAudio.mockClear();
  mocks.transcodeVideo.mockClear();
  mocks.cleanupOldTranscodes.mockClear();
  mocks.addAllowedRoot.mockReset();
  mocks.addAllowedRoot.mockResolvedValue(true);
  mocks.coverEmbedSupported.mockReset();
  mocks.coverEmbedSupported.mockReturnValue(true);
  mocks.embedCover.mockClear();
});

describe('registration', () => {
  it('registers the media, duration and cover cache channels', () => {
    expect([...mocks.handlers.keys()]).toEqual(
      expect.arrayContaining([
        'media:getThumbnail',
        'media:writeTags',
        'media:readCover',
        'media:grantAccess',
        'media:getDuration',
        'media:getWaveform',
        'media:batchDurations',
        'coverCache:clear'
      ])
    );
  });
});

describe('media:getThumbnail', () => {
  it('rejects unsafe and unresolved paths', async () => {
    expect(await handler('media:getThumbnail')({}, 'relative/path.jpg')).toBeNull();
    expect(await handler('media:getThumbnail')({}, join(root, 'missing.jpg'))).toBeNull();
    expect(mocks.getThumbnail).not.toHaveBeenCalled();
  });

  it('allows only paths inside media roots', async () => {
    const file = tempFile('thumb.jpg');
    // Handler sprawdza `realpath`; na macOS `/var` → `/private/var`, a na
    // Windows runnerze ścieżka 8.3 (`RUNNER~1`) → nazwa długa.
    mocks.withinRoots.add(file);
    mocks.withinRoots.add(realpathSync(file));
    expect(await handler('media:getThumbnail')({}, file, 128)).toBe('thumb');
    expect(mocks.getThumbnail).toHaveBeenCalledWith(file, 128);
  });

  it('denies thumbnails for paths that cannot be canonicalised', async () => {
    const file = tempFile('deleted.jpg');
    mocks.withinRoots.add(file);
    mocks.realpathThrows = true;

    expect(await handler('media:getThumbnail')({}, file)).toBeNull();
    await handler('media:batchThumbnails')({}, [file]);
    expect(mocks.getThumbnail).not.toHaveBeenCalled();
    expect(mocks.batchThumbnails).toHaveBeenCalledWith([], 320);
    // Brak pliku przy jawnym żądaniu miniatury to sygnał do usunięcia wpisu.
    expect(mocks.notifyMissingFile).toHaveBeenCalledWith(file);
  });
});

describe('media:batchThumbnails', () => {
  it('rejects a non-array payload', async () => {
    expect(await handler('media:batchThumbnails')({}, 'nope')).toEqual({});
    expect(mocks.batchThumbnails).not.toHaveBeenCalled();
  });

  it('filters files outside allowed roots before batching', async () => {
    const allowed = tempFile('a.jpg');
    const blocked = tempFile('b.jpg');
    mocks.withinRoots.add(allowed);
    mocks.withinRoots.add(realpathSync(allowed));

    await handler('media:batchThumbnails')({}, [allowed, blocked], 64);

    expect(mocks.batchThumbnails).toHaveBeenCalledWith([allowed], 64);
  });
});

describe('media:writeTags', () => {
  it('rejects unsafe and protected paths', async () => {
    expect(await handler('media:writeTags')({}, 'relative.mp3', {})).toEqual({
      success: false,
      error: 'Invalid path'
    });
    const file = tempFile('protected.mp3');
    mocks.protectedPaths.add(file);
    expect(await handler('media:writeTags')({}, file, {})).toEqual({
      success: false,
      error: 'Protected path'
    });
    expect(mocks.id3Update).not.toHaveBeenCalled();
  });

  it('accepts a file directly in a top-level folder', async () => {
    // `D:\\Wideo` jest chroniony jako cel destrukcyjny, ale plik w nim nie jest
    // systemowy; sprawdzanie `dirname` blokowało edycję tagów takich plików.
    const file = tempFile('top-level.mp3');
    mocks.protectedPaths.add(root);

    expect(await handler('media:writeTags')({}, file, { title: 'x' })).toEqual({ success: true });
    expect(mocks.id3Update).toHaveBeenCalledWith({ title: 'x' }, file);
  });

  it('drops undefined values and writes the rest', async () => {
    const file = tempFile('tags.mp3');
    const result = await handler('media:writeTags')({}, file, {
      title: 'Song',
      artist: undefined
    });
    expect(result).toEqual({ success: true });
    expect(mocks.id3Update).toHaveBeenCalledWith({ title: 'Song' }, file);
  });

  it('drops file-path tags and unknown keys so node-id3 cannot read from disk', async () => {
    const file = tempFile('tags-injection.mp3');
    const secret = tempFile('secret.txt', 'top-secret');

    const result = await handler('media:writeTags')({}, file, {
      title: 'Song',
      image: secret,
      picture: secret,
      unknownKey: 'value'
    });

    expect(result).toEqual({ success: true });
    expect(mocks.id3Update).toHaveBeenCalledWith({ title: 'Song' }, file);
  });

  it('rejects a tags payload that is not an object', async () => {
    const file = tempFile('tags-invalid.mp3');

    expect(await handler('media:writeTags')({}, file, ['title'])).toEqual({
      success: false,
      error: 'Invalid tags'
    });
    expect(mocks.id3Update).not.toHaveBeenCalled();
  });

  it('reports library errors', async () => {
    const file = tempFile('tags2.mp3');
    mocks.id3Update.mockRejectedValueOnce(new Error('bad tag'));
    expect(await handler('media:writeTags')({}, file, { title: 'x' })).toEqual({
      success: false,
      error: 'bad tag'
    });
  });

  it('writes non-MP3 containers through ffmpeg instead of node-id3', async () => {
    const file = tempFile('song.flac');
    mocks.writeAudioTags.mockResolvedValueOnce([{ path: file, success: true }]);

    const result = await handler('media:writeTags')({}, file, {
      title: 'Song',
      trackNumber: '3',
      partOfSet: '1'
    });

    expect(result).toEqual({ success: true });
    expect(mocks.id3Update).not.toHaveBeenCalled();
    expect(mocks.writeAudioTags).toHaveBeenCalledWith([
      { path: file, tags: { title: 'Song', track: '3', disc: '1' } }
    ]);
  });

  it('rejects containers with no safe tag writer', async () => {
    const file = tempFile('song.aac');

    const result = await handler('media:writeTags')({}, file, { title: 'Song' });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Unsupported audio format');
    expect(mocks.id3Update).not.toHaveBeenCalled();
    expect(mocks.writeAudioTags).not.toHaveBeenCalled();
  });

  it('rejects ID3-only frames for non-MP3 instead of dropping them silently', async () => {
    const file = tempFile('song.flac');

    const result = await handler('media:writeTags')({}, file, {
      title: 'Song',
      composer: 'Composer'
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('composer');
    expect(mocks.writeAudioTags).not.toHaveBeenCalled();
  });

  it('checks the realpath target and reports unresolvable paths', async () => {
    const file = tempFile('link.mp3');
    const protectedReal = join(root, 'real-protected.mp3');
    mocks.realpathMap.set(file, protectedReal);
    mocks.protectedPaths.add(protectedReal);
    expect(await handler('media:writeTags')({}, file, { title: 'x' })).toEqual({
      success: false,
      error: 'Protected path'
    });
    expect(mocks.id3Update).not.toHaveBeenCalled();

    mocks.realpathThrows = true;
    const missing = tempFile('missing.mp3');
    const result = await handler('media:writeTags')({}, missing, { title: 'x' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('ENOENT');
  });
});

describe('media:renameFile', () => {
  it('rejects invalid and protected sources', async () => {
    expect(await handler('media:renameFile')({}, 'x.mp3', 'y.mp3')).toEqual({
      success: false,
      error: 'Invalid path'
    });
    const file = tempFile('protected-rename.mp3');
    mocks.protectedPaths.add(file);
    expect(await handler('media:renameFile')({}, file, 'y.mp3')).toEqual({
      success: false,
      error: 'Protected path'
    });
  });

  it('sanitizes forbidden characters and keeps the extension', async () => {
    const file = tempFile('rename.mp3', 'audio');
    const result = await handler('media:renameFile')({}, file, 'new:name?');

    expect(result.success).toBe(true);
    expect(result.newPath).toBe(join(root, 'new_name_.mp3'));
  });

  it('appends the original extension when missing', async () => {
    const file = tempFile('rename2.mp3', 'audio');
    const result = await handler('media:renameFile')({}, file, 'plain');
    expect(result.newPath).toBe(join(root, 'plain.mp3'));
  });

  it('rejects changing the extension (file-read bypass)', async () => {
    const file = tempFile('secret-key');
    const result = await handler('media:renameFile')({}, file, 'secret-key.txt');
    expect(result).toEqual({
      success: false,
      error: 'Changing the file extension is not allowed'
    });
  });

  it('rejects renaming sensitive files', async () => {
    const file = tempFile('secret-key.mp3', 'audio');
    mocks.sensitive.add(file);
    const result = await handler('media:renameFile')({}, file, 'public.mp3');
    expect(result).toEqual({ success: false, error: 'Protected path' });
  });

  it('rejects an empty sanitized name', async () => {
    const file = tempFile('rename3.mp3');
    expect(await handler('media:renameFile')({}, file, '   ')).toEqual({
      success: false,
      error: 'Nazwa nie może być pusta'
    });
  });

  it('reports a filesystem error', async () => {
    const result = await handler('media:renameFile')({}, join(root, 'does-not-exist.mp3'), 'x');
    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('reports an unresolvable source path', async () => {
    mocks.realpathThrows = true;
    const result = await handler('media:renameFile')({}, join(root, 'missing.mp3'), 'x.mp3');
    expect(result).toEqual({ success: false, error: 'File not found' });
  });
});

describe('media:writeCover', () => {
  it('rejects invalid, protected and unsafe image sources', async () => {
    expect(await handler('media:writeCover')({}, 'relative.mp3', [1])).toEqual({
      success: false,
      error: 'Invalid path'
    });
    const file = tempFile('cover.mp3');
    mocks.protectedPaths.add(file);
    expect(await handler('media:writeCover')({}, file, [1])).toEqual({
      success: false,
      error: 'Protected path'
    });
    mocks.protectedPaths.clear();
    expect(await handler('media:writeCover')({}, file, 'relative/cover.jpg')).toEqual({
      success: false,
      error: 'Invalid image path'
    });
  });

  it('embeds an in-memory image and drops the persistent entry', async () => {
    const file = tempFile('cover2.mp3');
    mocks.readCoverMap.mockResolvedValue({ [file]: { cacheFile: 'old.jpg', mtime: 1 } });

    expect(await handler('media:writeCover')({}, file, [1, 2, 3])).toEqual({ success: true });

    expect(mocks.embedCover).toHaveBeenCalledWith(file, {
      buffer: Buffer.from([1, 2, 3]),
      mime: 'image/jpeg'
    });
    expect(mocks.invalidateCachedCover).toHaveBeenCalledWith(file);
    expect(mocks.safeUnlink).toHaveBeenCalledWith(expect.stringContaining('old.jpg'));
    expect(mocks.writeCoverMap).toHaveBeenCalledWith({});
  });

  it('infers the mime type from an image file path', async () => {
    const file = tempFile('cover3.mp3');
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const image = tempFile('cover.png', png);

    expect(await writeCoverToAudioFile(file, image)).toEqual({ success: true });

    expect(mocks.embedCover).toHaveBeenCalledWith(file, {
      buffer: png,
      mime: 'image/png'
    });
  });

  it('accepts BMP and WebP signature files', async () => {
    const file = tempFile('cover-formats.mp3');
    const bmp = tempFile('cover.bmp', Buffer.from([0x42, 0x4d, 0, 0, 0, 0]));
    const webp = tempFile(
      'cover.webp',
      Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.from([0])])
    );

    expect(await handler('media:writeCover')({}, file, bmp)).toEqual({ success: true });
    expect(await handler('media:writeCover')({}, file, webp)).toEqual({ success: true });
    expect(mocks.embedCover).toHaveBeenCalledTimes(2);
  });

  it('rejects a non-image file renamed to an image extension', async () => {
    const file = tempFile('cover-sniff.mp3');
    const fake = tempFile('secret.jpg', 'ssh-rsa AAAA top-secret');
    // Pierwszy bajt JPEG, ale sygnatura się nie zgadza — ćwiczy kolejne
    // warunki `&&` w sniffingu, nie tylko pierwszy.
    const almostJpeg = tempFile('almost.jpg', Buffer.from([0xff, 0x00, 0x00, 0x00]));

    expect(await handler('media:writeCover')({}, file, fake)).toEqual({
      success: false,
      error: 'Invalid image data'
    });
    expect(await handler('media:writeCover')({}, file, almostJpeg)).toEqual({
      success: false,
      error: 'Invalid image data'
    });
    expect(mocks.embedCover).not.toHaveBeenCalled();
  });

  it('rejects sensitive and non-image cover paths before reading them', async () => {
    const file = tempFile('cover-sec.mp3');
    const secret = tempFile('id_rsa');
    mocks.sensitive.add(secret);

    expect(await handler('media:writeCover')({}, file, secret)).toEqual({
      success: false,
      error: 'Invalid image path'
    });

    const notes = tempFile('notes.txt', 'plain text');
    expect(await handler('media:writeCover')({}, file, notes)).toEqual({
      success: false,
      error: 'Invalid image path'
    });
    expect(mocks.embedCover).not.toHaveBeenCalled();
  });

  it('rejects cover files above the size limit without reading them', async () => {
    const file = tempFile('cover-big.mp3');
    const image = sparseFile('huge.png', MAX_COVER_BYTES + 1);

    expect(await handler('media:writeCover')({}, file, image)).toEqual({
      success: false,
      error: 'Image file too large'
    });
    expect(mocks.embedCover).not.toHaveBeenCalled();
  });

  it('rejects image data that is not a byte array', async () => {
    const file = tempFile('cover-bad.mp3');

    expect(await handler('media:writeCover')({}, file, { data: 1 })).toEqual({
      success: false,
      error: 'Invalid image data'
    });
    expect(await handler('media:writeCover')({}, file, [])).toEqual({
      success: false,
      error: 'Invalid image data'
    });
    expect(mocks.embedCover).not.toHaveBeenCalled();
  });

  it('rejects a cover path that is a directory', async () => {
    const file = tempFile('cover-dir.mp3');
    const dir = join(root, 'folder.png');
    mkdirSync(dir);

    expect(await handler('media:writeCover')({}, file, dir)).toEqual({
      success: false,
      error: 'Invalid image path'
    });
    expect(mocks.embedCover).not.toHaveBeenCalled();
  });

  it('refuses formats that cannot embed a cover', async () => {
    const file = tempFile('cover4.m4a');
    mocks.coverEmbedSupported.mockReturnValue(false);

    const result = await writeCoverToAudioFile(file, [1]);

    expect(result.success).toBe(false);
    expect(result.error).toContain('unsupported for .m4a');
    expect(mocks.embedCover).not.toHaveBeenCalled();
  });
});

describe('media:readCover', () => {
  it('rejects unsafe and unreadable files', async () => {
    expect(await handler('media:readCover')({}, 'relative.mp3')).toBeNull();
    expect(await handler('media:readCover')({}, join(root, 'unreadable.mp3'))).toBeNull();
    expect(mocks.id3Read).not.toHaveBeenCalled();
  });

  it('returns an embedded buffer and mime', async () => {
    const file = tempFile('read.mp3');
    mocks.readable.add(file);
    mocks.id3Read.mockResolvedValue({
      image: { imageBuffer: Buffer.from([9, 8]), mime: 'image/png' }
    });

    expect(await handler('media:readCover')({}, file)).toEqual({
      mime: 'image/png',
      data: [9, 8]
    });
  });

  it('ignores a string image tag (path traversal vector)', async () => {
    const file = tempFile('read2.mp3');
    mocks.readable.add(file);
    mocks.id3Read.mockResolvedValue({ image: '/etc/passwd' });

    expect(await handler('media:readCover')({}, file)).toBeNull();
  });

  it('returns null and logs when reading fails', async () => {
    const file = tempFile('read3.mp3');
    mocks.readable.add(file);
    mocks.id3Read.mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }));

    expect(await handler('media:readCover')({}, file)).toBeNull();
    expect(mocks.loggerInfo).toHaveBeenCalled();
  });
});

describe('media:checkAudioCodec', () => {
  it('rejects unsafe and unreadable files', async () => {
    expect(await handler('media:checkAudioCodec')({}, 'relative.mp3')).toBeNull();
    expect(mocks.runCommand).not.toHaveBeenCalled();
  });

  it('normalizes the codec and flags supported ones', async () => {
    const file = tempFile('codec.mp3');
    mocks.readable.add(file);
    mocks.runCommand.mockResolvedValue(' AAC \n');

    expect(await handler('media:checkAudioCodec')({}, file)).toEqual({
      codec: 'aac',
      supported: true
    });
  });

  it('marks ALAC as unsupported so it goes through transcoding', async () => {
    const file = tempFile('codec2.m4a');
    mocks.readable.add(file);
    mocks.runCommand.mockResolvedValue('alac');

    expect(await handler('media:checkAudioCodec')({}, file)).toEqual({
      codec: 'alac',
      supported: false
    });
  });

  it('returns null when the file has no audio stream', async () => {
    const file = tempFile('silent.mp4');
    mocks.readable.add(file);
    mocks.runCommand.mockResolvedValue('  \n');

    expect(await handler('media:checkAudioCodec')({}, file)).toBeNull();
  });

  it('returns null when ffprobe fails', async () => {
    const file = tempFile('codec3.mp3');
    mocks.readable.add(file);
    mocks.runCommand.mockRejectedValue(new Error('no ffprobe'));

    expect(await handler('media:checkAudioCodec')({}, file)).toBeNull();
  });
});

describe('transcoding handlers', () => {
  it('rejects unreadable paths', async () => {
    expect(await handler('media:transcodeAudio')({}, 'relative.mp3')).toBeNull();
    expect(mocks.transcodeAudio).not.toHaveBeenCalled();
  });

  it('delegates chunk, full audio and video with guard checks', async () => {
    const file = tempFile('audio.mp3');
    mocks.readable.add(file);

    expect(await handler('media:transcodeAudioChunk')({}, file, 1, 2)).toBe('chunk.mp3');
    expect(await handler('media:transcodeAudio')({}, file)).toBe('audio.m4a');
    expect(await handler('media:transcodeVideo')({}, file)).toBe('video.mp4');

    expect(mocks.transcodeAudioChunk).toHaveBeenCalledWith(file, 1, 2);
    expect(mocks.transcodeAudio).toHaveBeenCalledWith(file);
    expect(mocks.transcodeVideo).toHaveBeenCalledWith(file);
  });

  it('forwards transcode progress and duration to the requesting renderer', async () => {
    const file = tempFile('progress.mkv');
    mocks.readable.add(file);
    mocks.getCachedDuration.mockReturnValue({ duration: 20, mtimeMs: Number.MAX_VALUE });
    mocks.transcodeVideo.mockImplementationOnce(
      async (_path: string, options?: { onProgress?: (progress: unknown) => void }) => {
        options?.onProgress?.({ percent: 50, timeSec: 10 });
        return 'video.mp4';
      }
    );
    const send = vi.fn();
    const event = { sender: { isDestroyed: () => false, send } };

    expect(await handler('media:transcodeVideo')(event, file)).toBe('video.mp4');

    expect(mocks.transcodeVideo).toHaveBeenCalledWith(file, {
      durationSec: 20,
      onProgress: expect.any(Function)
    });
    expect(send).toHaveBeenCalledWith('media:transcodeVideo:progress', {
      path: file,
      percent: 50,
      timeSec: 10
    });
  });

  it('does not send progress to a destroyed renderer', async () => {
    const file = tempFile('gone.mkv');
    mocks.readable.add(file);
    mocks.getCachedDuration.mockReturnValue({ duration: 20, mtimeMs: Number.MAX_VALUE });
    mocks.transcodeVideo.mockImplementationOnce(
      async (_path: string, options?: { onProgress?: (progress: unknown) => void }) => {
        options?.onProgress?.({ percent: 5, timeSec: 1 });
        return 'video.mp4';
      }
    );
    const send = vi.fn();
    const event = { sender: { isDestroyed: () => true, send } };

    expect(await handler('media:transcodeVideo')(event, file)).toBe('video.mp4');

    expect(send).not.toHaveBeenCalled();
  });
});

describe('media:grantAccess', () => {
  it('rejects unsafe, protected and sensitive paths', async () => {
    expect(await handler('media:grantAccess')({}, 'relative.mp4')).toBe(false);

    const protectedFile = tempFile('protected.mp4');
    mocks.protectedPaths.add(protectedFile);
    expect(await handler('media:grantAccess')({}, protectedFile)).toBe(false);

    const sensitive = tempFile('secret.mp4');
    mocks.sensitive.add(sensitive);
    expect(await handler('media:grantAccess')({}, sensitive)).toBe(false);
    expect(mocks.addAllowedRoot).not.toHaveBeenCalled();
  });

  it('accepts an already readable file without expanding roots', async () => {
    const file = tempFile('known.mp4');
    mocks.readable.add(file);
    expect(await handler('media:grantAccess')({}, file)).toBe(true);
    expect(mocks.addAllowedRoot).not.toHaveBeenCalled();
  });

  it('rejects a missing path and reports it as gone', async () => {
    const gone = join(root, 'gone.mp4');

    expect(await handler('media:grantAccess')({}, gone)).toBe(false);
    expect(mocks.notifyMissingFile).toHaveBeenCalledWith(gone);
  });

  it('adds the directory for a directory path', async () => {
    const dir = join(root, 'folder');
    mkdirSync(dir);
    expect(await handler('media:grantAccess')({}, dir)).toBe(true);
    expect(mocks.addAllowedRoot).toHaveBeenCalledWith(dir, { external: true });
  });

  it('adds the parent for a file and falls back to the file itself', async () => {
    const file = tempFile('single.mp4');
    mocks.addAllowedRoot.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    expect(await handler('media:grantAccess')({}, file)).toBe(true);
    expect(mocks.addAllowedRoot).toHaveBeenNthCalledWith(1, root, { external: true });
    expect(mocks.addAllowedRoot).toHaveBeenNthCalledWith(2, file, { external: true });
  });

  it('allows a protected path inside the system temp directory', async () => {
    const file = tempFile('temp-protected.mp4');
    mocks.protectedPaths.add(file);
    mocks.temp.add(file);

    expect(await handler('media:grantAccess')({}, file)).toBe(true);
    expect(mocks.addAllowedRoot).toHaveBeenCalledWith(root, { external: true });
  });

  it('rejects a symlink target that is protected or missing', async () => {
    const link = tempFile('link.mp4');
    const real = join(root, 'protected-real.mp4');
    mocks.realpathMap.set(link, real);
    mocks.protectedPaths.add(real);
    expect(await handler('media:grantAccess')({}, link)).toBe(false);

    mocks.realpathThrows = true;
    expect(await handler('media:grantAccess')({}, tempFile('gone.mp4'))).toBe(false);
  });
});

describe('media:getDuration', () => {
  it('returns a cached duration when the mtime is unchanged', async () => {
    const file = tempFile('cached.mp3');
    mocks.getCachedDuration.mockReturnValue({ duration: 123, mtimeMs: Number.MAX_VALUE });

    expect(await getDuration(file)).toBe(123);
    expect(mocks.parseFile).not.toHaveBeenCalled();
  });

  it('refreshes the cache when the file changed', async () => {
    const file = tempFile('changed.mp3');
    mocks.getCachedDuration.mockReturnValue({ duration: 10, mtimeMs: 1 });
    mocks.parseFile.mockResolvedValue({ format: { duration: 42 } });

    expect(await getDuration(file)).toBe(42);
    expect(mocks.deleteCachedDuration).toHaveBeenCalledWith(file);
    expect(mocks.setCachedDuration).toHaveBeenCalledWith(file, {
      duration: 42,
      mtimeMs: expect.any(Number)
    });
  });

  it('uses ffprobe directly for video containers music-metadata cannot parse', async () => {
    const file = tempFile('direct.avi');
    mocks.runCommand.mockResolvedValue('1268.04\n');

    expect(await getDuration(file)).toBe(1268.04);
    expect(mocks.parseFile).not.toHaveBeenCalled();
    expect(mocks.runCommand).toHaveBeenCalledWith(
      '/usr/bin/ffprobe',
      expect.arrayContaining(['-show_entries', 'format=duration', '--', file]),
      { timeout: 10000 }
    );
    expect(mocks.setCachedDuration).toHaveBeenCalledWith(file, {
      duration: 1268.04,
      mtimeMs: expect.any(Number)
    });
  });

  it('returns zero when ffprobe fails for a video', async () => {
    const file = tempFile('broken.avi');
    mocks.runCommand.mockRejectedValue(new Error('no ffprobe'));

    expect(await getDuration(file)).toBe(0);
    expect(mocks.parseFile).not.toHaveBeenCalled();
  });

  it('falls back to ffprobe when metadata parsing fails', async () => {
    const file = tempFile('ffprobe.mp3');
    mocks.parseFile.mockRejectedValue(new Error('bad metadata'));
    mocks.runCommand.mockResolvedValue('12.5\n');

    expect(await getDuration(file)).toBe(12.5);
    expect(mocks.runCommand).toHaveBeenCalledWith(
      '/usr/bin/ffprobe',
      expect.arrayContaining(['-show_entries', 'format=duration', '--', file]),
      { timeout: 10000 }
    );
  });

  it('returns zero when metadata and ffprobe both fail', async () => {
    const file = tempFile('broken.mp3');
    mocks.parseFile.mockRejectedValue(new Error('bad metadata'));
    mocks.runCommand.mockRejectedValue(new Error('no ffprobe'));

    expect(await getDuration(file)).toBe(0);
  });

  it('guards the IPC wrapper', async () => {
    expect(await handler('media:getDuration')({}, 'relative.mp3')).toBe(0);

    const file = tempFile('ipc-duration.mp3');
    mocks.readable.add(file);
    mocks.getCachedDuration.mockReturnValue({ duration: 7, mtimeMs: Number.MAX_VALUE });
    expect(await handler('media:getDuration')({}, file)).toBe(7);
  });
});

describe('media:getWaveform', () => {
  it('rejects unsafe and unreadable files', async () => {
    expect(await handler('media:getWaveform')({}, 'relative.mp3')).toEqual([]);
    expect(mocks.getWaveform).not.toHaveBeenCalled();
  });

  it('normalizes a non-finite duration and delegates', async () => {
    const file = tempFile('wave.mp3');
    mocks.readable.add(file);

    expect(await handler('media:getWaveform')({}, file, Number.NaN)).toEqual([1, 2, 3]);
    expect(mocks.getWaveform).toHaveBeenCalledWith(file, 0);
  });

  it('returns an empty waveform on failure', async () => {
    const file = tempFile('wave2.mp3');
    mocks.readable.add(file);
    mocks.getWaveform.mockRejectedValue(new Error('decode'));

    expect(await handler('media:getWaveform')({}, file, 10)).toEqual([]);
  });
});

describe('media:batchDurations', () => {
  it('returns an empty map for a non-array payload', async () => {
    expect(await handler('media:batchDurations')({}, null)).toEqual({});
  });

  it('keeps only readable files and reports their durations', async () => {
    const first = tempFile('batch1.mp3');
    const second = tempFile('batch2.mp3');
    mocks.readable.add(first);
    mocks.parseFile.mockResolvedValue({ format: { duration: 3 } });

    const result = await handler('media:batchDurations')({}, ['relative.mp3', first, second]);

    expect(result).toEqual({ [first]: 3 });
  });

  it('stores zero for files that cannot be parsed', async () => {
    const file = tempFile('batch3.mp3');
    mocks.readable.add(file);
    mocks.parseFile.mockRejectedValue(new Error('bad'));
    mocks.runCommand.mockRejectedValue(new Error('bad'));

    expect(await handler('media:batchDurations')({}, [file])).toEqual({ [file]: 0 });
  });
});

describe('coverCache:clear', () => {
  it('reports removed entries and freed bytes', async () => {
    expect(await handler('coverCache:clear')({})).toEqual({
      success: true,
      removed: 2,
      bytesFreed: 1024
    });
  });

  it('reports an error when clearing fails', async () => {
    mocks.clearCoverCache.mockRejectedValue(new Error('locked'));
    expect(await handler('coverCache:clear')({})).toEqual({ success: false, error: 'locked' });
  });
});

describe('media handler edge paths', () => {
  it('embeds covers from files with fallback mime and overrides', async () => {
    const audio = tempFile('cover-edge.m4a');
    const gifBytes = Buffer.from('GIF89a');
    const gif = tempFile('cover-edge.gif');
    writeFileSync(gif, gifBytes);

    await writeCoverToAudioFile(audio, gif);
    expect(mocks.embedCover).toHaveBeenLastCalledWith(audio, {
      buffer: gifBytes,
      mime: 'image/jpeg'
    });

    await writeCoverToAudioFile(audio, [1, 2], 'image/webp');
    expect(mocks.embedCover).toHaveBeenLastCalledWith(audio, {
      buffer: Buffer.from([1, 2]),
      mime: 'image/webp'
    });

    mocks.coverEmbedSupported.mockReturnValueOnce(false);
    const unsupported = await writeCoverToAudioFile(tempFile('cover-edge'), [1]);
    expect(unsupported.error).toContain('unknown');
  });

  it('ignores embedded covers without a buffer', async () => {
    const file = tempFile('read-edge.mp3');
    mocks.readable.add(file);
    mocks.id3Read.mockResolvedValueOnce({ image: {} });

    expect(await handler('media:readCover')({}, file)).toBeNull();
  });

  it('logs non-ENOENT cover failures', async () => {
    const file = tempFile('read-edge2.mp3');
    mocks.readable.add(file);
    mocks.id3Read.mockRejectedValueOnce(new Error('corrupt'));

    expect(await handler('media:readCover')({}, file)).toBeNull();
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      'media',
      expect.stringContaining('readCover failed'),
      expect.any(Error)
    );
  });

  it('rejects absolute but unreadable media paths', async () => {
    const file = tempFile('unreadable.mp3');

    expect(await handler('media:checkAudioCodec')({}, file)).toBeNull();
    expect(await handler('media:transcodeAudioChunk')({}, file, 0, 1)).toBeNull();
    expect(await handler('media:transcodeAudio')({}, file)).toBeNull();
    expect(await handler('media:transcodeVideo')({}, file)).toBeNull();
    expect(await handler('media:getDuration')({}, file)).toBe(0);
    expect(await handler('media:getWaveform')({}, file)).toEqual([]);
  });

  it('falls back through ffprobe when metadata parsing fails', async () => {
    const file = tempFile('duration-edge.mp3');
    mocks.parseFile.mockRejectedValueOnce(new Error('bad metadata'));
    mocks.resolveBin.mockResolvedValueOnce('');
    mocks.runCommand.mockResolvedValueOnce('not-a-number');

    await expect(getDuration(file)).resolves.toBe(0);
    expect(mocks.runCommand).toHaveBeenCalledWith(
      'ffprobe',
      expect.any(Array),
      expect.objectContaining({ timeout: 10000 })
    );

    mocks.parseFile.mockRejectedValueOnce(new Error('bad metadata'));
    mocks.runCommand.mockRejectedValueOnce(new Error('no ffprobe'));
    await expect(getDuration(file)).resolves.toBe(0);
  });

  it('handles a missing file during the duration stat', async () => {
    const file = tempFile('duration-gone.mp3');
    rmSync(file);
    mocks.parseFile.mockResolvedValueOnce({} as never);

    await expect(getDuration(file)).resolves.toBe(0);
  });
});

describe('media handler remaining branches', () => {
  it('keeps the extension when the new name already has it', async () => {
    const file = tempFile('rename-keep.mp3', 'audio');
    const result = await handler('media:renameFile')({}, file, 'same.mp3');

    expect(result).toEqual({ success: true, newPath: join(root, 'same.mp3') });
  });

  it('reports cache-map write failures', async () => {
    const audio = tempFile('cover-map.mp3');
    mocks.readCoverMap.mockResolvedValueOnce({
      [audio]: { cacheFile: 'old.jpg', mtime: 1 }
    });
    mocks.writeCoverMap.mockRejectedValueOnce(new Error('map locked'));
    const result = await writeCoverToAudioFile(audio, [1]);

    expect(result).toEqual({ success: false, error: 'map locked' });
  });

  it('defaults the embedded cover mime', async () => {
    const file = tempFile('read-mime.mp3');
    mocks.readable.add(file);
    mocks.id3Read.mockResolvedValueOnce({
      image: { imageBuffer: Buffer.from([7]) }
    });

    expect(await handler('media:readCover')({}, file)).toEqual({
      mime: 'image/jpeg',
      data: [7]
    });
  });

  it('falls back to the plain ffprobe binary for codec checks', async () => {
    const file = tempFile('codec-fallback.mp3');
    mocks.readable.add(file);
    mocks.resolveBin.mockResolvedValueOnce('');
    mocks.runCommand.mockResolvedValueOnce('aac\n');

    await expect(handler('media:checkAudioCodec')({}, file)).resolves.toEqual({
      codec: 'aac',
      supported: true
    });
    expect(mocks.runCommand).toHaveBeenCalledWith('ffprobe', expect.any(Array), expect.any(Object));
  });

  it('rejects unsafe chunk and video transcode paths', async () => {
    expect(await handler('media:transcodeAudioChunk')({}, 'relative.mp3', 0, 1)).toBeNull();
    expect(await handler('media:transcodeVideo')({}, 'relative.mp4')).toBeNull();
  });

  it('handles a missing file during ffprobe duration probing', async () => {
    const file = tempFile('duration-probe-gone.mp3');
    rmSync(file);
    mocks.parseFile.mockRejectedValueOnce(new Error('bad'));
    mocks.runCommand.mockResolvedValueOnce('1.5');

    await expect(getDuration(file)).resolves.toBe(1.5);
  });
});
