import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaFile } from '../../../../shared/types/media';

const state = vi.hoisted(() => ({
  stat: vi.fn(),
  loadLibraryScanned: vi.fn(),
  setLibraryScanned: vi.fn(),
  precomputeWaveforms: vi.fn(async () => undefined),
  broadcastToAllWindows: vi.fn(),
  loggerWarn: vi.fn(),
  loggerInfo: vi.fn(),
  sanitizeFolderPaths: vi.fn((paths: string[]) => paths),
  scanDir: vi.fn(),
  classifyFolderType: vi.fn(() => 'audio' as const),
  filterFilesForFolderType: vi.fn((files: MediaFile[]) => files),
  createScanBudget: vi.fn((limit: number) => ({ remaining: limit, truncated: false }))
}));

vi.mock('fs/promises', () => ({ stat: state.stat }));
vi.mock('../../../../shared/logger', () => ({
  logger: { warn: state.loggerWarn, info: state.loggerInfo, error: vi.fn() }
}));
vi.mock('../../../utils/broadcast', () => ({
  broadcastToAllWindows: state.broadcastToAllWindows
}));
vi.mock('../library-scan', () => ({
  classifyFolderType: state.classifyFolderType,
  createScanBudget: state.createScanBudget,
  filterFilesForFolderType: state.filterFilesForFolderType,
  scanDir: state.scanDir
}));
vi.mock('../library-store', () => ({
  loadLibraryScanned: state.loadLibraryScanned,
  setLibraryScanned: state.setLibraryScanned
}));
vi.mock('../library-handlers-paths', () => ({
  sanitizeFolderPaths: state.sanitizeFolderPaths
}));
vi.mock('../../media/waveform', () => ({
  precomputeWaveforms: state.precomputeWaveforms
}));

import { filesNeedingWaveformPrecompute, runLibraryScan } from '../library-handlers-scan';

function audio(path: string, duration: number): MediaFile {
  return {
    id: path,
    name: path,
    path,
    extension: 'mp3',
    mimeType: '',
    size: 1,
    type: 'audio',
    duration,
    addedAt: 0,
    playCount: 0,
    mtime: 1
  };
}

beforeEach(() => {
  for (const value of Object.values(state)) {
    if (value && typeof value === 'object' && 'mockReset' in value) {
      (value as { mockReset: () => void }).mockReset();
    }
  }
  state.sanitizeFolderPaths.mockImplementation((paths: string[]) => paths);
  state.classifyFolderType.mockReturnValue('audio');
  state.filterFilesForFolderType.mockImplementation((files: MediaFile[]) => files);
  state.createScanBudget.mockImplementation((limit: number) => ({
    remaining: limit,
    truncated: false
  }));
  state.stat.mockResolvedValue({ isDirectory: () => true });
  state.precomputeWaveforms.mockResolvedValue(undefined);
  state.loadLibraryScanned.mockResolvedValue({ files: [], folderTypes: {} });
});

describe('filesNeedingWaveformPrecompute', () => {
  it('returns only new or changed file objects', () => {
    const unchanged = audio('/music/a.mp3', 10);
    const changedOld = audio('/music/b.mp3', 10);
    const changedNew = audio('/music/b.mp3', 12);
    const added = audio('/music/c.mp3', 5);
    const previous = new Map<string, MediaFile>([
      [unchanged.path, unchanged],
      [changedOld.path, changedOld]
    ]);

    expect(
      filesNeedingWaveformPrecompute([unchanged, changedNew, added], previous).map((f) => f.path)
    ).toEqual(['/music/b.mp3', '/music/c.mp3']);
  });
});

describe('runLibraryScan waveform precompute', () => {
  it('precomputes waveforms only for files that changed since the last scan', async () => {
    const unchanged = audio('/music/a.mp3', 10);
    const changed = audio('/music/b.mp3', 12);
    state.loadLibraryScanned.mockResolvedValue({
      files: [unchanged, { ...changed, duration: 10 }],
      folderTypes: {}
    });
    state.scanDir.mockResolvedValue({
      files: [unchanged, changed],
      audioCount: 2,
      videoCount: 0,
      imageCount: 0
    });

    const result = await runLibraryScan(['/music'], new AbortController().signal);

    expect(result).toMatchObject({ count: 2, aborted: false, truncated: false });
    expect(state.setLibraryScanned).toHaveBeenCalledWith({
      files: [unchanged, changed],
      folderTypes: { '/music': 'audio' }
    });
    expect(state.precomputeWaveforms).toHaveBeenCalledTimes(1);
    expect(state.precomputeWaveforms).toHaveBeenCalledWith([changed], expect.any(AbortSignal));
    expect(state.broadcastToAllWindows).not.toHaveBeenCalled();
  });

  it('skips waveform precompute when nothing changed', async () => {
    const unchanged = audio('/music/a.mp3', 10);
    state.loadLibraryScanned.mockResolvedValue({ files: [unchanged], folderTypes: {} });
    state.scanDir.mockResolvedValue({
      files: [unchanged],
      audioCount: 1,
      videoCount: 0,
      imageCount: 0
    });

    await runLibraryScan(['/music'], new AbortController().signal);

    expect(state.precomputeWaveforms).not.toHaveBeenCalled();
  });

  it('does not persist or broadcast an aborted scan', async () => {
    const controller = new AbortController();
    controller.abort();
    state.scanDir.mockResolvedValue({
      files: [],
      audioCount: 0,
      videoCount: 0,
      imageCount: 0
    });

    const result = await runLibraryScan(['/music'], controller.signal, undefined, true);

    expect(result.aborted).toBe(true);
    expect(state.setLibraryScanned).not.toHaveBeenCalled();
    expect(state.precomputeWaveforms).not.toHaveBeenCalled();
    expect(state.broadcastToAllWindows).not.toHaveBeenCalled();
  });

  it('skips missing or non-directory folders and broadcasts when requested', async () => {
    const file = audio('/music/a.mp3', 10);
    state.loadLibraryScanned.mockResolvedValue({ files: [], folderTypes: {} });
    state.stat.mockResolvedValueOnce({ isDirectory: () => false });
    state.scanDir.mockResolvedValue({
      files: [file],
      audioCount: 1,
      videoCount: 0,
      imageCount: 0
    });

    const result = await runLibraryScan(
      ['/missing', '/music'],
      new AbortController().signal,
      undefined,
      true
    );

    expect(result.count).toBe(1);
    expect(state.scanDir).toHaveBeenCalledTimes(1);
    expect(state.broadcastToAllWindows).toHaveBeenCalledWith('library:updated', { reset: true });
  });
});
