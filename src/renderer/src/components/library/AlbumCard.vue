<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { MediaFile } from '@renderer/types/media';
import { usePlayerStore } from '@renderer/stores/player';
import { Music2 } from '@lucide/vue';
import MediaCover from '@renderer/components/MediaCover.vue';
import PlaylistAddMenu from './PlaylistAddMenu.vue';
import { useLibraryContextMenu } from '@renderer/composables/useLibraryContextMenu';
import { groupLabel } from '@renderer/utils/libraryLabels';

const { t } = useI18n();

const props = defineProps<{
  name: string;
  tracks: MediaFile[];
}>();

const emit = defineEmits<{
  play: [tracks: MediaFile[]];
}>();

const player = usePlayerStore();
const { showAlbumMenu } = useLibraryContextMenu(); // okładka albumu = pierwszy plik audio z którego da się wyciągnąć okładkę
const firstAudio = computed(() => props.tracks.find((t) => t.type === 'audio') ?? props.tracks[0]);
// Ten sam kubełek co `MediaCover` poniżej (`size: 28` → 64 px), żeby trafiać
// we wpisy wariantowe, a nie w pełne okładki 500 px.
const COVER_SIZE = 28;
const cover = computed(() => player.getCover(firstAudio.value?.path || '', COVER_SIZE));
const artist = computed(
  () =>
    firstAudio.value?.metadata?.artist || props.tracks[0]?.metadata?.artist || t('common.unknown')
);
const year = computed(() => firstAudio.value?.metadata?.year ?? props.tracks[0]?.metadata?.year);
const count = computed(() => props.tracks.length);

// Okładki ładuje MediaCover przez wspólny IntersectionObserver — ręczne
// `loadCover` na hover/mount było duplikatem i obciążało bibliotekę.
const displayPath = computed(() => {
  for (const tr of props.tracks) {
    const c = player.getCover(tr.path, COVER_SIZE);
    if (c.data && c.type === 'image') return tr.path;
  }
  return firstAudio.value?.path || props.tracks[0]?.path;
});
const displayCover = computed(() => player.getCover(displayPath.value || '', COVER_SIZE));

function onContextMenu(e: MouseEvent) {
  showAlbumMenu(e, props.name, props.tracks);
}

function onDragStart(e: DragEvent) {
  e.dataTransfer?.setData('text/plain', JSON.stringify({ paths: props.tracks.map((t) => t.path) }));
  e.dataTransfer!.effectAllowed = 'move';
}
</script>

<template>
  <button
    type="button"
    class="flex-1 flex flex-col fx-depth rounded-box fx-noise bg-base-100 border border-hairline hover:bg-base-content/10 transition overflow-hidden group text-left min-w-0"
    draggable="true"
    @click="emit('play', tracks)"
    @contextmenu.prevent="onContextMenu"
    @dragstart="onDragStart"
  >
    <div
      class="w-full aspect-square bg-neutral flex items-center justify-center relative overflow-hidden"
    >
      <MediaCover
        :path="displayPath"
        :cover="displayCover.data ? displayCover : cover"
        :size="COVER_SIZE"
        :render-as-video="false"
        still
        fallback="disc"
      />
      <div
        class="absolute inset-0 flex items-center justify-center bg-neutral/0 group-hover:bg-neutral/20 transition-colors"
      >
        <div
          class="w-10 h-10 rounded-full bg-primary/90 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
        >
          <Music2 :size="18" class="text-primary-content ml-0.5" />
        </div>
      </div>
      <div
        class="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
        @click.stop
      >
        <PlaylistAddMenu
          :tracks="tracks"
          mode="add"
          button-class="w-7 h-7 rounded-full bg-neutral/60 backdrop-blur-sm text-neutral-content hover:bg-neutral/80 flex items-center justify-center fx-depth"
        />
      </div>
    </div>
    <div class="p-2.5">
      <div class="text-sm font-medium truncate">{{ groupLabel(name, t) }}</div>
      <div class="text-xs text-base-content/50 mt-0.5 truncate">
        {{ artist }} · {{ count }} {{ $t('common.tracks') }} <span v-if="year">· {{ year }}</span>
      </div>
    </div>
  </button>
</template>
