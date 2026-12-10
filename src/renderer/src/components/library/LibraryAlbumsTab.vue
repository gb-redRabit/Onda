<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useVirtualList } from '@renderer/composables/useVirtualList';
import { Disc3, LayoutList, LayoutGrid } from '@lucide/vue';
import type { MediaFile } from '@renderer/types/media';
import { useVirtualGrid } from '@renderer/composables/useVirtualGrid';
import { useCountLabel } from '@renderer/composables/useCountLabel';
import AlbumCard from '@renderer/components/library/AlbumCard.vue';
import MediaCover from '@renderer/components/MediaCover.vue';
import { groupLabel } from '@renderer/utils/libraryLabels';
import { useLibraryContextMenu } from '@renderer/composables/useLibraryContextMenu';

const { trackCount } = useCountLabel();
const { showAlbumMenu } = useLibraryContextMenu();

const props = defineProps<{
  albums: Array<[string, MediaFile[]]>;
  viewMode: 'list' | 'grid';
}>();
const emit = defineEmits<{
  'update:viewMode': [mode: 'list' | 'grid'];
  playTracks: [tracks: MediaFile[]];
}>();

// Okładki ładuje MediaCover przez wspólny IntersectionObserver; ręczne
// `loadCover` na hover było duplikatem (K21).

const sortKey = ref<'name' | 'count' | 'year'>('name');
const sortedAlbums = computed(() => {
  const list = [...props.albums];
  if (sortKey.value === 'count') list.sort((a, b) => b[1].length - a[1].length);
  else if (sortKey.value === 'year')
    list.sort((a, b) => (b[1][0]?.metadata?.year || 0) - (a[1][0]?.metadata?.year || 0));
  else list.sort((a, b) => a[0].localeCompare(b[0]));
  return list;
});

const albumListRef = ref<HTMLElement | null>(null);
const albumListVirtualizer = useVirtualList({
  count: () => sortedAlbums.value.length,
  scrollEl: () => albumListRef.value,
  estimateSize: () => 56,
  overscan: 10
});

const albumGridRef = ref<HTMLElement | null>(null);
const grid = useVirtualGrid(albumGridRef, 200, 5);

const albumRowVirtualizer = useVirtualList({
  count: () => Math.ceil(sortedAlbums.value.length / grid.cols.value),
  scrollEl: () => albumGridRef.value,
  estimateSize: () => 256,
  overscan: 3
});

const visibleAlbums = computed(() => {
  const items = albumRowVirtualizer.value.getVirtualItems();
  const cols = grid.cols.value;
  const result: Array<{ top: number; albums: Array<[string, MediaFile[]]> }> = [];
  for (const row of items) {
    const start = row.index * cols;
    const end = Math.min(start + cols, sortedAlbums.value.length);
    result.push({
      top: row.start,
      albums: sortedAlbums.value.slice(start, end)
    });
  }
  return result;
});

onMounted(() => grid.observe());
onUnmounted(() => grid.destroy());
</script>

<template>
  <div
    v-if="albums.length === 0"
    class="flex flex-col items-center justify-center h-full gap-3 text-base-content/50"
  >
    <Disc3 :size="48" class="opacity-30" />
    <p class="text-sm">{{ $t('library.noAlbums') }}</p>
  </div>
  <template v-else>
    <div
      class="flex items-center justify-between px-4 py-2 border-b border-hairline bg-base-100/50 backdrop-blur shrink-0 sticky top-0 z-1"
    >
      <span class="text-xs font-medium text-base-content/60">
        {{ albums.length }} {{ $t('library.albumsCount') }}</span
      >
      <div class="flex items-center gap-1.5">
        <select
          v-model="sortKey"
          :aria-label="$t('library.sortBy')"
          class="px-2 py-1 rounded-field bg-base-100 border border-hairline text-xs focus-visible:border-primary focus-visible:outline-hidden"
        >
          <option value="name">{{ $t('library.sortAlbumsByName') }}</option>
          <option value="count">{{ $t('library.sortAlbumsByCount') }}</option>
          <option value="year">{{ $t('library.sortAlbumsByYear') }}</option>
        </select>
        <button
          type="button"
          class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
          :class="
            viewMode === 'list'
              ? 'bg-primary text-primary-content'
              : 'bg-base-100 border border-hairline text-base-content/50 hover:text-base-content hover:border-primary/30'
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
              ? 'bg-primary text-primary-content'
              : 'bg-base-100 border border-hairline text-base-content/50 hover:text-base-content hover:border-primary/30'
          "
          :title="$t('library.viewModeGrid')"
          :aria-label="$t('library.viewModeGrid')"
          @click="emit('update:viewMode', 'grid')"
        >
          <LayoutGrid :size="14" />
        </button>
      </div>
    </div>

    <template v-if="viewMode === 'list'">
      <div ref="albumListRef" class="flex-1 overflow-auto">
        <div
          :style="{
            height: albumListVirtualizer.getTotalSize() + 'px',
            width: '100%',
            position: 'relative'
          }"
        >
          <div
            v-for="v in albumListVirtualizer.getVirtualItems()"
            :key="'al-' + v.key"
            :style="{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: v.size + 'px',
              transform: 'translateY(' + v.start + 'px)'
            }"
          >
            <div
              v-activate
              class="flex items-center gap-3 px-4 py-2 hover:bg-base-100 border border-transparent hover:border-hairline hover:shadow-sm rounded-field transition cursor-pointer h-full mx-2"
              @click="emit('playTracks', sortedAlbums[v.index][1])"
              @contextmenu.prevent="
                showAlbumMenu($event, sortedAlbums[v.index][0], sortedAlbums[v.index][1])
              "
            >
              <div
                class="w-10 h-10 rounded-field overflow-hidden bg-base-200 border border-hairline shrink-0 flex items-center justify-center"
              >
                <MediaCover
                  :path="sortedAlbums[v.index][1][0]?.path"
                  :size="16"
                  :render-as-video="false"
                  still
                  fallback="disc"
                />
              </div>
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium truncate">
                  {{ groupLabel(sortedAlbums[v.index][0], $t) }}
                </div>
                <div class="text-xs text-base-content/50 truncate">
                  {{ sortedAlbums[v.index][1][0]?.metadata?.artist || $t('common.unknown') }} ·
                  {{ trackCount(sortedAlbums[v.index][1].length) }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <template v-else>
      <div ref="albumGridRef" class="flex-1 overflow-auto p-4">
        <div :style="{ height: albumRowVirtualizer.getTotalSize() + 'px', position: 'relative' }">
          <div
            v-for="row in visibleAlbums"
            :key="'ar-' + row.top"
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
            <AlbumCard
              v-for="[name, tracks] in row.albums"
              :key="name"
              :name="name"
              :tracks="tracks"
              @play="emit('playTracks', $event)"
            />
          </div>
        </div>
      </div>
    </template>
  </template>
</template>
