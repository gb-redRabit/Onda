import { computed, nextTick, type ComputedRef, type Ref } from 'vue';
import {
  FRAME_STRIP_MIN_PX,
  MAX_ZOOM,
  MIN_ZOOM,
  TRACK_SPAN_PCT,
  ZOOM_LEVELS,
  trackPctOf
} from '@renderer/utils/videoClipper';

interface ClipTimelineZoomOptions {
  timelineEl: Ref<HTMLElement | null>;
  timelineScrollEl: Ref<HTMLElement | null>;
  duration: Ref<number>;
  videoFps: Ref<number>;
  timelineZoom: Ref<number>;
  timelineScrollLeft: Ref<number>;
  timelineViewportWidth: Ref<number>;
  timelineWidthPx: Ref<number>;
  clipDuration: ComputedRef<number>;
  startPct: ComputedRef<number>;
  currentPct: ComputedRef<number>;
  scheduleThumbnailRefresh: (delay?: number) => void;
  scheduleFrameStrip: (delay?: number) => void;
}

/** Metryki, zoom i dopasowanie widoku osi czasu Video Clippera. */
export function useClipTimelineZoom(options: ClipTimelineZoomOptions) {
  const {
    timelineEl,
    timelineScrollEl,
    duration,
    videoFps,
    timelineZoom,
    timelineScrollLeft,
    timelineViewportWidth,
    timelineWidthPx,
    clipDuration,
    startPct,
    currentPct
  } = options;

  const timelineContentWidth = computed(() => (timelineWidthPx.value * TRACK_SPAN_PCT) / 100);
  const pixelsPerSecond = computed(() =>
    duration.value > 0 && timelineContentWidth.value > 0
      ? timelineContentWidth.value / duration.value
      : 0
  );
  const frameWidthPx = computed(() =>
    pixelsPerSecond.value > 0 ? pixelsPerSecond.value / Math.max(1, videoFps.value) : 0
  );
  const frameStripActive = computed(
    () => frameWidthPx.value >= FRAME_STRIP_MIN_PX && duration.value > 0
  );
  const zoomLabel = computed(() => {
    const zoom = Math.round(timelineZoom.value * 100) / 100;
    return Number.isInteger(zoom) ? String(zoom) : zoom.toFixed(1);
  });

  function updateTimelineMetrics(): void {
    const outer = timelineScrollEl.value;
    const el = timelineEl.value;
    if (!outer || !el) return;
    timelineScrollLeft.value = outer.scrollLeft;
    timelineViewportWidth.value = outer.clientWidth;
    timelineWidthPx.value = el.clientWidth;
  }

  function onTimelineScroll(): void {
    updateTimelineMetrics();
    options.scheduleFrameStrip();
  }

  function fitAll(): void {
    timelineZoom.value = MIN_ZOOM;
    void nextTick(() => {
      const outer = timelineScrollEl.value;
      if (outer) outer.scrollLeft = 0;
      updateTimelineMetrics();
      options.scheduleThumbnailRefresh();
      options.scheduleFrameStrip();
    });
  }

  function fitSelection(): void {
    if (clipDuration.value <= 0) return;
    const target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, duration.value / clipDuration.value));
    timelineZoom.value = target;
    void nextTick(() => {
      const outer = timelineScrollEl.value;
      const el = timelineEl.value;
      if (outer && el) {
        const startX = (trackPctOf(startPct.value) / 100) * el.clientWidth;
        outer.scrollLeft = Math.max(
          0,
          Math.min(outer.scrollWidth - outer.clientWidth, startX - outer.clientWidth * 0.04)
        );
      }
      updateTimelineMetrics();
      options.scheduleThumbnailRefresh();
      options.scheduleFrameStrip();
    });
  }

  function fitSecond(): void {
    if (duration.value <= 0) return;
    const target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, duration.value / (TRACK_SPAN_PCT / 100)));
    timelineZoom.value = target;
    void nextTick(() => {
      const outer = timelineScrollEl.value;
      const el = timelineEl.value;
      if (outer && el) {
        const x = (trackPctOf(currentPct.value) / 100) * el.clientWidth;
        outer.scrollLeft = Math.max(
          0,
          Math.min(outer.scrollWidth - outer.clientWidth, x - outer.clientWidth / 2)
        );
      }
      updateTimelineMetrics();
      options.scheduleThumbnailRefresh();
      options.scheduleFrameStrip();
    });
  }

  function zoomBy(direction: number, clientX?: number): void {
    const current = timelineZoom.value;
    const next =
      direction > 0
        ? (ZOOM_LEVELS.find((level) => level > current + 0.001) ?? MAX_ZOOM)
        : ([...ZOOM_LEVELS].reverse().find((level) => level < current - 0.001) ?? MIN_ZOOM);
    if (next !== current) applyZoom(next, clientX);
  }

  function applyZoom(next: number, clientX?: number): void {
    const outer = timelineScrollEl.value;
    const el = timelineEl.value;
    if (!outer || !el) return;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (Math.abs(zoom - timelineZoom.value) < 0.001) return;

    const outerRect = outer.getBoundingClientRect();
    let contentX: number;
    let viewportX: number;
    if (clientX !== undefined) {
      viewportX = Math.min(outer.clientWidth, Math.max(0, clientX - outerRect.left));
      contentX = outer.scrollLeft + viewportX;
    } else {
      const playheadContent = (trackPctOf(currentPct.value) / 100) * el.clientWidth;
      const playheadViewport = playheadContent - outer.scrollLeft;
      contentX = playheadContent;
      viewportX =
        playheadViewport >= 0 && playheadViewport <= outer.clientWidth
          ? playheadViewport
          : outer.clientWidth / 2;
    }
    const contentRatio = contentX / Math.max(1, el.clientWidth);

    timelineZoom.value = zoom;
    void nextTick(() => {
      const maxScroll = Math.max(0, outer.scrollWidth - outer.clientWidth);
      outer.scrollLeft = Math.min(
        maxScroll,
        Math.max(0, contentRatio * outer.scrollWidth - viewportX)
      );
      updateTimelineMetrics();
      options.scheduleThumbnailRefresh();
      options.scheduleFrameStrip();
    });
  }

  function onTimelineWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    applyZoom(timelineZoom.value * (event.deltaY < 0 ? 1.2 : 1 / 1.2), event.clientX);
  }

  function onWindowResize(): void {
    updateTimelineMetrics();
    options.scheduleThumbnailRefresh(300);
    options.scheduleFrameStrip(300);
  }

  return {
    pixelsPerSecond,
    frameWidthPx,
    frameStripActive,
    zoomLabel,
    updateTimelineMetrics,
    onTimelineScroll,
    fitAll,
    fitSelection,
    fitSecond,
    zoomBy,
    applyZoom,
    onTimelineWheel,
    onWindowResize
  };
}
