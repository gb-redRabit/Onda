import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { MediaFile } from '../../../../shared/types/media';

const state = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
  userData: '',
  trashItem: vi.fn(),
  scanDir: vi.fn(),
  readable: vi.fn((_path: string) => true),
  sha256Buffer: vi.fn(),
  fakeSharp: null as any,
  flags: {
    sensitive: false,
    persistence: false,
    appData: false,
    destructive: false
  }
}));

vi.mock('electron', () => ({
  app: { getPath: () => state.userData },
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => any) => {
      state.handlers.set(channel, handler);
    }
  },
  shell: { trashItem: state.trashItem }
}));
vi.mock('../../../media/read-access', () => ({ isReadableMediaPath: state.readable }));
vi.mock('../../../path-policy', () => ({
  isSensitivePath: () => state.flags.sensitive,
  isPersistencePath: () => state.flags.persistence,
  isProtectedDestructivePath: () => state.flags.destructive,
  isSystemTempPath: () => false,
  parentOf: (target: string) => {
    const idx = Math.max(target.lastIndexOf('/'), target.lastIndexOf('\\'));
    return idx <= 0 ? null : target.slice(0, idx);
  },
  isWithinRoot: (target: string, root: string) => {
    const t = target.replace(/\\/g, '/').replace(/\/+$/, '');
    const r = root.replace(/\\/g, '/').replace(/\/+$/, '');
    return t === r || t.startsWith(`${r}/`);
  }
}));
vi.mock('../../../utils/app-data', () => ({
  isProtectedAppDataPath: () => state.flags.appData
}));
vi.mock('../../library/library-scan', () => ({
  createScanBudget: () => ({}),
  scanDir: state.scanDir
}));
vi.mock('../../../utils/hash', () => ({ sha256Buffer: state.sha256Buffer }));
vi.mock('../../../utils/lazy-sharp', () => ({
  loadSharp: async () => state.fakeSharp ?? (await import('sharp')).default
}));

import { registerCuratorHandlers } from '../curator-handlers';

function fakeSharpFor(width: number, height: number) {
  const chain: any = {};
  chain.metadata = async () => ({});
  chain.rotate = () => chain;
  chain.resize = () => chain;
  chain.grayscale = () => chain;
  chain.raw = () => chain;
  chain.toBuffer = async () => ({
    data: Buffer.alloc(width * height),
    info: { width, height }
  });
  chain.clone = () => chain;
  return () => chain;
}

function file(path: string, type: MediaFile['type'] = 'audio'): MediaFile {
  return {
    id: path,
    name: path.split(/[\\/]/).pop() ?? path,
    path,
    extension: path.split('.').pop() ?? '',
    mimeType: type === 'image' ? 'image/jpeg' : 'audio/mpeg',
    size: 1,
    type,
    addedAt: 0,
    playCount: 0
  };
}

let root = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'onda-curator-'));
  state.userData = join(root, 'user-data');
  state.handlers.clear();
  state.trashItem.mockReset().mockResolvedValue(undefined);
  state.scanDir.mockReset();
  state.readable.mockReset().mockReturnValue(true);
  state.sha256Buffer.mockReset().mockReturnValue('a'.repeat(64));
  state.fakeSharp = null;
  state.flags.sensitive = false;
  state.flags.persistence = false;
  state.flags.appData = false;
  state.flags.destructive = false;
  registerCuratorHandlers();
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('curator:scanFolder', () => {
  it('returns only files matching the category', async () => {
    state.scanDir.mockResolvedValue({
      files: [file(join(root, 'a.mp3'), 'audio'), file(join(root, 'b.jpg'), 'image')]
    });
    const handler = state.handlers.get('curator:scanFolder')!;

    await expect(handler({}, root, 'music')).resolves.toEqual([file(join(root, 'a.mp3'))]);
    await expect(handler({}, root, 'image')).resolves.toEqual([file(join(root, 'b.jpg'), 'image')]);
  });

  it('rejects unknown categories, unsafe and unreadable folders', async () => {
    const handler = state.handlers.get('curator:scanFolder')!;
    await expect(handler({}, root, 'video')).resolves.toEqual([]);
    await expect(handler({}, 'relative-folder', 'music')).resolves.toEqual([]);
    state.readable.mockReturnValue(false);
    await expect(handler({}, root, 'music')).resolves.toEqual([]);
  });
});

describe('curator:listFolders', () => {
  it('returns sorted subdirectories that are readable', async () => {
    const alpha = join(root, 'alpha');
    const beta = join(root, 'beta');
    await mkdir(alpha);
    await mkdir(beta);
    await writeFile(join(root, 'file.txt'), 'x');
    const handler = state.handlers.get('curator:listFolders')!;

    await expect(handler({}, root)).resolves.toEqual([alpha, beta]);

    state.readable.mockImplementation((path: string) => !path.endsWith('beta'));
    await expect(handler({}, root)).resolves.toEqual([alpha]);
  });

  it('rejects unsafe paths and readdir failures', async () => {
    const handler = state.handlers.get('curator:listFolders')!;

    await expect(handler({}, 'relative')).resolves.toEqual([]);
    await expect(handler({}, join(root, 'missing'))).resolves.toEqual([]);
  });
});

describe('curator:delete', () => {
  it('moves audio and its companion video cover to the trash', async () => {
    const audio = join(root, 'Song.mp3');
    const video = join(root, 'Song.mp4');
    await writeFile(audio, 'audio');
    await writeFile(video, 'video');
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      {
        paths: [audio],
        roots: [root],
        category: 'music',
        permanent: false
      }
    );

    expect(result.deleted).toEqual(expect.arrayContaining([audio, video]));
    expect(state.trashItem).toHaveBeenCalledWith(audio);
    expect(state.trashItem).toHaveBeenCalledWith(video);
  });

  it('matches the _rev video cover variant', async () => {
    const audio = join(root, 'Song.mp3');
    const video = join(root, 'Song_rev.mp4');
    await writeFile(audio, 'audio');
    await writeFile(video, 'video');
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      { paths: [audio], roots: [root], category: 'music', permanent: false }
    );

    expect(result.deleted).toEqual(expect.arrayContaining([audio, video]));
  });

  it('ignores non-file entries and audio without a companion', async () => {
    const audio = join(root, 'Solo.mp3');
    const folderCover = join(root, 'Solo.mp4');
    await writeFile(audio, 'audio');
    await mkdir(folderCover);
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      { paths: [audio], roots: [root], category: 'music', permanent: false }
    );

    expect(result.deleted).toEqual([audio]);
    expect(state.trashItem).toHaveBeenCalledWith(audio);
    expect(state.trashItem).not.toHaveBeenCalledWith(folderCover);
  });

  it('permanently deletes files when requested', async () => {
    const image = join(root, 'photo.jpg');
    await writeFile(image, 'image');
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      {
        paths: [image],
        roots: [root],
        category: 'image',
        permanent: true
      }
    );

    expect(result.deleted).toEqual([image]);
    expect(existsSync(image)).toBe(false);
    expect(state.trashItem).not.toHaveBeenCalled();
  });

  it('rejects invalid requests', async () => {
    const image = join(root, 'photo.jpg');
    await writeFile(image, 'image');
    const handler = state.handlers.get('curator:delete')!;

    await expect(handler({}, null)).resolves.toEqual({ deleted: [], failed: [] });
    await expect(
      handler({}, { paths: [image], roots: [root], category: 'video', permanent: false })
    ).resolves.toEqual({ deleted: [], failed: [] });
    await expect(
      handler({}, { paths: [], roots: [root], category: 'image', permanent: false })
    ).resolves.toEqual({ deleted: [], failed: [] });
    await expect(
      handler({}, { paths: [image], roots: [], category: 'image', permanent: false })
    ).resolves.toEqual({ deleted: [], failed: [] });
    await expect(
      handler({}, { paths: {}, roots: {}, category: 'image', permanent: false })
    ).resolves.toEqual({ deleted: [], failed: [] });
  });

  it('rejects paths outside the selected roots', async () => {
    const image = join(root, 'photo.jpg');
    await writeFile(image, 'image');
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      {
        paths: [image],
        roots: [join(root, 'other')],
        category: 'image',
        permanent: false
      }
    );

    expect(result.deleted).toEqual([]);
    expect(result.failed[0]?.error).toBe('outside-selected-roots');
    expect(state.trashItem).not.toHaveBeenCalled();
  });

  it('rejects unreadable paths', async () => {
    const image = join(root, 'photo.jpg');
    await writeFile(image, 'image');
    state.readable.mockReturnValue(false);
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      {
        paths: [image],
        roots: [root],
        category: 'image',
        permanent: false
      }
    );

    expect(result.failed[0]?.error).toBe('not-readable');
  });

  it('rejects protected paths', async () => {
    const image = join(root, 'photo.jpg');
    await writeFile(image, 'image');
    const handler = state.handlers.get('curator:delete')!;
    const request = { paths: [image], roots: [root], category: 'image', permanent: false };

    state.flags.sensitive = true;
    await expect(handler({}, request)).resolves.toMatchObject({
      failed: [{ path: image, error: 'protected' }]
    });

    state.flags.sensitive = false;
    state.flags.persistence = true;
    await expect(handler({}, request)).resolves.toMatchObject({
      failed: [{ path: image, error: 'protected' }]
    });

    state.flags.persistence = false;
    state.flags.appData = true;
    await expect(handler({}, request)).resolves.toMatchObject({
      failed: [{ path: image, error: 'protected' }]
    });

    state.flags.appData = false;
    state.flags.destructive = true;
    await expect(handler({}, request)).resolves.toMatchObject({
      failed: [{ path: image, error: 'protected' }]
    });

    expect(state.trashItem).not.toHaveBeenCalled();
  });

  it('reports directories and unreadable companion folders as failures', async () => {
    const folder = join(root, 'folder.jpg');
    await mkdir(folder);
    const handler = state.handlers.get('curator:delete')!;

    const directoryResult = await handler(
      {},
      { paths: [folder], roots: [root], category: 'image', permanent: false }
    );
    expect(directoryResult.failed[0]?.error).toBe('not a file');

    const missing = join(root, 'missing', 'gone.mp3');
    const missingResult = await handler(
      {},
      { paths: [missing], roots: [root], category: 'music', permanent: false }
    );
    expect(missingResult.failed[0]?.path).toBe(missing);
    expect(missingResult.failed[0]?.error).toMatch(/ENOENT/);
  });

  it('wraps non-Error deletion failures', async () => {
    const image = join(root, 'photo.jpg');
    await writeFile(image, 'image');
    state.trashItem.mockRejectedValueOnce('boom');
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      { paths: [image], roots: [root], category: 'image', permanent: false }
    );

    expect(result.failed).toEqual([{ path: image, error: 'boom' }]);
  });
});

describe('curator:analyze', () => {
  it('returns SHA-256, dHash and blur for an image', async () => {
    const sharp = (await import('sharp')).default;
    const image = join(root, 'flat.png');
    await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ffffff' } })
      .png()
      .toFile(image);
    const handler = state.handlers.get('curator:analyze')!;

    const [result] = await handler({}, [image]);

    expect(result.path).toBe(image);
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.dhash).toHaveLength(16);
    expect(result.blur).toBe(0);
    expect(result.width).toBe(10);
    expect(result.height).toBe(10);
  });

  it('handles gradients, tiny images and missing hashes', async () => {
    const sharp = (await import('sharp')).default;
    const gradient = Buffer.alloc(10 * 10 * 3);
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        gradient[(y * 10 + x) * 3] = x * 25;
      }
    }
    const gradientImage = join(root, 'gradient.png');
    await sharp(gradient, { raw: { width: 10, height: 10, channels: 3 } })
      .png()
      .toFile(gradientImage);
    const tinyImage = join(root, 'tiny.png');
    await sharp({ create: { width: 2, height: 2, channels: 3, background: '#000000' } })
      .png()
      .toFile(tinyImage);
    state.sha256Buffer.mockImplementation(() => {
      throw new Error('hash');
    });
    const handler = state.handlers.get('curator:analyze')!;

    const [gradientResult, tinyResult] = await handler({}, [gradientImage, tinyImage]);

    expect(gradientResult.dhash).not.toBe('0'.repeat(16));
    expect(gradientResult.sha256).toBe('');
    expect(tinyResult.blur).toBe(0);
  });

  it('returns zero blur for images narrower than three pixels in height', async () => {
    const sharp = (await import('sharp')).default;
    const wide = join(root, 'wide.png');
    await sharp({ create: { width: 10, height: 2, channels: 3, background: '#ffffff' } })
      .png()
      .toFile(wide);
    const handler = state.handlers.get('curator:analyze')!;

    const [result] = await handler({}, [wide]);

    expect(result.blur).toBe(0);
  });

  it('keeps the analysis when hashing fails', async () => {
    const sharp = (await import('sharp')).default;
    const image = join(root, 'hash-fail.png');
    await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ffffff' } })
      .png()
      .toFile(image);
    state.sha256Buffer.mockImplementation(() => {
      throw new Error('io');
    });
    const handler = state.handlers.get('curator:analyze')!;

    const [result] = await handler({}, [image]);

    expect(result.sha256).toBe('');
    expect(result.dhash).toHaveLength(16);
  });

  it('falls back to zero dimensions when metadata is missing', async () => {
    state.fakeSharp = fakeSharpFor(9, 8);
    const fake = join(root, 'fake.png');
    await writeFile(fake, 'x');
    const handler = state.handlers.get('curator:analyze')!;

    const [result] = await handler({}, [fake]);

    expect(result.width).toBe(0);
    expect(result.height).toBe(0);
    expect(result.blur).toBe(0);
  });

  it('returns zero blur for buffers below the laplacian minimum', async () => {
    const handler = state.handlers.get('curator:analyze')!;
    const narrow = join(root, 'narrow.png');
    const short = join(root, 'short.png');
    await writeFile(narrow, 'x');
    await writeFile(short, 'x');

    state.fakeSharp = fakeSharpFor(2, 2);
    const [narrowResult] = await handler({}, [narrow]);
    expect(narrowResult.blur).toBe(0);

    state.fakeSharp = fakeSharpFor(4, 2);
    const [shortResult] = await handler({}, [short]);
    expect(shortResult.blur).toBe(0);
  });

  it('skips missing files and directories', async () => {
    const handler = state.handlers.get('curator:analyze')!;
    const dir = join(root, 'folder.png');
    await mkdir(dir);

    await expect(handler({}, [join(root, 'missing.png'), dir])).resolves.toEqual([]);
  });

  it('skips unsafe, non-image and corrupt files', async () => {
    const handler = state.handlers.get('curator:analyze')!;
    const audio = join(root, 'a.mp3');
    const corrupt = join(root, 'corrupt.png');
    await writeFile(audio, 'audio');
    await writeFile(corrupt, 'not an image');

    await expect(handler({}, ['relative.png'])).resolves.toEqual([]);
    await expect(handler({}, [audio])).resolves.toEqual([]);
    await expect(handler({}, [corrupt])).resolves.toEqual([]);
    await expect(handler({}, [])).resolves.toEqual([]);
  });

  it('deduplicates requested paths', async () => {
    const sharp = (await import('sharp')).default;
    const image = join(root, 'flat.png');
    await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ffffff' } })
      .png()
      .toFile(image);
    const handler = state.handlers.get('curator:analyze')!;

    const results = await handler({}, [image, image]);

    expect(results).toHaveLength(1);
    expect(state.sha256Buffer).toHaveBeenCalledTimes(1);

    const second = await handler({}, [image]);
    expect(second).toHaveLength(1);
    expect(state.sha256Buffer).toHaveBeenCalledTimes(1);
  });

  it('reports progress and can be cancelled', async () => {
    const sharp = (await import('sharp')).default;
    const paths = [join(root, 'p1.png'), join(root, 'p2.png')];
    for (const path of paths) {
      await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ffffff' } })
        .png()
        .toFile(path);
    }
    const send = vi.fn();
    const handler = state.handlers.get('curator:analyze')!;

    const results = await handler({ sender: { isDestroyed: () => false, send } }, paths);

    expect(results).toHaveLength(2);
    expect(send).toHaveBeenCalledWith('curator:analyzeProgress', { done: 2, total: 2 });
    expect(await state.handlers.get('curator:cancelAnalyze')!({})).toBe(true);
  });

  it('returns null when analysis is aborted mid-flight', async () => {
    const paths = Array.from({ length: 6 }, (_, i) => join(root, `slow-${i}.png`));
    for (const path of paths) await writeFile(path, 'x');
    const pending: Array<
      (value: { data: Buffer; info: { width: number; height: number } }) => void
    > = [];
    const chain: any = { metadata: async () => ({ width: 10, height: 10 }) };
    chain.rotate = () => chain;
    chain.clone = () => chain;
    chain.resize = () => chain;
    chain.grayscale = () => chain;
    chain.raw = () => chain;
    chain.toBuffer = () => new Promise((resolve) => pending.push(resolve));
    state.fakeSharp = () => chain;
    const handler = state.handlers.get('curator:analyze')!;

    const analyzing = handler({ sender: { isDestroyed: () => false, send: vi.fn() } }, paths);
    await vi.waitFor(() => expect(pending).toHaveLength(8));
    state.handlers.get('curator:cancelAnalyze')!({});
    for (const resolve of pending) {
      resolve({ data: Buffer.alloc(16), info: { width: 4, height: 4 } });
    }

    await expect(analyzing).resolves.toBeNull();
  });
});

describe('curator:delete quarantine', () => {
  it('moves files to the app quarantine and returns their ids', async () => {
    const audio = join(root, 'a.mp3');
    await writeFile(audio, 'audio');
    const handler = state.handlers.get('curator:delete')!;

    const result = await handler(
      {},
      {
        paths: [audio],
        roots: [root],
        category: 'music',
        permanent: false,
        quarantine: true
      }
    );

    expect(result.deleted).toEqual([audio]);
    expect(result.quarantineIds).toHaveLength(1);
    expect(existsSync(audio)).toBe(false);
    expect(existsSync(join(state.userData, 'quarantine', 'manifest.json'))).toBe(true);
    expect(state.trashItem).not.toHaveBeenCalled();
  });
});
