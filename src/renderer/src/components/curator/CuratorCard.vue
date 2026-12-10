<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { Image as ImageIcon, Music2, Video } from '@lucide/vue';
import type { MediaFile } from '@renderer/types/media';
import type { CuratorImageAnalysis } from '@shared/types/curator';
import MediaCover from '@renderer/components/MediaCover.vue';
import { useThumbnails } from '@renderer/composables/useThumbnails';
import { formatDuration } from '@renderer/utils/formatters';

const props = defineProps<{
  file: MediaFile;
  analysis?: CuratorImageAnalysis;
  duplicate?: boolean;
  blurred?: boolean;
}>();

const { request, getThumb } = useThumbnails(1200);

function load(): void {
  if (props.file.type === 'image') request([props.file.path]);
}

onMounted(load);
watch(() => props.file.path, load);

const thumb = computed(() => getThumb(props.file.path));
const title = computed(() => props.file.metadata?.title || props.file.name.replace(/\.[^.]+$/, ''));
const artist = computed(
  () => props.file.metadata?.artist || props.file.metadata?.albumArtist || ''
);
const album = computed(() => props.file.metadata?.album || '');
const year = computed(() => props.file.metadata?.year);
const duration = computed(() => formatDuration(props.file.duration ?? 0));
const folder = computed(() => props.file.path.replace(/[\\/][^\\/]+$/, ''));
</script>

<template>
  <article
    data-testid="curator-card"
    class="relative flex h-full min-h-0 flex-col overflow-hidden rounded-box border border-hairline bg-base-100 fx-depth"
  >
    <div class="relative flex min-h-0 flex-1 items-center justify-center bg-neutral/70">
      <img
        v-if="file.type === 'image' && thumb"
        :src="thumb"
        :alt="title"
        class="max-h-full max-w-full object-contain"
        draggable="false"
      />
      <MediaCover
        v-else-if="file.type === 'audio'"
        :path="file.path"
        :size="520"
        :autoplay="true"
        fallback="music"
        class="h-full w-full"
      />
      <div v-else class="flex flex-col items-center gap-3 text-base-content/50">
        <ImageIcon :size="48" class="opacity-40" />
        <span class="text-xs">{{ $t('curator.loading') }}</span>
      </div>

      <div class="absolute left-3 top-3 flex flex-wrap gap-1.5">
        <span
          v-if="file.type === 'audio'"
          class="rounded-full bg-neutral/70 px-2 py-1 text-2xs font-medium text-neutral-content backdrop-blur"
        >
          <Music2 :size="11" class="mr-1 inline" />
          {{ $t('curator.music') }}
        </span>
        <span
          v-if="file.hasVideoCover"
          class="rounded-full bg-primary/80 px-2 py-1 text-2xs font-medium text-primary-content backdrop-blur"
        >
          <Video :size="11" class="mr-1 inline" />
          {{ $t('curator.videoCover') }}
        </span>
        <span
          v-if="duplicate"
          class="rounded-full bg-warning/85 px-2 py-1 text-2xs font-medium text-warning-content backdrop-blur"
        >
          {{ $t('curator.duplicate') }}
        </span>
        <span
          v-if="blurred"
          class="rounded-full bg-error/85 px-2 py-1 text-2xs font-medium text-error-content backdrop-blur"
        >
          {{ $t('curator.blurred') }}
        </span>
      </div>
    </div>

    <div class="shrink-0 space-y-1 border-t border-hairline p-4">
      <h2 class="truncate text-lg font-semibold">{{ title }}</h2>
      <p v-if="artist || album" class="truncate text-sm text-base-content/60">
        {{ [artist, album].filter(Boolean).join(' · ') }}
      </p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/50">
        <span v-if="year">{{ year }}</span>
        <span v-if="file.type === 'audio'">{{ duration }}</span>
        <span class="truncate">{{ folder }}</span>
        <span v-if="analysis" class="font-mono">
          {{ $t('curator.blurScore', { score: Math.round(analysis.blur) }) }}
        </span>
      </div>
    </div>
  </article>
</template>
