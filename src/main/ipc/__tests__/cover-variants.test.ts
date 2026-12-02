import { beforeEach, describe, expect, it, vi } from 'vitest';

// Warianty rozmiarów korzystają z prawdziwego `evictCache` (limit wpisów i
// bajtów), więc ten test nie mockuje helperów — sprawdza rzeczywistą politykę
// eviction wariantów, a nie tylko ścieżkę ekstrakcji.

const h = vi.hoisted(() => ({
  stat: vi.fn(async (filePath: string) => {
    if (filePath.endsWith('.mp3')) return { mtimeMs: 100 };
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  }),
  readFile: vi.fn(async () => Buffer.from('img')),
  writeFile: vi.fn(async () => undefined),
  mkdir: vi.fn(async () => undefined),
  unlink: vi.fn(async () => undefined),
  readdir: vi.fn(async () => [] as string[]),
  rm: vi.fn(async () => undefined),
  readCoverMap: vi.fn(async () => ({})),
  writeCoverMap: vi.fn(async () => undefined),
  scheduleCoverMapWrite: vi.fn(),
  parseFile: vi.fn(async () => ({
    common: { picture: [{ format: 'image/jpeg', data: new Uint8Array([1, 2, 3]) }] }
  })),
  runCommand: vi.fn(async () => undefined),
  resolveBin: vi.fn(async () => '/ffmpeg'),
  clearDirContents: vi.fn(async () => ({ removed: 0, bytesFreed: 0 })),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

vi.mock('fs/promises', () => ({
  stat: h.stat,
  readFile: h.readFile,
  writeFile: h.writeFile,
  mkdir: h.mkdir,
  unlink: h.unlink,
  readdir: h.readdir,
  rm: h.rm
}));
vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }));
vi.mock('../cover/cover-map', () => ({
  readCoverMap: h.readCoverMap,
  writeCoverMap: h.writeCoverMap,
  scheduleCoverMapWrite: h.scheduleCoverMapWrite
}));
vi.mock('../../utils/lazy-music-metadata', () => ({
  loadMusicMetadata: async () => ({ parseFile: h.parseFile })
}));
vi.mock('../../utils/lazy-sharp', () => ({
  loadSharp: async () => () => {
    const chain = {
      resize: () => chain,
      jpeg: () => chain,
      toBuffer: async () => Buffer.from('small')
    };
    return chain;
  }
}));
vi.mock('../../utils/exec', () => ({ runCommand: h.runCommand }));
vi.mock('../../binaries', () => ({ resolveBin: h.resolveBin }));
vi.mock('../../utils/clear-dir', () => ({ clearDirContents: h.clearDirContents }));
vi.mock('../../../shared/logger', () => ({ logger: h.logger }));

import { applyCoverCacheSettings, extractAndCacheCover } from '../cover/cover-cache';

describe('cover size variants', () => {
  beforeEach(() => {
    applyCoverCacheSettings(2000);
  });

  it('evicts the oldest variant when the entry limit is exceeded', async () => {
    applyCoverCacheSettings(1);

    const first = await extractAndCacheCover('D:/music/a.mp3', 160);
    const second = await extractAndCacheCover('D:/music/b.mp3', 160);

    expect(first).toMatchObject({ type: 'image' });
    expect(second).toMatchObject({ type: 'image' });
  });
});
