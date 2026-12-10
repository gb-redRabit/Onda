<script setup lang="ts">
import { computed, ref } from 'vue';
import { Plus, ListMusic } from '@lucide/vue';
import { useLibraryStore } from '@renderer/stores/library';
import type { MediaFile } from '@renderer/types/media';

// Współdzielony trigger + popup "dodaj do playlisty" — był zduplikowany 1:1 w
// LibraryTrackRow, LibraryTrackCard i AlbumCard (plan 2.2).
const props = withDefaults(
  defineProps<{
    tracks: MediaFile[];
    /** `toggle` pokazuje ✓ i przełącza członkostwo; `add` po prostu dodaje każdy utwór. */
    mode?: 'toggle' | 'add';
    /** Gdy ustawione, popup oferuje utworzenie nowej playlisty o tej nazwie. */
    createPlaylistName?: string;
    iconSize?: number;
    buttonClass?: string;
  }>(),
  { mode: 'toggle', iconSize: 14, buttonClass: '' }
);

const library = useLibraryStore();
const btn = ref<HTMLElement | null>(null);
const open = ref(false);

const popupStyle = computed(() => {
  const el = btn.value;
  if (!el) return {};
  const r = el.getBoundingClientRect();
  const w = 192; // w-48 = 12rem = 192px
  const left = Math.min(r.right - w, window.innerWidth - w - 8);
  const top = r.bottom + 6;
  const maxTop = window.innerHeight - 200 - 8;
  return { left: Math.max(8, left) + 'px', top: Math.min(top, maxTop) + 'px' };
});

function isIn(playlistId: string): boolean {
  const p = library.playlists.find((pl) => pl.id === playlistId);
  if (!p || props.tracks.length === 0) return false;
  return props.tracks.every((tr) => p.tracks.some((t) => t.path === tr.path));
}

function onClickOutside(e: MouseEvent) {
  const target = e.target as HTMLElement;
  if (!btn.value?.contains(target) && !target.closest('.playlist-popup')) open.value = false;
}

function toggleMenu(e: MouseEvent) {
  e.stopPropagation();
  open.value = !open.value;
  if (open.value) document.addEventListener('click', onClickOutside, { once: true });
}

function pick(playlistId: string) {
  if (props.mode === 'add') {
    for (const tr of props.tracks) library.addToPlaylist(playlistId, tr);
  } else {
    const p = library.playlists.find((pl) => pl.id === playlistId);
    if (!p) return;
    for (const tr of props.tracks) {
      if (p.tracks.some((t) => t.path === tr.path)) {
        library.removeFromPlaylist(playlistId, tr.path);
      } else {
        library.addToPlaylist(playlistId, tr);
      }
    }
  }
  open.value = false;
}

function createFromTracks() {
  const name = props.createPlaylistName?.trim();
  if (!name || props.tracks.length === 0) return;
  library.createPlaylistFromTracks(name, props.tracks);
  open.value = false;
}
</script>

<template>
  <div ref="btn" class="relative">
    <button
      type="button"
      :class="buttonClass"
      :aria-label="$t('common.addToPlaylist')"
      :title="$t('common.addToPlaylist')"
      @click="toggleMenu"
    >
      <Plus :size="iconSize" />
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        class="playlist-popup fixed w-48 bg-base-100 border border-hairline rounded-box shadow-xl py-1 z-50"
        :style="popupStyle"
        @click.stop
      >
        <button
          v-if="createPlaylistName && tracks.length"
          type="button"
          data-testid="playlist-create"
          class="fx-noise w-full text-left px-3 py-1.5 text-xs fx-depth rounded-field hover:bg-base-content/10 transition-colors truncate flex items-center gap-2"
          @click="createFromTracks"
        >
          <Plus :size="12" class="shrink-0" />
          {{ $t('common.newPlaylistFromAlbum', { name: createPlaylistName }) }}
        </button>
        <div
          v-if="createPlaylistName && tracks.length && library.playlists.length"
          class="my-1 border-t border-hairline"
        />
        <button
          v-for="p in library.playlists"
          :key="p.id"
          type="button"
          class="fx-noise w-full text-left px-3 py-1.5 text-xs fx-depth rounded-field hover:bg-base-content/10 transition-colors truncate flex items-center gap-2"
          :class="{ 'text-primary-text': mode === 'toggle' && isIn(p.id) }"
          @click="pick(p.id)"
        >
          <ListMusic :size="12" class="shrink-0" />
          <template v-if="mode === 'toggle'">{{ isIn(p.id) ? '✓ ' : '+ ' }}</template>{{ p.name }}
        </button>
        <div
          v-if="library.playlists.length === 0 && !createPlaylistName"
          class="px-3 py-1.5 text-xs text-base-content/50 italic"
        >
          {{ $t('common.noPlaylists') }}
        </div>
      </div>
    </Teleport>
  </div>
</template>
