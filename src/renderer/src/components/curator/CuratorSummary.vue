<script setup lang="ts">
import { CheckCircle2, Clock, RotateCcw, Trash2 } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useCuratorStore } from '@renderer/stores/curator';

const { t } = useI18n();
const router = useRouter();
const store = useCuratorStore();

function backToLibrary(): void {
  store.reset();
  router.push('/library');
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-2xl flex-col items-center gap-6 p-8 text-center">
    <div class="grid h-16 w-16 place-items-center rounded-full bg-success/15 text-success">
      <CheckCircle2 :size="32" />
    </div>
    <div>
      <h2 class="text-xl font-semibold">{{ t('curator.summaryTitle') }}</h2>
      <p class="mt-2 text-sm text-base-content/60">
        {{ t('curator.summaryKept', { n: store.keptCount }) }} ·
        {{ t('curator.summaryDeleted', { n: store.deleted.length }) }} ·
        {{ t('curator.summaryLater', { n: store.later.length }) }}
      </p>
    </div>

    <div
      v-if="store.deleted.length"
      class="w-full rounded-box border border-hairline bg-base-100 p-4 text-left"
    >
      <div class="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Trash2 :size="15" class="text-error" />
        {{ t('curator.deleted') }}
      </div>
      <ul class="max-h-64 space-y-1 overflow-auto text-xs text-base-content/60">
        <li v-for="path in store.deleted" :key="path" class="truncate" :title="path">
          {{ path }}
        </li>
      </ul>
    </div>

    <div
      v-if="store.later.length"
      class="w-full rounded-box border border-hairline bg-base-100 p-4 text-left"
    >
      <div class="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Clock :size="15" class="text-warning" />
        {{ t('curator.laterTitle') }}
      </div>
      <ul class="max-h-64 space-y-1 overflow-auto text-xs text-base-content/60">
        <li v-for="file in store.later" :key="file.path" class="truncate" :title="file.path">
          {{ file.path }}
        </li>
      </ul>
    </div>

    <div class="flex flex-wrap items-center justify-center gap-3">
      <button
        v-if="store.later.length"
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field border border-warning/40 bg-warning/10 px-5 py-2.5 text-sm font-semibold text-warning transition-colors hover:bg-warning/20"
        @click="store.reviewLater()"
      >
        <Clock :size="15" />
        {{ t('curator.reviewLater') }}
      </button>
      <button
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content transition-colors hover:bg-primary/90"
        @click="backToLibrary"
      >
        {{ t('curator.backToLibrary') }}
      </button>
      <button
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field border border-hairline px-5 py-2.5 text-sm font-medium text-base-content/70 transition-colors hover:bg-base-content/10"
        @click="store.reset()"
      >
        <RotateCcw :size="15" />
        {{ t('curator.newSession') }}
      </button>
    </div>
  </div>
</template>
