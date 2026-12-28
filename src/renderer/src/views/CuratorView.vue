<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { Loader2, ShieldCheck, Sparkles } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import PageHeader from '@renderer/components/ui/PageHeader.vue';
import { useCuratorStore } from '@renderer/stores/curator';
import CuratorSetup from '@renderer/components/curator/CuratorSetup.vue';
import CuratorReview from '@renderer/components/curator/CuratorReview.vue';
import CuratorSummary from '@renderer/components/curator/CuratorSummary.vue';
import CuratorKeepDialog from '@renderer/components/curator/CuratorKeepDialog.vue';

const { t } = useI18n();
const router = useRouter();
const store = useCuratorStore();
const keepDialogOpen = ref(false);

function onKeydown(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return;
  if (e.target instanceof HTMLElement) {
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  }
  if (document.querySelector('[role="dialog"], [role="menu"]')) return;
  e.preventDefault();
  store.reset();
  router.push('/library');
}

onMounted(() => {
  if (store.phase === 'setup') store.init();
  void store.loadKeepRules?.();
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <PageHeader :title="t('curator.title')" :subtitle="t('curator.subtitle')" :icon="Sparkles">
      <template #actions>
        <button
          type="button"
          data-testid="curator-keep-open"
          class="flex items-center gap-1.5 rounded-field border border-hairline px-2.5 py-1.5 text-xs text-base-content/70 hover:bg-base-content/10"
          @click="keepDialogOpen = true"
        >
          <ShieldCheck :size="14" />
          {{ t('curator.keepDialogTitle') }}
        </button>
      </template>
    </PageHeader>
    <CuratorKeepDialog v-model:open="keepDialogOpen" />
    <div
      class="min-h-0 flex-1"
      :class="store.phase === 'review' ? 'overflow-hidden' : 'overflow-auto'"
    >
      <CuratorSetup v-if="store.phase === 'setup'" />
      <div
        v-else-if="store.phase === 'loading'"
        class="flex h-full flex-col items-center justify-center gap-3 text-base-content/55"
      >
        <Loader2 :size="28" class="animate-spin text-primary-text" />
        <p class="text-sm">
          {{
            store.loadingMessage === 'analyzing'
              ? store.analysisProgress
                ? t('curator.analyzingProgress', {
                    done: store.analysisProgress.done,
                    total: store.analysisProgress.total
                  })
                : t('curator.analyzing')
              : t('curator.loading')
          }}
        </p>
        <button
          v-if="store.loadingMessage === 'analyzing'"
          type="button"
          class="rounded-field border border-hairline px-3 py-1.5 text-xs font-medium text-base-content/75 transition-colors hover:bg-base-content/10"
          @click="store.cancelAnalysis()"
        >
          {{ t('curator.cancel') }}
        </button>
      </div>
      <CuratorReview v-else-if="store.phase === 'review'" />
      <CuratorSummary v-else />
    </div>
  </div>
</template>
