import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  rename: vi.fn(),
  copyFile: vi.fn(),
  unlink: vi.fn()
}));

vi.mock('fs/promises', () => ({
  rename: state.rename,
  copyFile: state.copyFile,
  unlink: state.unlink
}));

import { moveFile } from '../move-file';

beforeEach(() => {
  state.rename.mockReset();
  state.copyFile.mockReset();
  state.unlink.mockReset();
});

describe('moveFile', () => {
  it('renames on the same volume', async () => {
    state.rename.mockResolvedValue(undefined);
    await moveFile('source', 'destination');
    expect(state.rename).toHaveBeenCalledWith('source', 'destination');
    expect(state.copyFile).not.toHaveBeenCalled();
    expect(state.unlink).not.toHaveBeenCalled();
  });

  it('falls back to copy and unlink when rename fails', async () => {
    state.rename.mockRejectedValue(new Error('EXDEV'));
    state.copyFile.mockResolvedValue(undefined);
    state.unlink.mockResolvedValue(undefined);
    await moveFile('source', 'destination');
    expect(state.copyFile).toHaveBeenCalledWith('source', 'destination');
    expect(state.unlink).toHaveBeenCalledWith('source');
  });
});
