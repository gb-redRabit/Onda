import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';

interface CompactPlaybackErrorOptions {
  error: Ref<string | null>;
  currentTrack: ComputedRef<{ path?: string } | null>;
  t: (key: string) => string;
}

/** Baner błędu odtwarzania w compactcie z możliwością zamknięcia do zmiany utworu. */
export function useCompactPlaybackError(options: CompactPlaybackErrorOptions) {
  const { error, currentTrack, t } = options;
  const dismissedError = ref<string | null>(null);

  const playbackError = computed(() => {
    const value = error.value;
    if (!value || dismissedError.value === value) return null;
    if (value === 'track-failed') return t('compact.trackError');
    if (value === 'stream-failed') return t('compact.streamError');
    return t('compact.playbackError');
  });

  watch(error, (value) => {
    if (!value) dismissedError.value = null;
  });

  watch(
    () => currentTrack.value?.path,
    () => {
      dismissedError.value = null;
    }
  );

  function dismissError(): void {
    dismissedError.value = error.value;
  }

  return { playbackError, dismissError };
}
