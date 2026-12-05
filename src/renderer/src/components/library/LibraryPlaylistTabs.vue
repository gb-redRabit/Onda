<script setup lang="ts">
import { nextTick } from 'vue';
import { X } from '@lucide/vue';

export interface PlaylistTabItem {
  id: string;
  name: string;
}

// Pasek otwartych playlist. Wzorzec WAI-ARIA tabs: aktywna karta ma
// `tabindex=0`, pozostałe -1, a strzałki/Home/End przenoszą wybór i focus.
const props = defineProps<{
  tabs: readonly PlaylistTabItem[];
  modelValue: string | null;
}>();

const emit = defineEmits<{
  'update:modelValue': [id: string];
  close: [id: string];
}>();

function onTabKeydown(event: KeyboardEvent, index: number): void {
  const count = props.tabs.length;
  if (count === 0) return;
  let next = index;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % count;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + count) % count;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = count - 1;
  else return;

  event.preventDefault();
  const target = props.tabs[next];
  if (!target) return;
  emit('update:modelValue', target.id);
  const row = (event.currentTarget as HTMLElement).closest('[role="tablist"]');
  void nextTick(() => row?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus());
}
</script>

<template>
  <div
    v-if="props.tabs.length > 0"
    class="flex gap-1 rounded-box border border-hairline/70 bg-base-200/75 p-1 overflow-x-auto overflow-y-hidden"
    data-testid="playlist-tabs"
    role="tablist"
    :aria-label="$t('library.playlists')"
  >
    <div
      v-for="(tabItem, i) in props.tabs"
      :key="tabItem.id"
      role="presentation"
      class="group flex items-center min-w-max rounded-field border transition-colors"
      :class="
        props.modelValue === tabItem.id
          ? 'bg-primary/18 border-primary/30 text-base-content shadow-xs'
          : 'border-transparent text-base-content/65 hover:bg-base-content/7 hover:text-base-content'
      "
    >
      <button
        :id="'playlist-tab-' + tabItem.id"
        type="button"
        role="tab"
        :data-testid="'playlist-tab-' + tabItem.id"
        :aria-selected="props.modelValue === tabItem.id"
        :tabindex="props.modelValue === tabItem.id ? 0 : -1"
        class="min-w-0 max-w-44 truncate px-2.5 py-1.5 text-xs font-medium"
        :title="tabItem.name"
        @click="emit('update:modelValue', tabItem.id)"
        @keydown="onTabKeydown($event, i)"
      >
        {{ tabItem.name }}
      </button>
      <button
        type="button"
        class="p-1 mr-1 rounded hover:bg-base-content/10"
        :data-testid="'playlist-tab-close-' + tabItem.id"
        :aria-label="$t('common.close') + ': ' + tabItem.name"
        @click.stop="emit('close', tabItem.id)"
      >
        <X :size="12" />
      </button>
    </div>
  </div>
</template>

<style scoped>
[role='tablist'] {
  scrollbar-width: none;
}
[role='tablist']::-webkit-scrollbar {
  display: none;
}
</style>
