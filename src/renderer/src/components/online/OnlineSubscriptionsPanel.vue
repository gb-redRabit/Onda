<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Bell, Compass } from '@lucide/vue';
import EmptyState from '@renderer/components/ui/EmptyState.vue';
import Button from '@renderer/components/ui/Button.vue';
import OnlineSubscriptionCard from './OnlineSubscriptionCard.vue';
import Loader from '@renderer/components/layout/Loader.vue';
import type { Subscription } from '@renderer/types/online';

defineProps<{
  subscriptions: Subscription[];
  loaded: boolean;
  checkingChannelId: string | null;
  isQueuing: (channelId: string) => boolean;
}>();
const emit = defineEmits<{
  openChannel: [string];
  downloadMissing: [Subscription];
  downloadNew: [Subscription];
  checkNow: [string];
  toggleAutoDownload: [string, boolean];
  openPrefs: [Subscription];
  unfollow: [string];
  discover: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div data-testid="online-subscriptions-panel" class="space-y-4">
    <Loader v-if="!loaded" overlay :label="$t('common.loading')" />

    <EmptyState
      v-else-if="subscriptions.length === 0"
      variant="plain"
      :icon="Bell"
      :title="t('youtube.noSubscriptions')"
      :description="t('youtube.noSubscriptionsHint')"
    >
      <Button variant="soft" size="md" class="mt-4" @click="emit('discover')">
        <Compass :size="14" />
        {{ t('youtube.discoverTab') }}
      </Button>
    </EmptyState>
    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      <OnlineSubscriptionCard
        v-for="sub in subscriptions"
        :key="sub.channelId"
        :sub="sub"
        :loading-channel-id="checkingChannelId"
        :is-queuing="isQueuing"
        @open-channel="emit('openChannel', $event)"
        @download-missing="emit('downloadMissing', $event)"
        @download-new="emit('downloadNew', $event)"
        @check-now="emit('checkNow', $event)"
        @toggle-auto-download="(id, enabled) => emit('toggleAutoDownload', id, enabled)"
        @open-prefs="emit('openPrefs', $event)"
        @unfollow="emit('unfollow', $event)"
      />
    </div>
  </div>
</template>
