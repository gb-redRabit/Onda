// Współdzielone obserwatory dla wszystkich instancji `MediaCover`.
//
// Stan MUSI żyć na poziomie modułu, a nie w `<script setup>` (który wykonuje się
// osobno dla każdego kafelka). Wcześniej każda okładka tworzyła własny
// IntersectionObserver/ResizeObserver — siatka biblioteki miała ich setki.
// Gdy ostatni obserwowany element znika, obserwator jest rozłączany.

type ResizeHandler = (size: number) => void;
type VisibilityHandler = (isIntersecting: boolean) => void;

const resizeHandlers = new WeakMap<Element, ResizeHandler>();
let sharedResizeObserver: ResizeObserver | null = null;
let resizeTargetCount = 0;

function getResizeObserver(): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null;
  if (sharedResizeObserver) return sharedResizeObserver;
  sharedResizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const box = entry.contentRect;
      resizeHandlers.get(entry.target)?.(Math.ceil(Math.max(box.width, box.height)));
    }
  });
  return sharedResizeObserver;
}

/** Obserwuje rzeczywisty rozmiar kafelka; zwraca funkcję odpinającą. */
export function observeCoverResize(el: Element, handler: ResizeHandler): () => void {
  const observer = getResizeObserver();
  if (!observer) return () => {};
  let active = true;
  resizeHandlers.set(el, handler);
  resizeTargetCount += 1;
  observer.observe(el);
  return () => {
    if (!active) return;
    active = false;
    if (resizeHandlers.get(el) === handler) resizeHandlers.delete(el);
    observer.unobserve(el);
    resizeTargetCount = Math.max(0, resizeTargetCount - 1);
    if (resizeTargetCount === 0 && sharedResizeObserver === observer) {
      observer.disconnect();
      sharedResizeObserver = null;
    }
  };
}

const visibilityHandlers = new WeakMap<Element, VisibilityHandler>();
let sharedVisibilityObserver: IntersectionObserver | null = null;
let visibilityTargetCount = 0;

function getVisibilityObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return null;
  if (sharedVisibilityObserver) return sharedVisibilityObserver;
  sharedVisibilityObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        visibilityHandlers.get(entry.target)?.(entry.isIntersecting);
      }
    },
    { rootMargin: '200px 0px' }
  );
  return sharedVisibilityObserver;
}

/**
 * Obserwuje wejście kafelka w pobliże viewportu. Zwraca funkcję odpinającą albo
 * `null`, gdy środowisko nie ma `IntersectionObserver` (wtedy wołający ładuje od razu).
 */
export function observeCoverVisibility(
  el: Element,
  handler: VisibilityHandler
): (() => void) | null {
  const observer = getVisibilityObserver();
  if (!observer) return null;
  let active = true;
  visibilityHandlers.set(el, handler);
  visibilityTargetCount += 1;
  observer.observe(el);
  return () => {
    if (!active) return;
    active = false;
    if (visibilityHandlers.get(el) === handler) visibilityHandlers.delete(el);
    observer.unobserve(el);
    visibilityTargetCount = Math.max(0, visibilityTargetCount - 1);
    if (visibilityTargetCount === 0 && sharedVisibilityObserver === observer) {
      observer.disconnect();
      sharedVisibilityObserver = null;
    }
  };
}
