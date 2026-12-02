import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  getAllWindows: vi.fn(),
  warn: vi.fn()
}));

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: h.getAllWindows } }));
vi.mock('../../../shared/logger', () => ({
  logger: { warn: h.warn, info: vi.fn(), error: vi.fn() }
}));

async function load() {
  vi.resetModules();
  return import('../missing-file-notifier');
}

function windowStub(destroyed = false) {
  return { isDestroyed: () => destroyed, webContents: { send: vi.fn() } };
}

beforeEach(() => {
  vi.useRealTimers();
  h.getAllWindows.mockReset();
  h.warn.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('notifyMissingFile', () => {
  it('broadcasts the missing path to every live window', async () => {
    const live = windowStub();
    const destroyed = windowStub(true);
    h.getAllWindows.mockReturnValue([live, destroyed]);
    const { notifyMissingFile } = await load();

    notifyMissingFile('D:/music/gone.mp3');

    expect(live.webContents.send).toHaveBeenCalledWith('library:fileMissing', 'D:/music/gone.mp3');
    expect(destroyed.webContents.send).not.toHaveBeenCalled();
  });

  it('deduplicates repeated requests for the same path', async () => {
    vi.useFakeTimers();
    const win = windowStub();
    h.getAllWindows.mockReturnValue([win]);
    const { notifyMissingFile } = await load();

    notifyMissingFile('D:/music/gone.mp3');
    notifyMissingFile('D:/music/gone.mp3');
    expect(win.webContents.send).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5_001);
    notifyMissingFile('D:/music/gone.mp3');
    expect(win.webContents.send).toHaveBeenCalledTimes(2);
  });

  it('bounds the dedupe cache', async () => {
    const win = windowStub();
    h.getAllWindows.mockReturnValue([win]);
    const { notifyMissingFile } = await load();

    for (let i = 0; i < 501; i += 1) notifyMissingFile(`D:/music/${i}.mp3`);
    notifyMissingFile('D:/music/0.mp3');

    expect(win.webContents.send).toHaveBeenCalledTimes(502);
  });

  it('logs when windows cannot be queried', async () => {
    vi.useFakeTimers();
    h.getAllWindows.mockImplementation(() => {
      throw new Error('windows');
    });
    const { notifyMissingFile } = await load();

    notifyMissingFile('D:/music/gone.mp3');

    expect(h.warn).toHaveBeenCalledWith(
      'library',
      'notifyMissing failed for D:/music/gone.mp3',
      expect.any(Error)
    );
  });
});
