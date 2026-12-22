/**
 * Runs non-critical startup work after the first paint (or immediately when the
 * environment has no requestIdleCallback). Keeps startup IPC/timers off the
 * critical render path without delaying event listeners registered earlier.
 */
export function scheduleIdle(task: () => void, timeout = 1500): void {
  const idle = (
    globalThis as typeof globalThis & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    }
  ).requestIdleCallback;
  if (typeof idle === 'function') {
    idle.call(globalThis, () => task(), { timeout });
    return;
  }
  setTimeout(task, 0);
}
