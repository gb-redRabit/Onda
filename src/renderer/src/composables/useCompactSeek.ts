import { ref, type ComputedRef, type Ref } from 'vue';

interface CompactSeekAudio {
  currentTime: Ref<number>;
  seek: (seconds: number) => void;
}

interface CompactSeekOptions {
  audio: CompactSeekAudio;
  duration: ComputedRef<number>;
}

/** Pasek postępu w trybie kompaktowym: klik/przeciąganie oraz skoki klawiszami. */
export function useCompactSeek(options: CompactSeekOptions) {
  const { audio, duration } = options;
  const seekEl = ref<HTMLElement | null>(null);
  const seeking = ref(false);

  function seekAtClientX(clientX: number): void {
    if (duration.value <= 0) return;
    const el = seekEl.value;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    audio.seek(ratio * duration.value);
  }

  function seekBy(seconds: number): void {
    if (duration.value <= 0) return;
    audio.seek(Math.max(0, Math.min(duration.value, audio.currentTime.value + seconds)));
  }

  function onSeekPointerDown(event: PointerEvent): void {
    if (duration.value <= 0) return;
    const el = event.currentTarget as HTMLElement;
    seekEl.value = el;
    el.setPointerCapture?.(event.pointerId);
    el.focus();
    seeking.value = true;
    seekAtClientX(event.clientX);
  }

  function onSeekPointerMove(event: PointerEvent): void {
    if (!seeking.value) return;
    seekAtClientX(event.clientX);
  }

  function onSeekPointerUp(event: PointerEvent): void {
    if (!seeking.value) return;
    seekAtClientX(event.clientX);
    seeking.value = false;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
  }

  function onSeekPointerCancel(): void {
    seeking.value = false;
  }

  return {
    seekEl,
    seeking,
    seekBy,
    onSeekPointerDown,
    onSeekPointerMove,
    onSeekPointerUp,
    onSeekPointerCancel
  };
}
