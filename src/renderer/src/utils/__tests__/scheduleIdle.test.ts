import { afterEach, describe, expect, it, vi } from 'vitest';
import { scheduleIdle } from '../scheduleIdle';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('scheduleIdle', () => {
  it('uses requestIdleCallback when available', () => {
    const idle = vi.fn();
    vi.stubGlobal('requestIdleCallback', idle);
    const task = vi.fn();

    scheduleIdle(task, 750);

    expect(idle).toHaveBeenCalledTimes(1);
    expect(idle).toHaveBeenCalledWith(expect.any(Function), { timeout: 750 });
    expect(task).not.toHaveBeenCalled();
    idle.mock.calls[0]![0]();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('falls back to setTimeout without requestIdleCallback', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const task = vi.fn();

    scheduleIdle(task);
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
