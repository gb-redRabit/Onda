<script setup lang="ts">
import { onMounted } from 'vue';
import { Loader2, Sparkles } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import PageHeader from '@renderer/components/ui/PageHeader.vue';
import { useCuratorStore } from '@renderer/stores/curator';
import CuratorSetup from '@renderer/components/curator/CuratorSetup.vue';
import CuratorReview from '@renderer/components/curator/CuratorReview.vue';
import CuratorSummary from '@renderer/components/curator/CuratorSummary.vue';

const { t } = useI18n();
const store = useCuratorStore();

onMounted(() => {
  if (store.phase === 'setup') store.init();
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <PageHeader :title="t('curator.title')" :subtitle="t('curator.subtitle')" :icon="Sparkles" />
    <div class="min-h-0 flex-1 overflow-auto">
      <CuratorSetup v-if="store.phase === 'setup'" />
      <div
        v-else-if="store.phase === 'loading'"
        class="flex h-full flex-col items-center justify-center gap-3 text-base-content/55"
      >
        <Loader2 :size="28" class="animate-spin text-primary-text" />
        <p class="text-sm">
          {{ store.loadingMessage === 'analyzing' ? t('curator.analyzing') : t('curator.loading') }}
        </p>
      </div>
      <CuratorReview v-else-if="store.phase === 'review'" />
      <CuratorSummary v-else />
    </div>
  </div>
</template>
