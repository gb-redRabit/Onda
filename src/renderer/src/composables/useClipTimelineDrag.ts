import type { Ref } from 'vue';
import type { DragTarget } from './useClipTimeline';
import { TRACK_PAD_PCT, TRACK_SPAN_PCT } from '@renderer/utils/videoClipper';

interface ClipTimelineDragOptions {
  timelineEl: Ref<HTMLElement | null>;
  duration: Ref<number>;
  busy: Ref<boolean>;
  dragging: Ref<DragTarget>;
  startSec: Ref<number>;
  endSec: Ref<number>;
  previewing: Ref<boolean>;
  snapTime: (value: number, exclude?: DragTarget) => number;
  seekTo: (seconds: number) => void;
}

/** Przeciąganie playheada i znaczników start/end na osi czasu. */
export function useClipTimelineDrag(options: ClipTimelineDragOptions) {
  const { timelineEl, duration, busy, dragging, startSec, endSec, previewing } = options;

  function ratioFromEvent(event: PointerEvent): number | null {
    const el = timelineEl.value;
    if (!el || duration.value <= 0) return null;
    const rect = el.getBoundingClientRect();
    const position = ((event.clientX - rect.left) / rect.width) * 100;
    return Math.min(1, Math.max(0, (position - TRACK_PAD_PCT) / TRACK_SPAN_PCT));
  }

  function applyDrag(event: PointerEvent): void {
    const ratio = ratioFromEvent(event);
    if (ratio === null) return;
    const value = options.snapTime(ratio * duration.value, dragging.value);
    if (dragging.value === 'start') {
      startSec.value = Math.min(value, Math.max(0, endSec.value - 0.05));
    } else if (dragging.value === 'end') {
      endSec.value = Math.max(value, Math.min(duration.value, startSec.value + 0.05));
    } else {
      previewing.value = false;
      options.seekTo(value);
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (!dragging.value) return;
    applyDrag(event);
  }

  function endDrag(): void {
    dragging.value = null;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', endDrag);
  }

  function beginDrag(target: DragTarget, event: PointerEvent): void {
    if (busy.value || duration.value <= 0) return;
    event.preventDefault();
    dragging.value = target;
    applyDrag(event);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endDrag);
  }

  function onTimelinePointerDown(event: PointerEvent): void {
    beginDrag('playhead', event);
  }

  function beginMarkerDrag(target: 'start' | 'end', event: PointerEvent): void {
    beginDrag(target, event);
  }

  return {
    ratioFromEvent,
    applyDrag,
    onPointerMove,
    endDrag,
    beginDrag,
    onTimelinePointerDown,
    beginMarkerDrag
  };
}
