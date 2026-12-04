import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  mainWindow: null as Record<string, unknown> | null,
  on: vi.fn(),
  send: vi.fn(),
  loggerWarn: vi.fn()
}));

vi.mock('electron', () => ({
  ipcMain: { on: state.on }
}));
vi.mock('../../../shared/logger', () => ({
  logger: { warn: state.loggerWarn, info: vi.fn(), error: vi.fn() }
}));
vi.mock('../../windows/shell-state', () => ({
  shell: {
    get mainWindow() {
      return state.mainWindow;
    }
  }
}));

let requestPluginShutdown: typeof import('../plugin-shutdown').requestPluginShutdown;
let PLUGIN_SHUTDOWN_TIMEOUT_MS: number;

function fakeWindow(overrides: { loading?: boolean; destroyed?: boolean } = {}) {
  return {
    isDestroyed: () => overrides.destroyed === true,
    webContents: {
      id: 7,
      isDestroyed: () => false,
      isLoadingMainFrame: () => overrides.loading === true,
      send: state.send
    }
  };
}

function doneHandler(): (event: { sender: { id: number } }, id: unknown) => void {
  const call = state.on.mock.calls.find(([channel]) => channel === 'plugins:shutdown-done');
  return call![1] as (event: { sender: { id: number } }, id: unknown) => void;
}

beforeEach(async () => {
  state.mainWindow = fakeWindow();
  state.send.mockReset();
  state.send.mockImplementation(() => undefined);
  state.loggerWarn.mockReset();
  state.on.mockClear();
  vi.resetModules();
  const module = await import('../plugin-shutdown');
  requestPluginShutdown = module.requestPluginShutdown;
  PLUGIN_SHUTDOWN_TIMEOUT_MS = module.PLUGIN_SHUTDOWN_TIMEOUT_MS;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('requestPluginShutdown', () => {
  it('resolves immediately when there is no window', async () => {
    state.mainWindow = null;

    await expect(requestPluginShutdown()).resolves.toBeUndefined();
    expect(state.send).not.toHaveBeenCalled();
    expect(state.on).toHaveBeenCalled();
  });

  it('skips a window that is loading or destroyed', async () => {
    state.mainWindow = fakeWindow({ loading: true });
    await requestPluginShutdown();
    state.mainWindow = fakeWindow({ destroyed: true });
    await requestPluginShutdown();

    expect(state.send).not.toHaveBeenCalled();
  });

  it('waits for the matching shutdown acknowledgement', async () => {
    const request = requestPluginShutdown(5000);
    const requestId = state.send.mock.calls.at(-1)![1] as number;
    expect(state.send).toHaveBeenCalledWith('plugins:shutdown', requestId);

    // Obcy sender i złe id nie mogą potwierdzić cudzego zamknięcia.
    doneHandler()({ sender: { id: 8 } }, requestId);
    doneHandler()({ sender: { id: 7 } }, requestId + 1);
    expect(state.send).toHaveBeenCalledTimes(1);

    doneHandler()({ sender: { id: 7 } }, requestId);
    await expect(request).resolves.toBeUndefined();
  });

  it('resolves after the timeout and logs it', async () => {
    vi.useFakeTimers();

    const request = requestPluginShutdown(1000);
    await vi.advanceTimersByTimeAsync(1000);

    await expect(request).resolves.toBeUndefined();
    expect(state.loggerWarn).toHaveBeenCalledWith(
      'plugins',
      `shutdown request timed out after 1000ms`
    );
  });

  it('logs a failed send and resolves', async () => {
    state.send.mockImplementation(() => {
      throw new Error('closed');
    });

    await expect(requestPluginShutdown()).resolves.toBeUndefined();
    expect(state.loggerWarn).toHaveBeenCalledWith(
      'plugins',
      'failed to request plugin shutdown',
      expect.any(Error)
    );
  });

  it('uses the default timeout for a hanging renderer', async () => {
    vi.useFakeTimers();
    const request = requestPluginShutdown();
    await vi.advanceTimersByTimeAsync(PLUGIN_SHUTDOWN_TIMEOUT_MS);

    await expect(request).resolves.toBeUndefined();
    expect(state.loggerWarn).toHaveBeenCalled();
  });
});
