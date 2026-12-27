import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import { loadLocaleMessages } from '@renderer/i18n';
import type { AppearanceSettings } from '@renderer/types/settings';
import type { useSettingsStore } from '@renderer/stores/settings';
import type { useAudioPlayer } from '@renderer/composables/useAudioPlayer';
import type { useAudioPiP } from '@renderer/composables/useAudioPiP';

interface CompactLifecycleOptions {
  settings: ReturnType<typeof useSettingsStore>;
  appearance: Ref<AppearanceSettings>;
  audio: ReturnType<typeof useAudioPlayer>;
  audioPip: ReturnType<typeof useAudioPiP>;
  mediaSession: { dispose: () => void };
  removeMediaIpcEvents: () => void;
  onKeydown: (event: KeyboardEvent) => void;
}

/**
 * Cykl życia trybu kompaktowego: pin okna, nasłuch skrótów, zdarzenia
 * compact:hidden/shown oraz aktualizacja motywu/locale z pełnego okna.
 */
export function useCompactLifecycle(options: CompactLifecycleOptions) {
  const { settings, appearance, audio, audioPip, mediaSession, removeMediaIpcEvents, onKeydown } =
    options;
  const pinned = ref(false);
  let stopCompactHidden: (() => void) | undefined;
  let stopCompactShown: (() => void) | undefined;
  let stopAppearance: (() => void) | undefined;

  async function togglePin(): Promise<void> {
    const value = !pinned.value;
    pinned.value = value;
    await window.api?.invoke('app:setCompactPinned', value);
  }

  onMounted(async () => {
    window.addEventListener('keydown', onKeydown);
    const saved = await window.api?.invoke('app:getCompactPinned');
    if (saved === true) pinned.value = true;
    stopCompactHidden = window.api?.on('compact:hidden', (...args: unknown[]) => {
      const payload = args[0] as { autoPip?: boolean } | undefined;
      if (payload?.autoPip === false) return;
      if (settings.appearance.audioPipAutoShow && audio.isPlaying.value) void audioPip.show();
    });
    stopCompactShown = window.api?.on('compact:shown', () => {
      void audioPip.hide();
    });
    // Motyw zmieniony w pełnym oknie ma natychmiast trafić do compactu — także
    // wtedy, gdy to okno jest ukryte i wróci później (bez restartu/reloadu).
    stopAppearance = window.api?.on('settings:appearance', (...args: unknown[]) => {
      const next = args[0] as AppearanceSettings | undefined;
      if (!next || typeof next !== 'object') return;
      appearance.value = next;
      void loadLocaleMessages(next.locale);
      audioPip.dock.value = next.audioPipDock;
      audioPip.setAutoShow(next.audioPipAutoShow);
    });
  });

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown);
    mediaSession.dispose();
    stopCompactHidden?.();
    stopCompactShown?.();
    stopAppearance?.();
    removeMediaIpcEvents();
  });

  return { pinned, togglePin };
}
