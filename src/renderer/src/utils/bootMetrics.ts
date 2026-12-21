// Znaczniki startu po stronie renderera pokazywane w Diagnostyka → Wydajność,
// sparowane z osią czasu procesu głównego z `diagnostics:getPerf`.

let rendererReadyMs: number | null = null;
const phases: Array<{ label: string; ms: number }> = [];

/** Zapisuje fazę startu renderera (ms od nawigacji) i zwraca ten czas. */
export function markRendererBootPhase(label: string): number {
  const ms = Math.round(performance.now());
  phases.push({ label, ms });
  return ms;
}

export function markRendererReady(): void {
  rendererReadyMs = Math.round(performance.now());
}

export interface RendererBootMetrics {
  domContentLoadedMs: number | null;
  loadMs: number | null;
  rendererReadyMs: number | null;
  phases: Array<{ label: string; ms: number }>;
}

export function getRendererBootMetrics(): RendererBootMetrics {
  const nav = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined;
  return {
    domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
    loadMs: nav ? Math.round(nav.loadEventEnd) : null,
    rendererReadyMs,
    phases: phases.map((phase) => ({ ...phase }))
  };
}
