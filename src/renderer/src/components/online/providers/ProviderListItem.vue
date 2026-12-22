<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Folder, File as FileIcon, Download, Check, Play } from '@lucide/vue';
import { formatFileSize } from '@renderer/utils/formatters';
import type { RemoteItem } from '@shared/types/providers';
import type { ProviderViewPrefs } from '@renderer/composables/useProviderViewPrefs';

defineProps<{
  item: RemoteItem;
  prefs: ProviderViewPrefs;
  thumbSize: string;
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
    class="group flex cursor-pointer items-center gap-3 rounded-box border border-hairline bg-base-100 p-2 text-left transition-colors hover:border-primary hover:shadow-lg"
    :title="item.name"
    @click="emit('open', item)"
  >
    <div
      v-if="prefs.showCover"
      class="flex shrink-0 items-center justify-center overflow-hidden rounded-field bg-primary/10"
      :style="{ width: thumbSize, height: thumbSize }"
    >
      <Folder :size="28" class="text-primary-text" />
    </div>
    <div class="min-w-0 flex-1">
      <p v-if="prefs.showTitle" class="truncate text-sm font-medium">
        {{ item.name }}
      </p>
      <p v-if="prefs.showSize" class="text-xs text-base-content/50">
        {{ t('providers.folder') }}
      </p>
    </div>
    <button
      type="button"
      class="shrink-0 rounded-field border border-hairline p-1.5 text-base-content/70 transition-colors hover:border-primary hover:text-primary-text"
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
    class="group flex items-center gap-3 rounded-box border border-hairline bg-base-100 p-2"
  >
    <div
      v-if="prefs.showCover"
      class="relative flex shrink-0 items-center justify-center overflow-hidden rounded-field bg-base-content/5"
      :style="{ width: thumbSize, height: thumbSize }"
    >
      <img
        v-if="item.thumbnail"
        :src="item.thumbnail"
        alt=""
        class="h-full w-full object-cover"
        loading="lazy"
      />
      <FileIcon v-else :size="28" class="text-base-content/50" />
      <button
        type="button"
        data-testid="providers-play"
        class="absolute inset-0 flex items-center justify-center bg-scrim/25 text-scrim-contrast opacity-0 transition-opacity hover:bg-scrim/40 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
        :aria-label="t('providers.play')"
        :title="t('providers.play')"
        @click="emit('play', item)"
      >
        <Play :size="20" />
      </button>
    </div>
    <div class="min-w-0 flex-1">
      <p v-if="prefs.showTitle" class="truncate text-sm font-medium" :title="item.name">
        {{ item.name }}
      </p>
      <p v-if="prefs.showSize" class="text-xs text-base-content/50">
        {{ formatSize(item.size) || t('providers.file') }}
      </p>
    </div>
    <button
      v-if="!prefs.showCover"
      type="button"
      data-testid="providers-play"
      class="shrink-0 rounded-field border border-hairline p-1.5 text-base-content/70 transition-colors hover:border-primary hover:text-primary-text"
      :aria-label="t('providers.play')"
      :title="t('providers.play')"
      @click="emit('play', item)"
    >
      <Play :size="14" />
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
</template>
