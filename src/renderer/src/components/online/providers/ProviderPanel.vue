<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Folder, Download, Loader2, Link2, RefreshCw } from '@lucide/vue';
import { useProvidersStore } from '@renderer/stores/providers';
import { useProviderSubsStore } from '@renderer/stores/providerSubs';
import { providerLabel } from '@renderer/utils/providerLabels';
import { useProviderViewPrefs } from '@renderer/composables/useProviderViewPrefs';
import type { RemoteItem } from '@shared/types/providers';
import EmptyState from '@renderer/components/ui/EmptyState.vue';
import ProviderIcon from './ProviderIcon.vue';
import ProviderViewMenu from './ProviderViewMenu.vue';
import ProviderListItem from './ProviderListItem.vue';
import ProviderGridItem from './ProviderGridItem.vue';
import ProviderCredentialDialog from './ProviderCredentialDialog.vue';
import OnlineButton from '../OnlineButton.vue';
import OnlineBadge from '../OnlineBadge.vue';
import OnlineConfirmDialog from '../OnlineConfirmDialog.vue';

// Panel „Linki": zawartość providera wklejonego w GLOBALNY pasek Online (auto-detekcja).
// Przeglądanie folderów → pobranie pliku 1:1 (bez wyboru jakości). Zaznacza pobrane pliki.
// Pozwala też zasubskrybować link (z ostrzeżeniem o możliwym wygaśnięciu).

const { t } = useI18n();
const store = useProvidersStore();
const subs = useProviderSubsStore();
const { prefs: viewPrefs, reset: resetViewPrefs } = useProviderViewPrefs();
const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(auto-fill, minmax(${viewPrefs.value.cardWidth}px, 1fr))`
}));
const listThumbSize = computed(() => `${viewPrefs.value.previewHeight}px`);
const showSubscribe = ref(false);
const showDownloadAll = ref(false);
const pendingFolder = ref<RemoteItem | null>(null);
const bulkMessage = ref('');

// Serwisy z listy obsługiwanych; pokazywane w pustym stanie, żeby użytkownik
// wiedział, co wkleić, zamiast zgadywać z jednego przykładu.
const SUPPORTED_PROVIDERS = [
  'pikpak',
  'mega',
  'gdrive',
  'terabox',
  '123pan',
  'dropbox',
  'yandex',
  'archive',
  'direct'
] as const;

// Provider wymagający logowania (cookie) — np. 115/Quark/Baidu/189/Xunlei — lub z opcjonalnym
// logowaniem (Google Drive dla plików prywatnych).
const needsCred = computed(
  () => store.detected?.capabilities.auth === 'cookie' || store.detected?.id === 'gdrive'
);
const credRequired = computed(() => store.detected?.capabilities.auth === 'cookie');
const showCred = ref(false);
const credHas = ref(false);
watch(
  () => store.detected?.id,
  async (id) => {
    if (!id) {
      credHas.value = false;
      return;
    }
    try {
      const r = (await window.api.invoke('providers:cred:get', id)) as { hasCookie?: boolean };
      credHas.value = !!r?.hasCookie;
    } catch {
      credHas.value = false;
    }
  }
);
const sorted = computed<RemoteItem[]>(() => [
  ...[...store.folders].sort((a, b) => a.name.localeCompare(b.name)),
  ...[...store.files].sort((a, b) => (b.size || 0) - (a.size || 0))
]);

// Paginacja: duże foldery renderują się stopniowo (mniej kart naraz).
const PAGE_SIZE = 200;
const visibleCount = ref(PAGE_SIZE);
const visibleItems = computed<RemoteItem[]>(() => sorted.value.slice(0, visibleCount.value));
const hasMore = computed(() => sorted.value.length > visibleCount.value);
watch(
  () => store.items,
  () => {
    visibleCount.value = PAGE_SIZE;
  }
);

function onItem(item: RemoteItem): void {
  void store.openFolder(item);
}

// Folder listings są cache'owane (żeby nie zasypywać serwisu zapytaniami) — odświeżanie
// odbywa się WYŁĄCZNIE ręcznie tym przyciskiem.
function refreshFolder(): void {
  const crumb = store.crumbs[store.crumbs.length - 1];
  void store.loadFolder(crumb ? crumb.id : null, true);
}

async function confirmSubscribe(): Promise<void> {
  const detected = store.detected;
  if (detected) await subs.add(store.url || detected.ref.shareId, detected.label);
  showSubscribe.value = false;
}

async function confirmDownloadAll(): Promise<void> {
  showDownloadAll.value = false;
  const r = await store.downloadFolder();
  bulkMessage.value = r.truncated
    ? t('providers.bulkTruncated', { found: r.found, queued: r.queued })
    : t('providers.bulkQueued', { count: r.queued });
}

async function confirmDownloadFolder(): Promise<void> {
  const folder = pendingFolder.value!;
  pendingFolder.value = null;
  const r = await store.downloadFolderById(folder.id);
  bulkMessage.value = r.truncated
    ? t('providers.bulkTruncated', { found: r.found, queued: r.queued })
    : t('providers.bulkQueued', { count: r.queued });
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <p v-if="store.error" class="text-xs text-error" data-testid="providers-error">
      {{ store.error }}
    </p>

    <EmptyState
      v-if="!store.detected"
      variant="plain"
      :icon="Link2"
      :title="t('providers.hintTitle')"
      :description="t('providers.hint')"
      data-testid="providers-hint"
    >
      <div class="mt-5 flex max-w-lg flex-wrap justify-center gap-1.5">
        <span
          v-for="id in SUPPORTED_PROVIDERS"
          :key="id"
          class="rounded-full bg-base-content/6 px-2 py-0.5 text-2xs text-base-content/60"
        >
          {{ providerLabel(id, id, t) }}
        </span>
      </div>
    </EmptyState>

    <template v-if="store.detected">
      <div class="flex flex-wrap items-center gap-2">
        <span class="flex items-center gap-1.5" data-testid="providers-detected">
          <ProviderIcon :provider-id="store.detected.id" :label="store.detected.label" :size="18" />
          <span class="text-xs font-semibold text-primary-text">{{
            providerLabel(store.detected.id, store.detected.label, t)
          }}</span>
        </span>
        <span v-if="store.detected.capabilities.anonymous" class="text-xs text-base-content/50">
          {{ t('providers.anonymous') }}
        </span>
        <span
          v-if="store.detected.capabilities.expiringLink"
          class="text-xs text-warning"
          data-testid="providers-expiring"
        >
          {{ t('providers.expiring') }}
        </span>
        <template v-if="needsCred">
          <OnlineBadge
            :variant="credHas ? 'green' : credRequired ? 'amber' : 'default'"
            size="sm"
            data-testid="providers-cred-state"
          >
            {{
              credHas
                ? t('providers.cookieSet')
                : credRequired
                  ? t('providers.cookieMissing')
                  : t('providers.credentialsOptional')
            }}
          </OnlineBadge>
          <OnlineButton
            variant="secondary"
            size="sm"
            data-testid="providers-cookie"
            @click="showCred = true"
          >
            {{ t('providers.cookie') }}
          </OnlineButton>
        </template>
        <span
          v-if="subs.isSubscribed(store.detected.id, store.detected.ref.shareId)"
          class="ml-auto text-xs text-success"
          data-testid="providers-subscribed"
        >
          {{ t('providers.subscribed') }}
        </span>
        <OnlineButton
          v-else
          variant="secondary"
          size="sm"
          class="ml-auto"
          data-testid="providers-subscribe"
          @click="showSubscribe = true"
        >
          {{ t('providers.subscribe') }}
        </OnlineButton>
        <OnlineButton
          variant="secondary"
          size="sm"
          :title="t('providers.refresh')"
          data-testid="providers-refresh"
          @click="refreshFolder"
        >
          <RefreshCw :size="13" />
        </OnlineButton>
      </div>

      <nav
        v-if="store.crumbs.length"
        class="flex flex-wrap items-center gap-1 text-sm"
        aria-label="breadcrumb"
      >
        <template v-for="(crumb, i) in store.crumbs" :key="i">
          <span v-if="i > 0" class="text-base-content/50">/</span>
          <button
            type="button"
            class="max-w-[16rem] truncate hover:text-primary-text"
            :class="i === store.crumbs.length - 1 ? 'text-base-content' : 'text-base-content/60'"
            @click="store.goToCrumb(i)"
          >
            {{ crumb.name }}
          </button>
        </template>
      </nav>

      <div v-if="store.items.length" class="flex flex-wrap items-center justify-end gap-2">
        <ProviderViewMenu v-model="viewPrefs" @reset="resetViewPrefs" />
        <OnlineButton
          variant="secondary"
          size="sm"
          data-testid="providers-download-all"
          @click="showDownloadAll = true"
        >
          <Download :size="13" class="mr-1" /> {{ t('providers.downloadAll') }}
        </OnlineButton>
      </div>

      <p v-if="bulkMessage" class="text-xs text-success" data-testid="providers-bulk-message">
        {{ bulkMessage }}
      </p>

      <div v-if="store.loading" class="flex items-center gap-2 py-6 text-sm text-base-content/50">
        <Loader2 :size="16" class="animate-spin" /> {{ t('providers.loading') }}
      </div>

      <EmptyState
        v-else-if="!store.items.length"
        variant="panel"
        :icon="Folder"
        :title="t('providers.empty')"
      />

      <div
        v-else-if="viewPrefs.layout === 'list'"
        class="flex flex-col gap-2"
        data-testid="providers-list"
      >
        <ProviderListItem
          v-for="item in visibleItems"
          :key="item.id"
          :item="item"
          :prefs="viewPrefs"
          :thumb-size="listThumbSize"
          :downloaded="store.isDownloaded(item.id)"
          @open="onItem"
          @download-folder="pendingFolder = $event"
          @play="store.play($event)"
          @download="store.download($event)"
        />
      </div>

      <div v-else class="grid gap-3" :style="gridStyle">
        <ProviderGridItem
          v-for="item in visibleItems"
          :key="item.id"
          :item="item"
          :prefs="viewPrefs"
          :downloaded="store.isDownloaded(item.id)"
          @open="onItem"
          @download-folder="pendingFolder = $event"
          @play="store.play($event)"
          @download="store.download($event)"
        />
      </div>

      <div v-if="hasMore" class="flex justify-center">
        <button
          type="button"
          class="rounded-field border border-hairline px-3 py-1.5 text-xs text-base-content/80 hover:border-primary hover:text-primary-text"
          data-testid="providers-show-more"
          @click="visibleCount += PAGE_SIZE"
        >
          {{ t('providers.showMore') }}
        </button>
      </div>
    </template>

    <OnlineConfirmDialog
      v-if="showSubscribe"
      :title="t('providers.subscribeTitle')"
      :message="t('providers.subscribeWarning')"
      :confirm-text="t('providers.subscribe')"
      :cancel-text="t('common.cancel')"
      @confirm="confirmSubscribe"
      @cancel="showSubscribe = false"
    />

    <OnlineConfirmDialog
      v-if="showDownloadAll"
      :title="t('providers.downloadAllTitle')"
      :message="t('providers.downloadAllMessage')"
      :confirm-text="t('providers.downloadAll')"
      :cancel-text="t('common.cancel')"
      @confirm="confirmDownloadAll"
      @cancel="showDownloadAll = false"
    />

    <OnlineConfirmDialog
      v-if="pendingFolder"
      :title="t('providers.downloadFolderTitle')"
      :message="t('providers.downloadFolderMessage', { name: pendingFolder.name })"
      :confirm-text="t('providers.downloadFolder')"
      :cancel-text="t('common.cancel')"
      @confirm="confirmDownloadFolder"
      @cancel="pendingFolder = null"
    />

    <ProviderCredentialDialog
      v-if="showCred"
      :provider-id="store.detected?.id ?? ''"
      :label="store.detected ? providerLabel(store.detected.id, store.detected.label, t) : ''"
      @saved="credHas = true"
      @close="showCred = false"
    />
  </div>
</template>
