import { computed, nextTick, ref, type InjectionKey, type Ref } from 'vue';
import { useVideoThumbnails } from '@renderer/composables/useVideoThumbnails';
import { useClipTimelineZoom } from './useClipTimelineZoom';
import { useClipTimelineDrag } from './useClipTimelineDrag';
import {
  buildTimelineTicks,
  formatTimecode as formatTimecodeOf,
  frameStripCovers as frameStripCoversOf,
  percentageOf,
  snapTimeToTargets,
  trackPctOf
} from '@renderer/utils/videoClipper';

export type DragTarget = 'playhead' | 'start' | 'end' | null;

interface ClipTimelineOptions {
  videoPath: Ref<string>;
  videoEl: Ref<HTMLVideoElement | null>;
  timelineEl: Ref<HTMLElement | null>;
  timelineScrollEl: Ref<HTMLElement | null>;
  duration: Ref<number>;
  currentTime: Ref<number>;
  startSec: Ref<number>;
  endSec: Ref<number>;
  videoFps: Ref<number>;
  busy: Ref<boolean>;
}

/**
 * Oś czasu Video Clippera: metryki przewijania, zoom, zaznaczenie, przeciąganie
 * markerów i synchronizacja z elementem `<video>`. Widok zostaje przy ładowaniu
 * pliku i eksporcie, dzięki czemu ten kod da się testować bez montowania całego
 * narzędzia.
 */
export function useClipTimeline(options: ClipTimelineOptions) {
  const {
    videoPath,
    videoEl,
    timelineEl,
    timelineScrollEl,
    duration,
    currentTime,
    startSec,
    endSec,
    videoFps,
    busy
  } = options;

  const timelineZoom = ref(1);
  const timelineScrollLeft = ref(0);
  const timelineViewportWidth = ref(0);
  const timelineWidthPx = ref(0);
  const previewing = ref(false);
  const dragging = ref<DragTarget>(null);
  const snapEnabled = ref(true);
  const loopRange = ref(false);
  const followPlayhead = ref(true);

  const clipDuration = computed(() => Math.max(0, endSec.value - startSec.value));
  const startPct = computed(() => percentageOf(startSec.value, duration.value));
  const endPct = computed(() => percentageOf(endSec.value, duration.value));
  const currentPct = computed(() => percentageOf(currentTime.value, duration.value));
  const fpsLabel = computed(() =>
    Number.isInteger(videoFps.value) ? String(videoFps.value) : videoFps.value.toFixed(2)
  );

  const frameDuration = computed(() => 1 / Math.max(1, videoFps.value));
  const {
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
  } = useClipTimelineZoom({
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
    currentPct,
    scheduleThumbnailRefresh: (delay) => scheduleThumbnailRefresh(delay),
    scheduleFrameStrip: (delay) => scheduleFrameStrip(delay)
  });

  const {
    thumbnails,
    thumbsLoading,
    thumbsRefreshing,
    thumbsError,
    frameStrip,
    frameStripLoading,
    cancelThumbnails,
    cancelFrameStrip,
    scheduleThumbnailRefresh,
    scheduleFrameStrip,
    generateThumbnails
  } = useVideoThumbnails({
    videoPath,
    duration,
    videoFps,
    timelineZoom,
    timelineScrollEl,
    timelineEl,
    frameStripActive: () => frameStripActive.value
  });

  const frameStripCovers = computed(() =>
    frameStripCoversOf({
      strip: frameStrip.value,
      duration: duration.value,
      widthPx: timelineWidthPx.value,
      scrollLeft: timelineScrollLeft.value,
      viewportWidth: timelineViewportWidth.value
    })
  );

  const timelineTicks = computed(() =>
    buildTimelineTicks({
      duration: duration.value,
      widthPx: timelineWidthPx.value,
      pixelsPerSecond: pixelsPerSecond.value,
      zoom: timelineZoom.value,
      frameWidthPx: frameWidthPx.value,
      frameDuration: frameDuration.value,
      scrollLeft: timelineScrollLeft.value,
      viewportWidth: timelineViewportWidth.value
    })
  );

  function trackPct(value: number): number {
    return trackPctOf(value);
  }

  function formatTimecode(seconds: number): string {
    return formatTimecodeOf(seconds, videoFps.value);
  }

  function snapTime(value: number, exclude?: DragTarget): number {
    return snapTimeToTargets(value, {
      duration: duration.value,
      fps: videoFps.value,
      enabled: snapEnabled.value,
      pixelsPerSecond: pixelsPerSecond.value,
      targets: { start: startSec.value, end: endSec.value, playhead: currentTime.value },
      exclude
    });
  }

  function onMetadata(): void {
    const value = videoEl.value?.duration;
    duration.value = Number.isFinite(value) && value !== undefined && value > 0 ? value : 0;
    startSec.value = 0;
    endSec.value = duration.value;
    currentTime.value = 0;
    void nextTick(updateTimelineMetrics);
    void generateThumbnails();
  }

  function keepPlayheadVisible(): void {
    if (!followPlayhead.value) return;
    const outer = timelineScrollEl.value;
    const el = timelineEl.value;
    if (!outer || !el) return;
    const x = (trackPct(currentPct.value) / 100) * el.clientWidth;
    const margin = Math.min(80, outer.clientWidth * 0.2);
    if (x < outer.scrollLeft + margin || x > outer.scrollLeft + outer.clientWidth - margin) {
      outer.scrollLeft = Math.max(
        0,
        Math.min(outer.scrollWidth - outer.clientWidth, x - outer.clientWidth / 2)
      );
      updateTimelineMetrics();
    }
  }

  function onTimeUpdate(): void {
    const video = videoEl.value;
    if (!video) return;
    currentTime.value = video.currentTime;
    if (
      loopRange.value &&
      !video.paused &&
      currentTime.value >= endSec.value - frameDuration.value / 2
    ) {
      video.currentTime = startSec.value;
      currentTime.value = startSec.value;
      keepPlayheadVisible();
      return;
    }
    if (previewing.value && currentTime.value >= endSec.value) {
      video.pause();
      video.currentTime = endSec.value;
      currentTime.value = endSec.value;
      previewing.value = false;
    }
    if (!video.paused) keepPlayheadVisible();
  }

  function clampRange(): void {
    if (duration.value <= 0) return;
    startSec.value = Math.min(Math.max(0, startSec.value || 0), duration.value);
    endSec.value = Math.min(Math.max(startSec.value + 0.05, endSec.value || 0), duration.value);
  }

  function seekTo(seconds: number): void {
    const video = videoEl.value;
    if (!video) return;
    const value = snapTime(Math.min(Math.max(0, seconds), duration.value || 0), 'playhead');
    video.currentTime = value;
    currentTime.value = value;
    keepPlayheadVisible();
  }

  function seekBy(delta: number): void {
    seekTo(currentTime.value + delta);
  }

  function seekByFrames(frames: number): void {
    seekBy(frames * frameDuration.value);
  }

  async function togglePlay(): Promise<void> {
    const video = videoEl.value;
    if (!video) return;
    if (video.paused) {
      previewing.value = false;
      await video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }

  async function previewClip(): Promise<void> {
    const video = videoEl.value;
    if (!video) return;
    clampRange();
    seekTo(startSec.value);
    previewing.value = true;
    await video.play().catch(() => {
      previewing.value = false;
    });
  }

  function setStart(): void {
    startSec.value = Math.min(
      snapTime(currentTime.value, 'start'),
      Math.max(0, endSec.value - 0.05)
    );
  }

  function setEnd(): void {
    endSec.value = Math.max(snapTime(currentTime.value, 'end'), startSec.value + 0.05);
  }

  function resetRange(): void {
    startSec.value = 0;
    endSec.value = duration.value;
    seekTo(0);
  }

  function toggleLoop(): void {
    loopRange.value = !loopRange.value;
    if (
      loopRange.value &&
      (currentTime.value < startSec.value || currentTime.value >= endSec.value)
    ) {
      seekTo(startSec.value);
    }
  }

  const {
    ratioFromEvent,
    applyDrag,
    onPointerMove,
    endDrag,
    beginDrag,
    onTimelinePointerDown,
    beginMarkerDrag
  } = useClipTimelineDrag({
    timelineEl,
    duration,
    busy,
    dragging,
    startSec,
    endSec,
    previewing,
    snapTime,
    seekTo
  });

  function onDurationReset(): void {
    timelineScrollLeft.value = 0;
    timelineWidthPx.value = 0;
    timelineViewportWidth.value = 0;
    previewing.value = false;
  }

  return {
    timelineZoom,
    timelineScrollLeft,
    timelineViewportWidth,
    timelineWidthPx,
    previewing,
    dragging,
    snapEnabled,
    loopRange,
    followPlayhead,
    clipDuration,
    startPct,
    endPct,
    currentPct,
    zoomLabel,
    fpsLabel,
    frameDuration,
    frameStripActive,
    thumbnails,
    thumbsLoading,
    thumbsRefreshing,
    thumbsError,
    frameStrip,
    frameStripLoading,
    frameStripCovers,
    timelineTicks,
    updateTimelineMetrics,
    onTimelineScroll,
    trackPct,
    formatTimecode,
    snapTime,
    onMetadata,
    onTimeUpdate,
    keepPlayheadVisible,
    clampRange,
    seekTo,
    seekBy,
    seekByFrames,
    togglePlay,
    previewClip,
    setStart,
    setEnd,
    resetRange,
    toggleLoop,
    fitAll,
    fitSelection,
    fitSecond,
    zoomBy,
    applyZoom,
    onTimelineWheel,
    onWindowResize,
    ratioFromEvent,
    applyDrag,
    onPointerMove,
    endDrag,
    beginDrag,
    onTimelinePointerDown,
    beginMarkerDrag,
    onDurationReset,
    cancelThumbnails,
    cancelFrameStrip,
    scheduleThumbnailRefresh,
    scheduleFrameStrip,
    generateThumbnails
  };
}

export type ClipTimelineApi = ReturnType<typeof useClipTimeline>;

/** Stan osi czasu udostępniany komponentowi `ClipTimeline` przez `provide`. */
export interface ClipTimelineContext extends ClipTimelineApi {
  duration: Ref<number>;
  timelineEl: Ref<HTMLElement | null>;
  timelineScrollEl: Ref<HTMLElement | null>;
}

export const CLIP_TIMELINE_KEY: InjectionKey<ClipTimelineContext> = Symbol('clipTimeline');
