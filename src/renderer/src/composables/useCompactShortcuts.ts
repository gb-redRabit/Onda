import { nextTick, type Ref } from 'vue';

interface CompactShortcutOptions {
  tab: Ref<'tracks' | 'queue' | 'albums'>;
  tracksRef: { value: { focusSearch: () => void } | null };
  player: {
    prevTrack: () => void;
    nextTrack: () => void;
    togglePlay: () => void;
  };
  seekBy: (seconds: number) => void;
  hideToTray: () => void;
}

/**
 * Skróty klawiszowe compactu. Pola formularzy, przyciski i slidery zachowują
 * swoje natywne zachowanie (spacja/strzałki), żeby nie dublować akcji.
 */
function isInteractiveTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return true;
  return el.closest('[role="slider"], [role="tab"], a') !== null;
}

export function useCompactShortcuts(options: CompactShortcutOptions) {
  const { tab, tracksRef, player, seekBy, hideToTray } = options;

  async function focusSearch(): Promise<void> {
    if (tab.value !== 'tracks') {
      tab.value = 'tracks';
      await nextTick();
    }
    tracksRef.value?.focusSearch();
  }

  function onKeydown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      void focusSearch();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      hideToTray();
      return;
    }
    if (isInteractiveTarget(event.target)) return;
    if (mod && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      if (event.key === 'ArrowLeft') player.prevTrack();
      else player.nextTrack();
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      player.togglePlay();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      seekBy(-5);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      seekBy(5);
    }
  }

  return { onKeydown };
}
