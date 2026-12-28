<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useVirtualList } from '@renderer/composables/useVirtualList';
import { Film, LayoutList, LayoutGrid } from '@lucide/vue';
import type { MediaFile } from '@renderer/types/media';
import { useVirtualGrid } from '@renderer/composables/useVirtualGrid';
import { useCountLabel } from '@renderer/composables/useCountLabel';
import LibraryVideoRow from '@renderer/components/library/LibraryVideoRow.vue';
import LibraryMediaBulkBar from '@renderer/components/library/LibraryMediaBulkBar.vue';
import { useLibrarySelectionStore } from '@renderer/stores/library-selection';
import { usePlayerStore } from '@renderer/stores/player';
import VideoCard from '@renderer/components/library/VideoCard.vue';

const props = defineProps<{
  tracks: MediaFile[];
  viewMode: 'list' | 'grid';
}>();
const emit = defineEmits<{
  'update:viewMode': [mode: 'list' | 'grid'];
  play: [track: MediaFile];
  playAll: [];
}>();

const videoListRef = ref<HTMLElement | null>(null);
const videoListVirtualizer = useVirtualList({
  count: () => props.tracks.length,
  scrollEl: () => videoListRef.value,
  estimateSize: () => 52,
  measureElement: (el: Element) => el.getBoundingClientRect().height,
  overscan: 10
});

const videoGridRef = ref<HTMLElement | null>(null);
const grid = useVirtualGrid(videoGridRef, 210, 6);
const { fileCount } = useCountLabel();
const selection = useLibrarySelectionStore();
const player = usePlayerStore();
const selectedCount = computed(() => selection.count);

function getSelectedVideos(): MediaFile[] {
  return props.tracks.filter((track) => selection.has(track.path));
}
function toggleSelect(e: MouseEvent | undefined, track: MediaFile): void {
  if (e?.shiftKey) selection.selectRange(props.tracks, track.path);
  else selection.toggle(track.path);
}
function clearSelection(): void {
  selection.clear();
}
function playSelected(): void {
  const list = getSelectedVideos();
  if (list.length === 0) return;
  player.clearQueue();
  if (list.length > 1) player.addToQueueMultiple(list.slice(1));
  player.setTrack(list[0]);
  player.play();
  clearSelection();
}
function queueSelected(): void {
  for (const track of getSelectedVideos()) player.addToQueue(track);
  clearSelection();
}
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && selectedCount.value > 0) {
    e.preventDefault();
    clearSelection();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && props.tracks.length > 0) {
    e.preventDefault();
    for (const track of props.tracks) selection.add(track.path);
  }
}
watch(() => props.tracks, clearSelection);

const videoRowVirtualizer = useVirtualList({
  count: () => Math.ceil(props.tracks.length / grid.cols.value),
  scrollEl: () => videoGridRef.value,
  estimateSize: () => 220,
  overscan: 3
});

const visibleVideo = computed(() => {
  const items = videoRowVirtualizer.value.getVirtualItems();
  const cols = grid.cols.value;
  const result: Array<{ top: number; tracks: MediaFile[] }> = [];
  for (const row of items) {
    const start = row.index * cols;
    const end = Math.min(start + cols, props.tracks.length);
    result.push({
      top: row.start,
      tracks: props.tracks.slice(start, end)
    });
  }
  return result;
});

onMounted(() => {
  grid.observe();
  window.addEventListener('keydown', onKeydown);
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  grid.destroy();
});
</script>

<template>
  <div
    v-if="tracks.length === 0"
    class="flex flex-col items-center justify-center h-full gap-3 text-base-content/50"
  >
    <Film :size="48" class="opacity-30" />
    <p class="text-sm">{{ $t('library.noVideo') }}</p>
    <p class="text-xs">{{ $t('library.addFolderHint') }}</p>
  </div>
  <template v-else>
    <LibraryMediaBulkBar
      v-if="selectedCount > 0"
      :count="selectedCount"
      can-play
      @play="playSelected"
      @queue="queueSelected"
      @clear="clearSelection"
    />
    <div class="flex items-center justify-between px-4 py-2 border-b border-hairline shrink-0">
      <span class="text-xs text-base-content/50">{{ fileCount(tracks.length) }}</span>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
          :class="
            viewMode === 'list'
              ? 'bg-primary/10 text-primary-text'
              : 'text-base-content/50 hover:text-base-content hover:bg-base-content/10'
          "
          :title="$t('library.viewModeList')"
          :aria-label="$t('library.viewModeList')"
          @click="emit('update:viewMode', 'list')"
        >
          <LayoutList :size="14" />
        </button>
        <button
          type="button"
          class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
          :class="
            viewMode === 'grid'
              ? 'bg-primary/10 text-primary-text'
              : 'text-base-content/50 hover:text-base-content hover:bg-base-content/10'
          "
          :title="$t('library.viewModeGrid')"
          :aria-label="$t('library.viewModeGrid')"
          @click="emit('update:viewMode', 'grid')"
        >
          <LayoutGrid :size="14" />
        </button>
        <button
          type="button"
          class="fx-noise flex items-center gap-1 px-3 py-1 fx-depth rounded-field bg-primary/10 text-primary-text text-xs font-medium hover:bg-primary hover:text-primary-content transition-colors"
          @click="emit('playAll')"
        >
          <Film :size="12" /> {{ $t('library.playAll') }}
        </button>
      </div>
    </div>

    <template v-if="viewMode === 'list'">
      <div ref="videoListRef" class="flex-1 overflow-auto">
        <div
          :style="{
            height: videoListVirtualizer.getTotalSize() + 'px',
            width: '100%',
            position: 'relative'
          }"
        >
          <div
            v-for="v in videoListVirtualizer.getVirtualItems()"
            :key="'vl-' + v.key"
            :style="{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: v.size + 'px',
              transform: 'translateY(' + v.start + 'px)'
            }"
          >
            <LibraryVideoRow
              :track="tracks[v.index]"
              :selected="selection.has(tracks[v.index].path)"
              @play="emit('play', $event)"
              @select="toggleSelect(undefined, $event)"
            />
          </div>
        </div>
      </div>
    </template>

    <template v-else>
      <div ref="videoGridRef" class="flex-1 overflow-auto p-4">
        <div :style="{ height: videoRowVirtualizer.getTotalSize() + 'px', position: 'relative' }">
          <div
            v-for="row in visibleVideo"
            :key="'vr-' + row.top"
            :style="{
              position: 'absolute',
              top: row.top + 'px',
              left: 0,
              width: '100%',
              display: 'flex',
              gap: '12px',
              padding: '6px'
            }"
          >
            <VideoCard
              v-for="videoCard in row.tracks"
              :key="videoCard.path"
              :track="videoCard"
              :selected="selection.has(videoCard.path)"
              @play="emit('play', $event)"
              @select="toggleSelect(undefined, $event)"
            />
          </div>
        </div>
      </div>
    </template>
  </template>
</template>
