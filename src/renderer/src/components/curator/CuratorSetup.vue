<script setup lang="ts">
import { computed } from 'vue';
import { AlertTriangle, FolderPlus, Image as ImageIcon, Music2, Play, Shuffle } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { useLibraryStore } from '@renderer/stores/library';
import { useCuratorStore } from '@renderer/stores/curator';
import CuratorFolderNode from './CuratorFolderNode.vue';

const { t } = useI18n();
const library = useLibraryStore();
const store = useCuratorStore();

const allSelected = computed(() => {
  const roots = [...library.folders, ...store.extraRoots];
  return roots.length > 0 && roots.every((folder) => store.selectedFolders.includes(folder));
});

const errorText = computed(() => {
  if (!store.error) return '';
  if (store.error === 'no-folders') return t('curator.noFolders');
  if (store.error === 'empty') return t('curator.empty');
  if (store.error === 'delete-failed') return t('curator.deleteFailed');
  return store.error;
});

function toggleAll(): void {
  if (allSelected.value) store.selectedFolders = [];
  else store.selectAllFolders();
}

async function onAddFolder(): Promise<void> {
  await store.addFolder();
}
</script>

<template>
  <div class="mx-auto w-full max-w-4xl space-y-6 p-6">
    <section>
      <h2 class="mb-3 text-sm font-semibold uppercase tracking-wider text-base-content/50">
        {{ t('curator.category') }}
      </h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          class="flex items-start gap-3 rounded-box border p-4 text-left transition-colors"
          :class="
            store.category === 'music'
              ? 'border-primary bg-primary/10'
              : 'border-hairline bg-base-100 hover:border-primary/40'
          "
          @click="store.category = 'music'"
        >
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-field bg-primary/15">
            <Music2 :size="20" class="text-primary-text" />
          </span>
          <span>
            <span class="block text-sm font-semibold">{{ t('curator.music') }}</span>
            <span class="mt-0.5 block text-xs text-base-content/55">
              {{ t('curator.musicDesc') }}
            </span>
          </span>
        </button>
        <button
          type="button"
          class="flex items-start gap-3 rounded-box border p-4 text-left transition-colors"
          :class="
            store.category === 'image'
              ? 'border-primary bg-primary/10'
              : 'border-hairline bg-base-100 hover:border-primary/40'
          "
          @click="store.category = 'image'"
        >
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-field bg-primary/15">
            <ImageIcon :size="20" class="text-primary-text" />
          </span>
          <span>
            <span class="block text-sm font-semibold">{{ t('curator.image') }}</span>
            <span class="mt-0.5 block text-xs text-base-content/55">
              {{ t('curator.imageDesc') }}
            </span>
          </span>
        </button>
      </div>
    </section>

    <section class="rounded-box border border-hairline bg-base-100 p-4">
      <h2 class="mb-3 text-sm font-semibold">{{ t('curator.options') }}</h2>
      <div class="space-y-2 text-sm">
        <label class="flex cursor-pointer items-center gap-2">
          <input v-model="store.shuffle" type="checkbox" class="accent-primary" />
          <Shuffle :size="14" class="text-base-content/50" />
          {{ t('curator.shuffle') }}
        </label>
        <label v-if="store.category === 'music'" class="flex cursor-pointer items-center gap-2">
          <input v-model="store.onlyMissingCover" type="checkbox" class="accent-primary" />
          {{ t('curator.onlyMissingCover') }}
        </label>
        <template v-if="store.category === 'image'">
          <label class="flex cursor-pointer items-center gap-2">
            <input v-model="store.onlyBlurred" type="checkbox" class="accent-primary" />
            {{ t('curator.onlyBlurred') }}
          </label>
          <label class="flex cursor-pointer items-center gap-2">
            <input v-model="store.onlyDuplicates" type="checkbox" class="accent-primary" />
            {{ t('curator.onlyDuplicates') }}
          </label>
        </template>
        <label class="flex cursor-pointer items-start gap-2">
          <input v-model="store.permanent" type="checkbox" class="mt-0.5 accent-error" />
          <span>
            <span class="flex items-center gap-1.5 font-medium text-error">
              <AlertTriangle :size="14" />
              {{ t('curator.permanent') }}
            </span>
            <span class="mt-0.5 block text-xs text-base-content/50">
              {{ t('curator.permanentWarning') }}
            </span>
          </span>
        </label>
      </div>
    </section>

    <section class="rounded-box border border-hairline bg-base-100 p-4">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 class="text-sm font-semibold">{{ t('curator.folders') }}</h2>
        <button
          type="button"
          class="rounded-field px-3 py-1.5 text-xs font-medium text-primary-text hover:bg-primary/10 transition-colors"
          @click="toggleAll"
        >
          {{ t('curator.wholeLibrary') }}
        </button>
      </div>

      <div
        v-if="library.folders.length === 0 && store.extraRoots.length === 0"
        class="text-xs text-base-content/50"
      >
        {{ t('curator.noFolders') }}
      </div>
      <div v-else class="space-y-3">
        <div v-if="library.folders.length">
          <div class="mb-1 px-1 text-2xs font-medium uppercase tracking-wider text-base-content/45">
            {{ t('curator.libraryRoots') }}
          </div>
          <ul class="space-y-0.5">
            <CuratorFolderNode
              v-for="folder in library.folders"
              :key="folder"
              :folder="folder"
              :depth="0"
            />
          </ul>
        </div>

        <div v-if="store.extraRoots.length">
          <div class="mb-1 px-1 text-2xs font-medium uppercase tracking-wider text-base-content/45">
            {{ t('curator.extraFolders') }}
          </div>
          <ul class="space-y-0.5">
            <CuratorFolderNode
              v-for="folder in store.extraRoots"
              :key="folder"
              :folder="folder"
              :depth="0"
              removable
            />
          </ul>
        </div>
      </div>

      <button
        type="button"
        class="mt-3 flex items-center gap-2 rounded-field border border-dashed border-hairline px-3 py-2 text-xs text-base-content/65 transition-colors hover:border-primary/40 hover:text-base-content"
        @click="onAddFolder"
      >
        <FolderPlus :size="14" />
        {{ t('curator.addFolder') }}
      </button>
    </section>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <p v-if="errorText" class="text-xs text-error">
        {{ errorText }}
      </p>
      <span v-else />
      <button
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content transition-colors hover:bg-primary/90"
        :disabled="store.selectedFolders.length === 0"
        @click="store.start()"
      >
        <Play :size="16" />
        {{ t('curator.start') }}
      </button>
    </div>
  </div>
</template>
