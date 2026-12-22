// Lekkie metryki runtime procesu głównego (czas skanów, patchy watchera).
// Celowo bez zależności od Electrona, żeby dały się testować i czytać z Diagnostyki
// bez dotykania profilera.

export interface LibraryPerfMetrics {
  scans: number;
  patches: number;
  lastScanMs: number;
  lastScanFiles: number;
  lastPatchMs: number;
  lastPatchFiles: number;
}

function emptyLibraryMetrics(): LibraryPerfMetrics {
  return {
    scans: 0,
    patches: 0,
    lastScanMs: 0,
    lastScanFiles: 0,
    lastPatchMs: 0,
    lastPatchFiles: 0
  };
}

let library = emptyLibraryMetrics();

function nonNegativeInt(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

/** Zapisuje czas i rozmiar ukończonego pełnego skanu biblioteki. */
export function recordLibraryScan(durationMs: number, files: number): void {
  library.scans += 1;
  library.lastScanMs = nonNegativeInt(durationMs);
  library.lastScanFiles = nonNegativeInt(files);
}

/** Zapisuje czas i liczbę zmian przyrostowego patcha z watchera. */
export function recordLibraryPatch(durationMs: number, changedFiles: number): void {
  library.patches += 1;
  library.lastPatchMs = nonNegativeInt(durationMs);
  library.lastPatchFiles = nonNegativeInt(changedFiles);
}

export function getLibraryPerfMetrics(): LibraryPerfMetrics {
  return { ...library };
}

/** Reset stanu modułu — wyłącznie dla testów. */
export function resetPerfMetrics(): void {
  library = emptyLibraryMetrics();
}
