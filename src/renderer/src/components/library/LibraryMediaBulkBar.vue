<script setup lang="ts">
import { ListMusic, Play, X } from '@lucide/vue';

withDefaults(defineProps<{ count: number; canPlay?: boolean }>(), { canPlay: false });
const emit = defineEmits<{
  play: [];
  queue: [];
  clear: [];
}>();
</script>

<template>
  <div
    data-testid="library-media-selection-bar"
    class="flex items-center gap-2 border-b border-primary/20 bg-primary/10 px-4 py-2 text-xs shrink-0"
  >
    <span class="font-medium text-primary-text">{{ count }} {{ $t('common.selected') }}</span>
    <div class="ml-auto flex items-center gap-1">
      <button
        v-if="canPlay"
        type="button"
        data-testid="library-media-play"
        class="flex items-center gap-1 rounded-field bg-primary px-2.5 py-1 text-primary-content hover:bg-primary/90"
        @click="emit('play')"
      >
        <Play :size="12" /> {{ $t('common.play') }}
      </button>
      <button
        v-if="canPlay"
        type="button"
        data-testid="library-media-queue"
        class="flex items-center gap-1 rounded-field border border-hairline bg-base-100 px-2.5 py-1 hover:bg-base-200"
        @click="emit('queue')"
      >
        <ListMusic :size="12" /> {{ $t('common.addToQueue') }}
      </button>
      <button
        type="button"
        data-testid="library-media-clear"
        class="rounded-field p-1 text-base-content/60 hover:bg-base-300"
        :aria-label="$t('common.clear')"
        @click="emit('clear')"
      >
        <X :size="12" />
      </button>
    </div>
  </div>
</template>
