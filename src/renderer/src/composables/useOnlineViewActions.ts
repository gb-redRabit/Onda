import { computed, ref, type Ref } from 'vue';
import type { useI18n } from 'vue-i18n';
import type { useOnlineStore } from '@renderer/stores/online';
import type { useOnlineDialogs } from './useOnlineDialogs';
import type { useOnlineSubscriptions } from './useOnlineSubscriptions';
import {
  configDialogChannelTitle as resolveConfigDialogChannelTitle,
  configDialogPlatform as resolveConfigDialogPlatform,
  configDialogPlaylistTitle as resolveConfigDialogPlaylistTitle,
  configDialogTitle as resolveConfigDialogTitle
} from '@renderer/utils/onlineConfigDialog';

interface OnlineViewActionsOptions {
  yt: ReturnType<typeof useOnlineStore>;
  t: ReturnType<typeof useI18n>['t'];
  input: Ref<string>;
  searchError: Ref<string>;
  resolveError: Ref<string>;
  cancelPending: () => void;
  activeSection: ReturnType<typeof useOnlineSubscriptions>['activeSection'];
  prefsOpen: ReturnType<typeof useOnlineSubscriptions>['prefsOpen'];
  openChannelFromSubscription: ReturnType<
    typeof useOnlineSubscriptions
  >['openChannelFromSubscription'];
  configTarget: ReturnType<typeof useOnlineDialogs>['configTarget'];
}

/** Zwijanie nagłówka, tytuły dialogów konfiguracji i akcje nawigacji widoku Online. */
export function useOnlineViewActions(options: OnlineViewActionsOptions) {
  const {
    yt,
    t,
    input,
    searchError,
    resolveError,
    cancelPending,
    activeSection,
    prefsOpen,
    openChannelFromSubscription,
    configTarget
  } = options;

  // Nagłówek Online zmienia się w cień i zwija padding, gdy przewijają się wyniki.
  const scrolled = ref(false);
  function onScrollCapture(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.scrollTop !== 'number') return;
    const next = target.scrollTop > 6;
    if (next !== scrolled.value) scrolled.value = next;
  }

  const configDialogTitle = computed(() =>
    resolveConfigDialogTitle(configTarget.value, yt.selectedResolved.size, t)
  );
  const configDialogChannelTitle = computed(() =>
    resolveConfigDialogChannelTitle(configTarget.value, yt.resolved)
  );
  const configDialogPlaylistTitle = computed(() =>
    resolveConfigDialogPlaylistTitle(configTarget.value, yt.resolved)
  );
  const configDialogPlatform = computed(() =>
    resolveConfigDialogPlatform(configTarget.value, yt.resolved, yt.itemUrl)
  );

  function clearResolved(): void {
    yt.setResolved(null);
    resolveError.value = '';
    input.value = '';
  }

  function openChannelInApp(url: string): void {
    cancelPending();
    searchError.value = '';
    resolveError.value = '';
    activeSection.value = 'discover';
    input.value = url;
    void yt.openChannel(url);
  }

  function openSubscriptionChannel(channelId: string): void {
    cancelPending();
    openChannelFromSubscription(channelId);
  }

  function onPrefsConfirm(payload: { prefs?: Parameters<typeof yt.setDownloadPrefs>[1] }) {
    const target = prefsOpen.value;
    if (!target) return;
    void yt.setDownloadPrefs(target.channelId, payload.prefs || {});
    prefsOpen.value = null;
  }

  return {
    scrolled,
    onScrollCapture,
    configDialogTitle,
    configDialogChannelTitle,
    configDialogPlaylistTitle,
    configDialogPlatform,
    clearResolved,
    openChannelInApp,
    openSubscriptionChannel,
    onPrefsConfirm
  };
}
