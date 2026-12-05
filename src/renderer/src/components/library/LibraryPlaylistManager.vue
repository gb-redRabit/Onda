<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useVirtualList } from '@renderer/composables/useVirtualList';
import { useI18n } from 'vue-i18n';
import { useLibraryStore } from '@renderer/stores/library';
import { usePlayerStore } from '@renderer/stores/player';
import { useUIStore } from '@renderer/stores/ui';
import { useLibraryContextMenu } from '@renderer/composables/useLibraryContextMenu';
import { usePromptDialog } from '@renderer/composables/usePromptDialog';
import { Plus, Play, Trash2 } from '@lucide/vue';
import LibraryTrackRow from './LibraryTrackRow.vue';
import LibraryPlaylistTabs from './LibraryPlaylistTabs.vue';
import ExplorerPromptDialog from '../explorer/ExplorerPromptDialog.vue';
import { useCountLabel } from '@renderer/composables/useCountLabel';
import { readJson, writeJson } from '@renderer/utils/localStore';

const { t } = useI18n();
const { trackCount } = useCountLabel();

const library = useLibraryStore();
const player = usePlayerStore();
const ui = useUIStore();
const contextMenu = useLibraryContextMenu();
const prompt = usePromptDialog();

const TABS_KEY = 'onda.playlistTabs';
interface StoredPlaylistTabs {
  ids?: unknown;
  active?: unknown;
}

const storedTabs = readJson<StoredPlaylistTabs>(TABS_KEY) ?? {};
const openTabs = ref<string[]>(
  Array.isArray(storedTabs.ids)
    ? [...new Set(storedTabs.ids.filter((id): id is string => typeof id === 'string'))]
    : []
);
const selectedPlaylistId = ref<string | null>(
  typeof storedTabs.active === 'string' ? storedTabs.active : null
);
const newName = ref('');
const dragOverPlaylistId = ref<string | null>(null);
const dragOverTrackIdx = ref<number | null>(null);

const playlistsById = computed(() => new Map(library.playlists.map((p) => [p.id, p])));
const openTabItems = computed(() =>
  openTabs.value.flatMap((id) => {
    const playlist = playlistsById.value.get(id);
    return playlist ? [{ id, name: playlist.name }] : [];
  })
);
const selectedPlaylist = computed(() =>
  library.playlists.find((p) => p.id === selectedPlaylistId.value)
);

// Usunięcie playlisty (np. z paska bocznego) nie może zostawić martwego id —
// inaczej wirtualizator i akcje wołają `selectedPlaylist.tracks` na `undefined`.
// Jednocześnie zamykamy jej kartę i wybieramy sąsiednią.
watch(
  () => library.playlists.map((p) => p.id).join('\u0000'),
  () => {
    const valid = new Set(library.playlists.map((p) => p.id));
    const kept = openTabs.value.filter((id) => valid.has(id));
    if (kept.length !== openTabs.value.length) openTabs.value = kept;
    if (selectedPlaylistId.value && !valid.has(selectedPlaylistId.value)) {
      selectedPlaylistId.value = kept[kept.length - 1] ?? null;
    } else if (!selectedPlaylistId.value && kept.length > 0) {
      selectedPlaylistId.value = kept[0]!;
    }
  },
  { immediate: true }
);

// Otwarte karty przeżywają przeładowanie widoku; martwe id odsiewa watcher wyżej.
watch([openTabs, selectedPlaylistId], () => {
  writeJson(TABS_KEY, { ids: openTabs.value, active: selectedPlaylistId.value });
});

interface PlaylistDragPayload {
  paths?: string[];
  playlistId?: string;
  dragIndex?: number;
}

function parseDragPayload(raw: string): PlaylistDragPayload | null {
  try {
    const p = JSON.parse(raw) as PlaylistDragPayload;
    if (!Array.isArray(p.paths)) return null;
    return p;
  } catch {
    return null;
  }
}

function selectPlaylist(id: string) {
  if (!library.playlists.some((p) => p.id === id)) return;
  if (!openTabs.value.includes(id)) openTabs.value = [...openTabs.value, id];
  selectedPlaylistId.value = id;
}

function closeTab(id: string) {
  const index = openTabs.value.indexOf(id);
  if (index === -1) return;
  const next = openTabs.value.filter((tabId) => tabId !== id);
  openTabs.value = next;
  if (selectedPlaylistId.value === id) {
    selectedPlaylistId.value = next[index] ?? next[index - 1] ?? null;
  }
}

function createPlaylist() {
  const name = newName.value.trim();
  if (!name) return;
  const p = library.createPlaylist(name);
  selectPlaylist(p.id);
  newName.value = '';
}

async function deleteSelected() {
  const pl = selectedPlaylist.value;
  if (!pl) return;
  const ok = await prompt.showConfirm(t('library.playlistDeleteConfirm', { name: pl.name }));
  if (!ok) return;
  library.deletePlaylist(pl.id);
  closeTab(pl.id);
}

function onPlaylistDrop(e: DragEvent, playlistId: string) {
  const raw = e.dataTransfer?.getData('text/plain');
  if (!raw) return;
  const payload = parseDragPayload(raw);
  if (!payload) return;
  const playlist = library.playlists.find((p) => p.id === playlistId);
  if (!playlist) return;
  payload.paths!.forEach((path: string) => {
    const track = library.tracks.find((t) => t.path === path);
    if (track) library.addToPlaylist(playlistId, track);
  });
  dragOverPlaylistId.value = null;
  ui.notify(
    'success',
    `Dodano ${payload.paths!.length} ${t('common.tracks')} do playlisty "${playlist.name}"`
  );
}

function onTrackDrop(e: DragEvent, toIdx: number) {
  const raw = e.dataTransfer?.getData('text/plain');
  if (!raw) return;
  const payload = parseDragPayload(raw);
  if (!payload) return;
  dragOverTrackIdx.value = null;
  if (payload.playlistId === selectedPlaylistId.value && typeof payload.dragIndex === 'number') {
    // zmiana kolejności w tej samej playliście
    const from = payload.dragIndex;
    const to = from < toIdx ? toIdx - 1 : toIdx;
    library.reorderPlaylistTrack(selectedPlaylistId.value!, from, to);
    return;
  }
  // upuszczenie z biblioteki → dodaj do playlisty
  const playlist = selectedPlaylist.value;
  if (!playlist) return;
  payload.paths!.forEach((path: string) => {
    const track = library.tracks.find((t) => t.path === path);
    if (track) library.addToPlaylist(playlist.id, track);
  });
  ui.notify(
    'success',
    `Dodano ${payload.paths!.length} ${t('common.tracks')} do playlisty "${playlist.name}"`
  );
}

function playFromPlaylist(index: number) {
  const playlist = selectedPlaylist.value;
  if (!playlist) return;
  const tracks = playlist.tracks;
  const track = tracks[index];
  if (!track) return;
  player.clearQueue();
  if (index + 1 < tracks.length) {
    player.addToQueueMultiple(tracks.slice(index + 1));
  }
  player.setTrack(track);
  player.play();
}

function playAll() {
  playFromPlaylist(0);
}

function renameSelected() {
  const pl = selectedPlaylist.value;
  if (!pl) return;
  void prompt.showPrompt(t('ctx.playlistRename'), pl.name).then((name) => {
    if (name) {
      library.renamePlaylist(pl.id, name);
    }
  });
}

function onPlaylistContextMenu(e: MouseEvent, playlistId: string) {
  const pl = library.playlists.find((p) => p.id === playlistId);
  if (!pl) return;
  contextMenu.showPlaylistMenu(e, pl, () => {
    selectPlaylist(pl.id);
    renameSelected();
  });
}

// Wirtualizuj listę utworów playlisty — playlisty mogą trzymać tysiące utworów
// (plan 1.6).
const playlistListRef = ref<HTMLElement | null>(null);
const playlistTracks = computed(() => selectedPlaylist.value?.tracks ?? []);
const playlistVirtualizer = useVirtualList({
  count: () => playlistTracks.value.length,
  scrollEl: () => playlistListRef.value,
  estimateSize: () => 56,
  overscan: 8
});

// Każda karta pamięta własne przewinięcie — przełączanie playlist nie skacze
// do pozycji poprzedniej listy.
const tabScroll = new Map<string, number>();
watch(selectedPlaylistId, (next, prev) => {
  if (prev && playlistListRef.value) tabScroll.set(prev, playlistListRef.value.scrollTop);
  void nextTick(() => {
    if (next && playlistListRef.value) {
      playlistListRef.value.scrollTop = tabScroll.get(next) ?? 0;
    }
  });
});
</script>

<template>
  <div class="flex h-full" data-testid="playlist-manager">
    <div class="w-56 border-r border-hairline p-3 shrink-0 flex flex-col">
      <h2 class="text-sm font-bold mb-3">{{ $t('library.playlists') }}</h2>

      <div class="flex gap-2 mb-3">
        <input
          v-model="newName"
          class="flex-1 px-2 py-1 text-xs fx-depth rounded-field bg-base-100 border border-hairline outline-hidden focus:border-primary"
          :placeholder="$t('library.playlistName')"
          :aria-label="$t('library.playlistName')"
          @keyup.enter="createPlaylist"
        />
        <button
          type="button"
          class="fx-noise p-1.5 fx-depth rounded-field bg-primary text-primary-content hover:bg-primary/90 transition-colors"
          :disabled="!newName.trim()"
          :aria-label="$t('library.playlistCreate')"
          :title="$t('library.playlistCreate')"
          @click="createPlaylist"
        >
          <Plus :size="14" />
        </button>
      </div>

      <div class="flex-1 overflow-auto space-y-0.5">
        <button
          v-for="p in library.playlists"
          :key="p.id"
          type="button"
          :data-testid="'playlist-item-' + p.id"
          class="fx-noise w-full flex items-center gap-2 px-2 py-1.5 text-xs fx-depth rounded-field transition-colors text-left"
          :class="
            selectedPlaylistId === p.id
              ? 'bg-primary/10 text-primary-text'
              : dragOverPlaylistId === p.id
                ? 'ring-1 ring-primary/50 bg-primary/10'
                : 'hover:bg-base-content/10 text-base-content/70'
          "
          @click="selectPlaylist(p.id)"
          @contextmenu.prevent="onPlaylistContextMenu($event, p.id)"
          @dragover.prevent="dragOverPlaylistId = p.id"
          @dragleave="dragOverPlaylistId = null"
          @drop.prevent="onPlaylistDrop($event, p.id)"
        >
          <span class="truncate flex-1">{{ p.name }}</span>
          <span class="text-base-content/50">{{ p.tracks.length }}</span>
        </button>
        <div v-if="library.playlists.length === 0" class="text-xs text-base-content/50 italic px-2">
          {{ $t('common.noPlaylists') }}
        </div>
      </div>
    </div>

    <div class="flex-1 flex flex-col min-w-0">
      <div v-if="openTabItems.length > 0" class="shrink-0 px-3 pt-3">
        <LibraryPlaylistTabs
          :tabs="openTabItems"
          :model-value="selectedPlaylistId"
          @update:model-value="selectPlaylist"
          @close="closeTab"
        />
      </div>

      <div
        v-if="selectedPlaylist"
        class="flex-1 flex flex-col min-h-0"
        data-testid="playlist-panel"
        role="tabpanel"
        :aria-labelledby="'playlist-tab-' + selectedPlaylist.id"
      >
        <div class="flex items-center justify-between p-3 border-b border-hairline">
          <div>
            <h2 class="text-sm font-bold">{{ selectedPlaylist.name }}</h2>
            <p class="text-xs text-base-content/50">
              {{ trackCount(selectedPlaylist.tracks.length) }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="fx-noise flex items-center gap-1.5 px-3 py-1.5 fx-depth rounded-field bg-primary text-primary-content text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              :disabled="playlistTracks.length === 0"
              @click="playAll"
            >
              <Play :size="12" /> {{ $t('library.playAll') }}
            </button>
            <button
              type="button"
              class="fx-noise p-1.5 fx-depth rounded-field text-error hover:text-error/80 hover:bg-base-100 transition-colors"
              :aria-label="$t('library.deletePlaylist')"
              @click="deleteSelected"
            >
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
        <div
          ref="playlistListRef"
          class="flex-1 overflow-auto p-2"
          @dragover.prevent
          @drop.prevent="selectedPlaylistId && onPlaylistDrop($event, selectedPlaylistId)"
        >
          <div :style="{ height: playlistVirtualizer.getTotalSize() + 'px', position: 'relative' }">
            <div
              v-for="v in playlistVirtualizer.getVirtualItems()"
              :key="'pl-' + v.key"
              class="rounded-field"
              :class="dragOverTrackIdx === v.index ? 'ring-1 ring-primary bg-primary/10' : ''"
              :style="{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: v.size + 'px',
                transform: 'translateY(' + v.start + 'px)'
              }"
              @dragover.prevent.stop="dragOverTrackIdx = v.index"
              @dragleave.stop="dragOverTrackIdx = null"
              @drop.prevent.stop="onTrackDrop($event, v.index)"
            >
              <LibraryTrackRow
                v-if="playlistTracks[v.index]"
                :track="playlistTracks[v.index]"
                :playlist-id="selectedPlaylist.id"
                :drag-index="v.index"
                @play="playFromPlaylist(v.index)"
              />
            </div>
          </div>
          <div
            v-if="playlistTracks.length === 0"
            class="text-xs text-base-content/50 italic p-4 text-center"
          >
            {{ $t('library.playlistEmptyHint') }}
          </div>
        </div>
      </div>

      <div
        v-else
        class="flex-1 flex items-center justify-center text-sm text-base-content/50 italic"
      >
        {{ $t('library.selectPlaylistHint') }}
      </div>
    </div>

    <ExplorerPromptDialog
      :visible="prompt.promptVisible.value"
      :is-confirm="prompt.promptIsConfirm.value"
      :message="prompt.promptMessage.value"
      :value="prompt.promptValue.value"
      @update:value="prompt.promptValue.value = $event"
      @confirm="prompt.promptConfirm()"
      @cancel="prompt.promptCancel()"
    />
  </div>
</template>
