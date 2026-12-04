import { ref, watch } from 'vue';
import { useOnlineStore } from '@renderer/stores/online';
import { buildChannelUrl } from '@renderer/utils/onlineView';
import type { Subscription } from '@renderer/types/online';

// Stan i akcje sekcji subskrypcji (dialog preferencji, odobserwowanie, masowe kolejkowanie).
export function useOnlineSubscriptions() {
  const yt = useOnlineStore();
  const activeSection = ref<'discover' | 'subscriptions' | 'links'>('discover');
  const prefsOpen = ref<Subscription | null>(null);
  const unfollowTarget = ref<string | null>(null);
  // Który masowy przycisk aktualnie pracuje — pozwala pokazać spinner tylko
  // przy wybranej akcji, zamiast dwóch identycznych „Pobieranie…”.
  const bulkDownloadScope = ref<'missing' | 'new' | null>(null);

  watch(activeSection, (section) => {
    if (section === 'subscriptions' && !yt.subscriptionsLoaded) {
      void yt.loadSubscriptions();
    }
  });

  function openDiscover() {
    activeSection.value = 'discover';
  }

  function togglePrefs(sub: Subscription) {
    prefsOpen.value = prefsOpen.value?.channelId === sub.channelId ? null : sub;
  }

  function openChannelFromSubscription(channelId: string) {
    openDiscover();
    const sub = yt.getSubscription(channelId);
    void yt.openChannel(buildChannelUrl(channelId, sub?.platform));
  }

  function downloadSubscriptionMissing(sub: Subscription) {
    void yt.queueChannelVideos(sub.channelId, sub.downloadPrefs, false, 'missing');
  }

  function downloadSubscriptionNew(sub: Subscription) {
    void yt.queueChannelVideos(sub.channelId, sub.downloadPrefs, false, 'new');
  }

  async function downloadAll(scope: 'missing' | 'new'): Promise<void> {
    if (bulkDownloadScope.value) return;
    bulkDownloadScope.value = scope;
    try {
      // Subskrypcje bez baseline nie mają jak odróżnić "nowych" od całego
      // katalogu — pomijamy je, zamiast strzelać pustymi zapytaniami.
      const targets =
        scope === 'new'
          ? yt.subscriptions.filter((sub) => !!sub.baselineVideoId)
          : yt.subscriptions;
      // Jeden kanał może zawieść (offline/limit) — reszta i tak ma się wykonać.
      await Promise.allSettled(
        targets.map((sub) => yt.queueChannelVideos(sub.channelId, sub.downloadPrefs, false, scope))
      );
    } finally {
      bulkDownloadScope.value = null;
    }
  }

  function downloadAllMissing() {
    void downloadAll('missing');
  }

  function downloadAllNew() {
    void downloadAll('new');
  }

  function confirmUnfollow(channelId: string) {
    unfollowTarget.value = channelId;
  }

  function onUnfollowConfirm() {
    if (unfollowTarget.value) {
      yt.unfollowChannel(unfollowTarget.value);
    }
    unfollowTarget.value = null;
  }

  return {
    activeSection,
    prefsOpen,
    unfollowTarget,
    bulkDownloadScope,
    openDiscover,
    togglePrefs,
    openChannelFromSubscription,
    downloadSubscriptionMissing,
    downloadSubscriptionNew,
    downloadAllMissing,
    downloadAllNew,
    confirmUnfollow,
    onUnfollowConfirm
  };
}
