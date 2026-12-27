import { computed, nextTick, ref } from 'vue';
import type { useI18n } from 'vue-i18n';
import type { usePlayerStore } from '@renderer/stores/player';
import type { useAudioPlayer } from '@renderer/composables/useAudioPlayer';
import { useCompactPlaybackError } from '@renderer/composables/useCompactPlaybackError';

export type CompactTab = 'tracks' | 'queue' | 'albums';

const TAB_ORDER: CompactTab[] = ['tracks', 'queue', 'albums'];

interface CompactViewModelOptions {
  t: ReturnType<typeof useI18n>['t'];
  player: ReturnType<typeof usePlayerStore>;
  audio: ReturnType<typeof useAudioPlayer>;
}

/** Presentation state and commands for the compact player window. */
export function useCompactViewModel(options: CompactViewModelOptions) {
  const { t, player, audio } = options;

  const tab = ref<CompactTab>('tracks');
  function setTab(id: string): void {
    if (id === 'tracks' || id === 'queue' || id === 'albums') tab.value = id;
  }

  /** Standard tablist navigation: arrows, Home/End, roving tabindex. */
  function onTabKeydown(event: KeyboardEvent, index: number): void {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % TAB_ORDER.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TAB_ORDER.length - 1;
    else return;
    event.preventDefault();
    tab.value = TAB_ORDER[next];
    void nextTick(() => document.getElementById(`compact-tab-${TAB_ORDER[next]}`)?.focus());
  }

  const current = computed(() => player.currentTrack);
  const title = computed(
    () => current.value?.metadata?.title || current.value?.name || t('compact.nothingPlaying')
  );
  const artist = computed(
    () => current.value?.metadata?.artist || current.value?.metadata?.album || ''
  );
  const duration = computed(() => audio.duration.value || current.value?.duration || 0);
  const progress = computed(() =>
    duration.value > 0 ? Math.min(1, Math.max(0, audio.currentTime.value / duration.value)) : 0
  );

  function formatTime(value: number): string {
    if (!Number.isFinite(value) || value <= 0) return '0:00';
    const total = Math.floor(value);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  function setVolume(value: number): void {
    player.setVolume(Number(value));
  }

  function hideToTray(): void {
    void window.api?.invoke('app:hideCompact');
  }

  function openMainWindow(): void {
    void window.api?.invoke('app:setWindowMode', 'main');
  }

  const repeatLabel = computed(() =>
    player.repeat === 'one'
      ? t('compact.repeatOne')
      : player.repeat === 'all'
        ? t('compact.repeatAll')
        : t('compact.repeat')
  );

  // The badge only counts tracks compact can actually play — video stays in the
  // Core queue but is not clickable here.
  const queueCount = computed(
    () => player.displayQueue.filter((track) => track.type === 'audio').length
  );
  const queueBadge = computed(() => (queueCount.value > 99 ? '99+' : String(queueCount.value)));

  const { playbackError, dismissError } = useCompactPlaybackError({
    error: audio.error,
    currentTrack: current,
    t
  });

  return {
    tab,
    setTab,
    onTabKeydown,
    current,
    title,
    artist,
    duration,
    progress,
    formatTime,
    setVolume,
    hideToTray,
    openMainWindow,
    repeatLabel,
    queueCount,
    queueBadge,
    playbackError,
    dismissError
  };
}
