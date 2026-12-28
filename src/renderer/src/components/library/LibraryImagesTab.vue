<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useVirtualList } from '@renderer/composables/useVirtualList';
import { Images } from '@lucide/vue';
import type { MediaFile } from '@renderer/types/media';
import { useLibraryContextMenu } from '@renderer/composables/useLibraryContextMenu';
import { useThumbnails } from '@renderer/composables/useThumbnails';
import { useCountLabel } from '@renderer/composables/useCountLabel';
import { useLibrarySelectionStore } from '@renderer/stores/library-selection';
import LibraryMediaBulkBar from '@renderer/components/library/LibraryMediaBulkBar.vue';

const props = defineProps<{
  images: MediaFile[];
}>();
const emit = defineEmits<{
  open: [index: number];
}>();

const { showImageMenu } = useLibraryContextMenu();
const { fileCount } = useCountLabel();
const selection = useLibrarySelectionStore();
const selectedCount = computed(() => selection.count);

function toggleSelect(e: MouseEvent | undefined, image: MediaFile): void {
  if (e?.shiftKey) selection.selectRange(props.images, image.path);
  else selection.toggle(image.path);
}
function clearSelection(): void {
  selection.clear();
}
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && selectedCount.value > 0) {
    e.preventDefault();
    clearSelection();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && props.images.length > 0) {
    e.preventDefault();
    for (const image of props.images) selection.add(image.path);
  }
}
watch(() => props.images, clearSelection);

function onImageContext(e: MouseEvent, img: MediaFile) {
  // znajdź index w oryginalnej liście dla viewera
  const idx = props.images.findIndex((x) => x.path === img.path);
  showImageMenu(e, img, () => emit('open', idx >= 0 ? idx : 0));
}

const imageGridRef = ref<HTMLElement | null>(null);
const imageCols = ref(6);
const imageCellSize = ref(180);
// Miniatura w pikselach fizycznych odpowiada rzeczywistemu kafelkowi; przy
// oknie 150–200% stary stały rozmiar 320 px był rozciągany.
const { request, getThumb } = useThumbnails(() => imageCellSize.value);

const imageRowVirtualizer = useVirtualList({
  count: () => Math.ceil(props.images.length / imageCols.value),
  scrollEl: () => imageGridRef.value,
  estimateSize: () => imageCellSize.value + 52,
  overscan: 3
});

let rowObserver: ResizeObserver | null = null;

function updateImageCols() {
  const el = imageGridRef.value;
  if (!el) return;
  const w = el.clientWidth;
  const cols = Math.max(2, Math.floor(w / 200));
  imageCols.value = cols;
  const gaps = (cols - 1) * 12;
  imageCellSize.value = Math.max(120, Math.floor((w - 44 - gaps) / cols));
  imageRowVirtualizer.value.measure();
}

const visibleImages = computed(() => {
  const items = imageRowVirtualizer.value.getVirtualItems();
  const cols = imageCols.value;
  const result: Array<{ top: number; items: Array<{ img: MediaFile; index: number }> }> = [];
  for (const row of items) {
    const start = row.index * cols;
    const end = Math.min(start + cols, props.images.length);
    result.push({
      top: row.start,
      items: props.images.slice(start, end).map((img, i) => ({ img, index: start + i }))
    });
  }
  return result;
});

watch(
  () => visibleImages.value,
  (rows) => {
    const paths: string[] = [];
    for (const row of rows) for (const item of row.items) paths.push(item.img.path);
    if (paths.length) request(paths);
  },
  { immediate: true }
);

onMounted(() => {
  updateImageCols();
  window.addEventListener('keydown', onKeydown);
});

watch(
  imageGridRef,
  (el) => {
    rowObserver?.disconnect();
    rowObserver = null;
    if (!el) return;
    rowObserver = new ResizeObserver(() => updateImageCols());
    rowObserver.observe(el);
    updateImageCols();
  },
  { flush: 'post' }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  rowObserver?.disconnect();
  rowObserver = null;
});
</script>

<template>
  <div
    v-if="images.length === 0"
    class="flex flex-col items-center justify-center h-full gap-3 text-base-content/50"
  >
    <Images :size="48" class="opacity-30" />
    <p class="text-sm">{{ $t('library.noImages') }}</p>
    <p class="text-xs">{{ $t('library.addFolderHint') }}</p>
  </div>
  <template v-else>
    <LibraryMediaBulkBar v-if="selectedCount > 0" :count="selectedCount" @clear="clearSelection" />
    <div class="flex items-center justify-between px-4 py-2 border-b border-hairline shrink-0">
      <span class="text-xs text-base-content/50">{{ fileCount(images.length) }}</span>
    </div>
    <div ref="imageGridRef" class="flex-1 overflow-auto p-4">
      <div :style="{ height: imageRowVirtualizer.getTotalSize() + 'px', position: 'relative' }">
        <div
          v-for="row in visibleImages"
          :key="'imgr-' + row.top"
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
          <div v-for="item in row.items" :key="item.img.path" class="relative shrink-0">
            <button
              type="button"
              class="group fx-depth rounded-box fx-noise overflow-hidden bg-base-100 border hover:border-primary transition-colors text-left flex flex-col w-full"
              :class="
                selection.has(item.img.path)
                  ? 'border-primary ring-1 ring-primary/30'
                  : 'border-hairline'
              "
              :style="{ width: imageCellSize + 'px' }"
              :title="item.img.name"
              :aria-label="item.img.name"
              @dblclick="emit('open', item.index)"
              @contextmenu.prevent="onImageContext($event, item.img)"
            >
              <div
                class="aspect-square bg-base-200/(--glass-alpha) overflow-hidden flex items-center justify-center"
              >
                <img
                  v-if="getThumb(item.img.path)"
                  :src="getThumb(item.img.path)"
                  :alt="item.img.name"
                  class="w-full h-full object-cover transition-transform duration-200 hover:scale-105 group-hover:scale-105"
                  loading="lazy"
                />
                <div v-else class="w-full h-full flex items-center justify-center bg-base-200">
                  <Images :size="20" class="text-base-content/55" />
                </div>
              </div>
              <div class="px-2.5 py-2 min-w-0">
                <div class="text-xs font-medium truncate">{{ item.img.name }}</div>
              </div>
            </button>
            <input
              type="checkbox"
              data-testid="image-select"
              class="absolute left-2 top-2 z-10 accent-primary"
              :checked="selection.has(item.img.path)"
              :aria-label="$t('common.select')"
              @click.stop="toggleSelect($event, item.img)"
            />
          </div>
        </div>
      </div>
    </div>
  </template>
</template>
