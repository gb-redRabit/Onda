<script setup lang="ts">
import { ref, computed, inject } from 'vue';
import { ChevronLeft, ChevronRight, ChevronUp, Home } from '@lucide/vue';
import { useExplorerStore } from '@renderer/stores/explorer';
import { useSettingsStore } from '@renderer/stores/settings';
import { useI18n } from 'vue-i18n';
import { buildSegments } from './segments';
import { applyExplorerTransfer } from '@renderer/utils/explorerSync';

const explorer = useExplorerStore();
const settings = useSettingsStore();
const { t } = useI18n();
const showConfirm = inject<(msg: string) => Promise<boolean>>('showConfirm', async (msg: string) =>
  confirm(msg)
);

const dropTargetIdx = ref(-2);
const dragEnterCount = ref(0);

/**
 * Segmenty breadcrumb, każdy niesie ścieżkę, do której nawiguje. Zobacz buildSegments,
 * dlaczego kluczem jest ścieżka, a nie indeks.
 */
const segments = computed(() => buildSegments(explorer.currentPath));

function onDragOver(e: DragEvent, idx: number) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = e.ctrlKey || e.metaKey ? 'copy' : 'move';
  dropTargetIdx.value = idx;
}

function onDragEnter(_e: DragEvent, idx: number) {
  dragEnterCount.value++;
  dropTargetIdx.value = idx;
}

function onDragLeave(_e: DragEvent) {
  dragEnterCount.value--;
  if (dragEnterCount.value <= 0) {
    dragEnterCount.value = 0;
    dropTargetIdx.value = -2;
  }
}

async function onDrop(e: DragEvent, targetPath: string) {
  e.preventDefault();
  dropTargetIdx.value = -2;
  dragEnterCount.value = 0;
  const raw = e.dataTransfer?.getData('text/plain') || '';
  const paths = raw.split('\n').filter(Boolean);
  if (paths.length === 0) return;
  const ctrl = e.ctrlKey || e.metaKey;
  if (settings.explorer.confirmBeforeMove) {
    const key = ctrl ? 'explorer.copyConfirm' : 'explorer.moveConfirm';
    const ok = await showConfirm(
      t(key, { n: paths.length, dir: targetPath.split('\\').pop() || targetPath })
    );
    if (!ok) return;
  }
  const mode = ctrl ? 'copy' : 'move';
  const changes = await window.api?.invoke(
    mode === 'copy' ? 'fs:copy' : 'fs:move',
    paths,
    targetPath
  );
  applyExplorerTransfer(explorer, changes, mode, () => {
    explorer.loadFiles(explorer.currentPath);
    window.api?.send('explorer:refreshAll');
  });
}
</script>

<template>
  <div class="flex gap-0.5">
    <button
      type="button"
      class="fx-noise p-1.5 fx-depth rounded-field text-base-content/50 hover:bg-base-content/10 disabled:opacity-30 transition-colors"
      :disabled="!explorer.canGoBack"
      :aria-label="$t('explorer.back')"
      :title="$t('explorer.back')"
      @click="explorer.goBack"
    >
      <ChevronLeft :size="16" class="pointer-events-none" />
    </button>
    <button
      type="button"
      class="fx-noise p-1.5 fx-depth rounded-field text-base-content/50 hover:bg-base-content/10 disabled:opacity-30 transition-colors"
      :disabled="!explorer.canGoForward"
      :aria-label="$t('explorer.forward')"
      :title="$t('explorer.forward')"
      @click="explorer.goForward"
    >
      <ChevronRight :size="16" class="pointer-events-none" />
    </button>
    <button
      type="button"
      class="fx-noise p-1.5 fx-depth rounded-field text-base-content/50 hover:bg-base-content/10 disabled:opacity-30 transition-colors"
      :disabled="!explorer.canGoUp"
      :aria-label="$t('explorer.up')"
      :title="$t('explorer.up')"
      @click="explorer.goUp"
    >
      <ChevronUp :size="16" class="pointer-events-none" />
    </button>
  </div>
  <div
    class="flex-1 flex items-center gap-0.5 px-2 py-1 rounded-field bg-base-100 border border-hairline text-xs overflow-hidden"
    @dragover.prevent
    @drop.prevent
  >
    <button
      type="button"
      class="fx-noise shrink-0 p-0.5 text-base-content/50 hover:text-base-content transition-colors"
      :class="{ 'ring-2 ring-primary bg-primary/50 fx-depth rounded-field': dropTargetIdx === -1 }"
      :aria-label="$t('explorer.home')"
      :title="$t('explorer.home')"
      @click="explorer.navigateTo('')"
      @dragover="onDragOver($event, -1)"
      @dragenter="onDragEnter($event, -1)"
      @dragleave="onDragLeave"
      @drop="onDrop($event, '')"
    >
      <Home :size="12" class="pointer-events-none" />
    </button>
    <template v-if="explorer.currentPath">
      <template v-for="seg in segments" :key="seg.path">
        <span v-if="seg.idx > 0" class="text-base-content/50">\</span>
        <button
          type="button"
          :data-testid="`explorer-crumb-${seg.idx}`"
          :data-crumb-path="seg.path"
          class="fx-noise px-1 py-0.5 fx-depth rounded-field hover:bg-base-content/10 text-base-content/70 hover:text-base-content transition-colors truncate max-w-30"
          :class="{ 'ring-2 ring-primary bg-primary/50': dropTargetIdx === seg.idx }"
          @click="explorer.navigateTo(seg.path)"
          @dragover="onDragOver($event, seg.idx)"
          @dragenter="onDragEnter($event, seg.idx)"
          @dragleave="onDragLeave"
          @drop="onDrop($event, seg.path)"
        >
          {{ seg.part }}
        </button>
      </template>
    </template>
    <span v-else class="text-base-content/50 px-1">{{ $t('explorer.thisComputer') }}</span>
  </div>
</template>
