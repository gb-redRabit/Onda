import { beforeEach, describe, expect, it } from 'vitest';
import {
  getLibraryPerfMetrics,
  recordLibraryPatch,
  recordLibraryScan,
  resetPerfMetrics
} from '../perf-metrics';

beforeEach(() => {
  resetPerfMetrics();
});

describe('perf metrics', () => {
  it('starts empty and records scan durations and file counts', () => {
    expect(getLibraryPerfMetrics()).toEqual({
      scans: 0,
      patches: 0,
      lastScanMs: 0,
      lastScanFiles: 0,
      lastPatchMs: 0,
      lastPatchFiles: 0
    });

    recordLibraryScan(12.6, 500);
    recordLibraryScan(-3, Number.NaN);
    expect(getLibraryPerfMetrics()).toEqual({
      scans: 2,
      patches: 0,
      lastScanMs: 0,
      lastScanFiles: 0,
      lastPatchMs: 0,
      lastPatchFiles: 0
    });
  });

  it('records watcher patch stats and returns a copy', () => {
    recordLibraryPatch(4.4, 3);
    const metrics = getLibraryPerfMetrics();
    expect(metrics).toEqual({
      scans: 0,
      patches: 1,
      lastScanMs: 0,
      lastScanFiles: 0,
      lastPatchMs: 4,
      lastPatchFiles: 3
    });

    metrics.patches = 99;
    expect(getLibraryPerfMetrics().patches).toBe(1);
  });

  it('rounds valid measurements and clamps negative counts', () => {
    recordLibraryScan(9.5, -10);
    recordLibraryPatch(Number.POSITIVE_INFINITY, 2.4);
    expect(getLibraryPerfMetrics()).toMatchObject({
      lastScanMs: 10,
      lastScanFiles: 0,
      lastPatchMs: 0,
      lastPatchFiles: 2
    });
  });
});
