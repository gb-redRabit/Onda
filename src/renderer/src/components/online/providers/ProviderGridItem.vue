<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Folder, File as FileIcon, Download, Check, Play } from '@lucide/vue';
import { formatFileSize } from '@renderer/utils/formatters';
import type { RemoteItem } from '@shared/types/providers';
import type { ProviderViewPrefs } from '@renderer/composables/useProviderViewPrefs';

defineProps<{
  item: RemoteItem;
  prefs: ProviderViewPrefs;
  downloaded: boolean;
}>();

const emit = defineEmits<{
  open: [item: RemoteItem];
  downloadFolder: [item: RemoteItem];
  play: [item: RemoteItem];
  download: [item: RemoteItem];
}>();

const { t } = useI18n();

function formatSize(bytes?: number): string {
  return bytes && bytes > 0 ? formatFileSize(bytes) : '';
}
</script>

<template>
  <div
    v-if="item.kind === 'folder'"
    v-activate
    data-testid="providers-folder"
    class="group relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-box border border-hairline bg-base-100 p-3 text-left transition-colors hover:border-primary hover:shadow-lg"
    :title="item.name"
    @click="emit('open', item)"
  >
    <div
      v-if="prefs.showCover"
      class="flex items-center justify-center rounded-box bg-primary/10"
      :style="{ height: prefs.previewHeight + 'px' }"
    >
      <Folder :size="28" class="text-primary-text" />
    </div>
    <span v-if="prefs.showTitle" class="line-clamp-2 pr-8 text-sm font-medium">
      {{ item.name }}
    </span>
    <span v-if="prefs.showSize" class="mt-auto text-xs text-base-content/50">
      {{ t('providers.folder') }}
    </span>
    <button
      type="button"
      class="absolute bottom-2 right-2 rounded-field border border-hairline p-1 text-base-content/70 transition-colors hover:border-primary hover:text-primary-text"
      data-testid="providers-download-folder"
      :title="t('providers.downloadFolder')"
      :aria-label="t('providers.downloadFolder')"
      @click.stop="emit('downloadFolder', item)"
    >
      <Download :size="14" />
    </button>
  </div>

  <div
    v-else
    data-testid="providers-file"
    class="group flex min-w-0 flex-col gap-2 rounded-box border border-hairline bg-base-100 p-3"
  >
    <div
      v-if="prefs.showCover"
      class="relative flex items-center justify-center overflow-hidden rounded-box bg-base-content/5"
      :style="{ height: prefs.previewHeight + 'px' }"
    >
      <img
        v-if="item.thumbnail"
        :src="item.thumbnail"
        alt=""
        class="h-full w-full object-cover"
        loading="lazy"
      />
      <FileIcon v-else :size="30" class="text-base-content/50" />
      <button
        type="button"
        data-testid="providers-play"
        class="absolute right-1 top-1 rounded-full bg-scrim/55 p-1.5 text-scrim-contrast opacity-0 transition-opacity hover:bg-canvas/75 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
        :aria-label="t('providers.play')"
        :title="t('providers.play')"
        @click="emit('play', item)"
      >
        <Play :size="16" />
      </button>
    </div>
    <span v-if="prefs.showTitle" class="line-clamp-2 text-sm font-medium" :title="item.name">{{
      item.name
    }}</span>
    <div class="mt-auto flex items-center justify-between gap-2">
      <span v-if="prefs.showSize" class="truncate text-xs text-base-content/50">{{
        formatSize(item.size) || t('providers.file')
      }}</span>
      <button
        v-if="!prefs.showCover"
        type="button"
        data-testid="providers-play"
        class="shrink-0 rounded-field border border-hairline p-1 text-base-content/70 transition-colors hover:border-primary hover:text-primary-text"
        :aria-label="t('providers.play')"
        :title="t('providers.play')"
        @click="emit('play', item)"
      >
        <Play :size="13" />
      </button>
      <span
        v-if="downloaded"
        class="flex shrink-0 items-center gap-1 text-xs text-success"
        data-testid="providers-downloaded"
      >
        <Check :size="13" /> {{ t('providers.downloaded') }}
      </span>
      <button
        v-else
        type="button"
        data-testid="providers-download"
        class="flex shrink-0 items-center gap-1 rounded-field border border-hairline px-2 py-1 text-xs text-base-content/80 transition-colors hover:border-primary hover:text-primary-text"
        :title="t('providers.download')"
        :aria-label="t('providers.download')"
        @click="emit('download', item)"
      >
        <Download :size="13" /> {{ t('providers.download') }}
      </button>
    </div>
  </div>
</template>
