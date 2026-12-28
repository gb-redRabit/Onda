<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { RotateCcw } from '@lucide/vue';
import type { LibraryTrackFilters } from '@renderer/utils/libraryFilters';

const { t } = useI18n();
const filters = defineModel<LibraryTrackFilters>('filters', { required: true });
const emit = defineEmits<{ clear: [] }>();
</script>

<template>
  <div
    data-testid="library-filter-panel"
    class="mt-2 flex flex-wrap items-end gap-2 rounded-box border border-hairline bg-base-100/80 p-2.5 text-xs"
  >
    <label class="flex flex-col gap-1">
      <span class="text-2xs text-base-content/55">{{ t('libraryFilters.extension') }}</span>
      <input
        v-model="filters.extension"
        data-testid="library-filter-extension"
        class="h-8 w-24 rounded-field border border-hairline bg-base-200/60 px-2"
        placeholder="mp3"
      />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-2xs text-base-content/55">{{ t('libraryFilters.genre') }}</span>
      <input
        v-model="filters.genre"
        data-testid="library-filter-genre"
        class="h-8 w-32 rounded-field border border-hairline bg-base-200/60 px-2"
      />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-2xs text-base-content/55">{{ t('libraryFilters.minDuration') }}</span>
      <input
        v-model.number="filters.minDuration"
        data-testid="library-filter-duration"
        type="number"
        min="0"
        class="h-8 w-24 rounded-field border border-hairline bg-base-200/60 px-2"
      />
    </label>
    <label class="flex h-8 items-center gap-1.5">
      <input v-model="filters.onlyMissingCover" type="checkbox" class="accent-primary" />
      {{ t('libraryFilters.onlyMissingCover') }}
    </label>
    <label class="flex h-8 items-center gap-1.5">
      <input v-model="filters.onlyMissingTags" type="checkbox" class="accent-primary" />
      {{ t('libraryFilters.onlyMissingTags') }}
    </label>
    <button
      type="button"
      data-testid="library-filter-clear"
      class="ml-auto flex h-8 items-center gap-1 rounded-field border border-hairline px-2.5 hover:bg-base-content/10"
      @click="emit('clear')"
    >
      <RotateCcw :size="12" />
      {{ t('libraryFilters.clear') }}
    </button>
  </div>
</template>
