<script setup lang="ts">
import { computed } from 'vue';
import { Check, ChevronDown, ChevronRight, Folder, Loader2, Minus, X } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { useLibraryStore } from '@renderer/stores/library';
import { useCuratorStore } from '@renderer/stores/curator';
import { folderLabel, isStrictUnder, isUnder } from '@renderer/utils/curatorPaths';

const props = defineProps<{
  folder: string;
  depth: number;
  removable?: boolean;
}>();

const { t } = useI18n();
const library = useLibraryStore();
const store = useCuratorStore();

const label = computed(() => folderLabel(props.folder));
const children = computed(() => store.subfolders[props.folder] ?? []);
const expanded = computed(() => store.expandedFolders[props.folder] === true);
const loading = computed(() => store.loadingFolders[props.folder] === true);
const loaded = computed(() => store.subfolders[props.folder] !== undefined);
const selected = computed(() => store.selectedFolders.includes(props.folder));
const indeterminate = computed(
  () => !selected.value && store.selectedFolders.some((path) => isStrictUnder(path, props.folder))
);
const canExpand = computed(() => props.depth < 8 && (!loaded.value || children.value.length > 0));
const inLibrary = computed(() => library.folders.some((root) => isUnder(props.folder, root)));
const count = computed(() => {
  const source = store.category === 'music' ? library.audioTracks : library.imageTracks;
  return source.filter((file) => isUnder(file.path, props.folder)).length;
});

function onToggle(): void {
  store.toggleFolder(props.folder);
}
</script>

<template>
  <li>
    <div
      class="flex items-center gap-1 rounded-field px-1 py-1 text-xs transition-colors hover:bg-base-content/5"
      :style="{ paddingLeft: `${depth * 12 + 4}px` }"
    >
      <button
        v-if="canExpand"
        type="button"
        class="grid h-5 w-5 shrink-0 place-items-center rounded text-base-content/45 hover:bg-base-content/10 hover:text-base-content"
        :aria-label="expanded ? t('curator.collapseFolder') : t('curator.expandFolder')"
        :aria-expanded="expanded"
        @click="store.toggleExpand(folder)"
      >
        <Loader2 v-if="loading" :size="13" class="animate-spin" />
        <ChevronDown v-else-if="expanded" :size="13" />
        <ChevronRight v-else :size="13" />
      </button>
      <span v-else class="w-5 shrink-0" />

      <button
        type="button"
        role="checkbox"
        class="flex min-w-0 flex-1 items-center gap-2 rounded text-left"
        :aria-checked="selected ? true : indeterminate ? 'mixed' : false"
        @click="onToggle"
      >
        <span
          class="grid h-4 w-4 shrink-0 place-items-center rounded border"
          :class="
            selected
              ? 'border-primary bg-primary text-primary-content'
              : indeterminate
                ? 'border-primary/60 bg-primary/15 text-primary-text'
                : 'border-base-content/30'
          "
        >
          <Check v-if="selected" :size="11" />
          <Minus v-else-if="indeterminate" :size="11" />
        </span>
        <Folder :size="13" class="shrink-0 text-base-content/40" />
        <span class="min-w-0 flex-1 truncate" :title="folder">{{ label }}</span>
        <span v-if="inLibrary" class="shrink-0 text-2xs text-base-content/45">{{ count }}</span>
      </button>

      <button
        v-if="removable"
        type="button"
        class="shrink-0 rounded p-1 text-base-content/45 hover:bg-base-content/10 hover:text-base-content"
        :aria-label="t('curator.removeRoot')"
        @click="store.removeExtraRoot(folder)"
      >
        <X :size="13" />
      </button>
    </div>

    <ul v-if="expanded && children.length" class="space-y-0.5">
      <CuratorFolderNode
        v-for="child in children"
        :key="child"
        :folder="child"
        :depth="depth + 1"
      />
    </ul>
    <p
      v-else-if="expanded && loaded && !children.length"
      class="px-2 py-1 text-2xs text-base-content/40"
      :style="{ paddingLeft: `${(depth + 1) * 12 + 28}px` }"
    >
      {{ t('curator.noSubfolders') }}
    </p>
  </li>
</template>
