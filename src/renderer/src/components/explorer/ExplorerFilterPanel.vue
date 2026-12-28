<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { RotateCcw } from '@lucide/vue';
import type { ExplorerFilters } from '@renderer/utils/explorerFilters';

const { t } = useI18n();
const filters = defineModel<ExplorerFilters>('filters', { required: true });
const emit = defineEmits<{ clear: [] }>();
</script>

<template>
  <div
    data-testid="explorer-filter-panel"
    class="flex flex-wrap items-end gap-2 border-b border-hairline bg-base-100/80 px-3 py-2 text-xs"
  >
    <label class="flex flex-col gap-1">
      <span class="text-2xs text-base-content/55">{{ t('explorerFilters.extension') }}</span>
      <input
        v-model="filters.extension"
        data-testid="explorer-filter-extension"
        class="h-8 w-24 rounded-field border border-hairline bg-base-200/60 px-2"
        placeholder="mp3"
      />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-2xs text-base-content/55">{{ t('explorerFilters.minSizeMb') }}</span>
      <input
        v-model.number="filters.minSizeMb"
        data-testid="explorer-filter-size"
        type="number"
        min="0"
        class="h-8 w-24 rounded-field border border-hairline bg-base-200/60 px-2"
      />
    </label>
    <label class="flex h-8 items-center gap-1.5">
      <input v-model="filters.onlyFolders" type="checkbox" class="accent-primary" />
      {{ t('explorerFilters.onlyFolders') }}
    </label>
    <button
      type="button"
      data-testid="explorer-filter-clear"
      class="ml-auto flex h-8 items-center gap-1 rounded-field border border-hairline px-2.5 hover:bg-base-content/10"
      @click="emit('clear')"
    >
      <RotateCcw :size="12" />
      {{ t('explorerFilters.clear') }}
    </button>
  </div>
</template>
