<script setup lang="ts">
import { ref, onMounted, onUnmounted, defineAsyncComponent } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLibraryStore } from '@renderer/stores/library';
import { getAllTracksIndexed } from '@renderer/utils/libraryIndex';
import { useSettingsStore } from '@renderer/stores/settings';
import { usePlayerStore } from '@renderer/stores/player';
import { useUIStore } from '@renderer/stores/ui';
import { useSmartPlaylists } from '@renderer/stores/smart-playlists';
import { getDroppedFilePaths } from '@renderer/utils/fileDrag';
import LibraryToolbar from '@renderer/components/library/LibraryToolbar.vue';
import LibraryFilterPanel from '@renderer/components/library/LibraryFilterPanel.vue';
import LibraryHeader from '@renderer/components/library/LibraryHeader.vue';
import LibraryTabBar from '@renderer/components/library/LibraryTabBar.vue';
import Loader from '@renderer/components/layout/Loader.vue';
import { audioEngine } from '@renderer/modules/audioEngine';
import { isCoreShell } from '@renderer/utils/runtimeMode';
import { useLibraryFilters } from '@renderer/composables/useLibraryFilters';
import { useLibraryTagEditor } from '@renderer/composables/useLibraryTagEditor';
import { useViewSearch } from '@renderer/composables/useViewSearch';
import { useLibraryViewState } from '@renderer/composables/useLibraryViewState';
import { readStringArray, writeJson } from '@renderer/utils/localStore';
import { clonePlain } from '@renderer/utils/clone';
import { shuffled } from '@renderer/utils/shuffle';

// Modale montowane tylko na żądanie — leniwie, żeby chunk Biblioteki pozostał lekki (3.5).
const TrackTagEditor = defineAsyncComponent(
  () => import('@renderer/components/library/TrackTagEditor.vue')
);
const MusicBrainzLookup = defineAsyncComponent(
  () => import('@renderer/components/library/MusicBrainzLookup.vue')
);
const LibraryTracksTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryTracksTab.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibraryVideoTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryVideoTab.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibraryImagesTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryImagesTab.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibraryFoldersTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryFoldersTab.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibraryArtistsTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryArtistsTab.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibraryAlbumsTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryAlbumsTab.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibraryPlaylistManager = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryPlaylistManager.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibraryOverviewTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibraryOverviewTab.vue'),
  loadingComponent: Loader,
  delay: 120
});
const LibrarySmartTab = defineAsyncComponent({
  loader: () => import('@renderer/components/library/LibrarySmartTab.vue'),
  loadingComponent: Loader,
  delay: 120
});

const { t } = useI18n();
const library = useLibraryStore();
const settings = useSettingsStore();
const player = usePlayerStore();
const ui = useUIStore();
const smartPlaylists = useSmartPlaylists();

const {
  query,
  debouncedQuery,
  filters,
  hasActiveFilters,
  clearFilters,
  filteredTracks,
  filteredAll,
  filteredVideo,
  filteredImages,
  filteredArtists,
  filteredAlbums
} = useLibraryFilters(library);
useViewSearch(query);
const { editingTrack, showingMBLookup, onTagSaved, onMBApply } = useLibraryTagEditor(
  library,
  player
);
const showFilters = ref(false);
const mbInitialQuery = ref('');
const mbBatchTracks = ref<typeof library.tracks | undefined>(undefined);
// 8.9 — odbierz query z menu kontekstowego (track → MusicBrainz)
function onMbEvent(e: Event) {
  const ce = e as CustomEvent<{
    query?: string;
    track?: (typeof library.tracks)[0];
    batchTracks?: typeof library.tracks;
  }>;
  mbInitialQuery.value = ce.detail?.query || '';
  mbBatchTracks.value = ce.detail?.batchTracks;
  if (ce.detail?.track) editingTrack.value = ce.detail.track;
  else if (ce.detail?.batchTracks?.[0]) editingTrack.value = ce.detail.batchTracks[0];
  showingMBLookup.value = true;
}
onMounted(() => {
  window.addEventListener('onda:openMusicbrainz', onMbEvent);
  void smartPlaylists.ensureLoaded();
});
onUnmounted(() => window.removeEventListener('onda:openMusicbrainz', onMbEvent));

// Upuszczenie plików na Bibliotekę dodaje je do biblioteki (a nie odtwarza).
// Globalny drop z `App.vue` widzi `defaultPrevented` i nie otwiera playera.
async function onLibraryDrop(e: DragEvent): Promise<void> {
  e.preventDefault();
  const paths = getDroppedFilePaths(e.dataTransfer);
  if (paths.length === 0) return;
  try {
    const res = await window.api?.invoke('library:addFiles', paths);
    if (!res) return;
    if (res.error) {
      ui.notify('error', t('library.dropError', { error: res.error }));
    } else if (res.added === 0) {
      ui.notify('info', t('library.dropNone'));
    } else {
      ui.notify('success', t('library.dropAdded', { added: res.added, skipped: res.skipped }));
    }
  } catch (err) {
    ui.notify('error', t('library.dropError', { error: String(err) }));
  }
}

const {
  tab,
  scrolled,
  onScrollCapture,
  viewMode,
  setViewMode,
  chip,
  sortKey,
  sortDir,
  tabs,
  chips,
  sortedFilteredTracks,
  handleOverviewShowAll
} = useLibraryViewState({ t, library, settings, player, smartPlaylists, filteredTracks });

function openImageViewer(index: number) {
  const files = clonePlain(
    filteredImages.value.map((tr) => ({
      name: tr.name,
      path: tr.path,
      isDirectory: false,
      size: tr.size,
      modifiedAt: tr.addedAt,
      createdAt: tr.addedAt,
      extension: tr.extension,
      mimeType: tr.mimeType
    }))
  );
  window.api?.invoke('imageViewer:open', files, index);
}

function playTracks(tracks: typeof library.tracks) {
  if (tracks.length === 0) return;
  if (!isCoreShell() && tracks[0].type === 'video') audioEngine.resume();
  player.clearQueue();
  if (tracks.length > 1) player.addToQueueMultiple(tracks.slice(1));
  player.setTrack(tracks[0]);
  player.play();
}

function playTrack(track: (typeof library.tracks)[0]) {
  playTracks([track]);
}

function playAllTracks() {
  playTracks(sortedFilteredTracks.value);
}
function shuffleAllTracks() {
  playTracks(shuffled(sortedFilteredTracks.value));
}

function playAllVideo() {
  playTracks(filteredVideo.value);
}

function playFolder(folderPath: string) {
  const folderTracks = getAllTracksIndexed(folderPath, library.tracks, library.folders).filter(
    (tr) => tr.type !== 'image'
  );
  playTracks(folderTracks);
}

function navigateToFolder(path: string) {
  tab.value = 'folders';
  query.value = path.split(/[\\/]/).pop() || '';
  const set = new Set<string>(readStringArray('onda.libraryExpanded'));
  set.add(path);
  // dodaj też przodków żeby drzewo było rozwinięte do pliku
  let cur = path;
  while (cur.includes('/') || cur.includes('\\')) {
    const idx = Math.max(cur.lastIndexOf('/'), cur.lastIndexOf('\\'));
    if (idx <= 0) break;
    cur = cur.slice(0, idx);
    set.add(cur);
  }
  writeJson('onda.libraryExpanded', [...set]);
}

function onTrackEdit(tr: (typeof library.tracks)[0]) {
  editingTrack.value = tr;
}
</script>

<template>
  <div
    data-testid="library-view"
    class="flex flex-col h-full"
    @dragover.prevent
    @drop.prevent="onLibraryDrop"
    @scroll.capture.passive="onScrollCapture"
  >
    <!-- Przyklejony szklany nagłówek — Minimal Spotify -->
    <div
      class="ui-page-header sticky top-0 z-10 bg-base-100/(--glass-alpha) backdrop-blur shrink-0 transition-[border-color,box-shadow]"
      :class="scrolled ? 'border-b border-transparent shadow-md' : 'border-b border-hairline/80'"
    >
      <div class="px-5 py-3">
        <!-- Tytuł chowa się przy przewijaniu; zakładki i pasek filtrów zostają. -->
        <div
          class="grid transition-[grid-template-rows] duration-200"
          :class="scrolled ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'"
        >
          <div class="min-h-0 overflow-hidden" :inert="scrolled">
            <LibraryHeader
              :total-count="library.totalCount"
              :is-scanning="library.isScanning"
              :show-shuffle="tab === 'tracks'"
              @shuffle="shuffleAllTracks"
              @rescan="library.scanFolders()"
            />
          </div>
        </div>

        <!-- Tab bar — jedna linia, reaguje na szerokość: flex-1 + napisy chowane -->
        <LibraryTabBar v-model="tab" :tabs="tabs" />

        <LibraryToolbar
          v-model:query="query"
          v-model:sort-key="sortKey"
          v-model:sort-dir="sortDir"
          v-model:chip="chip"
          :tab="tab"
          :chips="chips"
          :filters-active="hasActiveFilters || showFilters"
          @toggle-filters="showFilters = !showFilters"
          @open-musicbrainz="showingMBLookup = true"
        />
        <LibraryFilterPanel v-if="showFilters" v-model:filters="filters" @clear="clearFilters" />
      </div>
    </div>

    <!-- ZawartoĹ›Ä‡ -->
    <div v-if="library.isLoading && !library.isLoaded" class="flex-1 ui-page-content space-y-3">
      <div
        v-for="i in 6"
        :key="i"
        class="h-12 rounded-box bg-base-100 border border-hairline animate-pulse"
      ></div>
    </div>
    <div
      v-else
      :id="'library-panel-' + tab"
      class="flex-1 flex flex-col min-h-0"
      role="tabpanel"
      :aria-labelledby="'library-tab-' + tab"
    >
      <LibraryOverviewTab
        v-if="tab === 'overview'"
        :query="query"
        :filtered-all="filteredAll"
        @play="playTrack"
        @play-tracks="playTracks"
        @edit="onTrackEdit"
        @show-all="handleOverviewShowAll"
      />
      <LibraryTracksTab
        v-else-if="tab === 'tracks'"
        :tracks="sortedFilteredTracks"
        :view-mode="viewMode"
        :chip="chip"
        :query="debouncedQuery"
        @update:view-mode="setViewMode"
        @play="playTrack"
        @play-all="playAllTracks"
        @shuffle-all="shuffleAllTracks"
        @edit="onTrackEdit"
        @navigate-folder="navigateToFolder"
      />
      <LibraryVideoTab
        v-else-if="tab === 'video'"
        :tracks="filteredVideo"
        :view-mode="viewMode"
        @update:view-mode="setViewMode"
        @play="playTrack"
        @play-all="playAllVideo"
      />
      <LibraryImagesTab
        v-else-if="tab === 'images'"
        :images="filteredImages"
        @open="openImageViewer"
      />
      <LibraryFoldersTab
        v-else-if="tab === 'folders'"
        :query="query"
        @play-folder="playFolder"
        @edit="onTrackEdit"
      />
      <LibraryArtistsTab
        v-else-if="tab === 'artists'"
        :artists="filteredArtists"
        :view-mode="viewMode"
        @update:view-mode="setViewMode"
        @play-tracks="playTracks"
      />
      <LibraryAlbumsTab
        v-else-if="tab === 'albums'"
        :albums="filteredAlbums"
        :view-mode="viewMode"
        @update:view-mode="setViewMode"
        @play-tracks="playTracks"
      />
      <div v-else-if="tab === 'playlists'" class="h-full bg-base-100">
        <LibraryPlaylistManager />
      </div>
      <LibrarySmartTab v-else-if="tab === 'smart'" @edit="onTrackEdit" />
    </div>
  </div>
  <TrackTagEditor :track="editingTrack" @close="editingTrack = null" @saved="onTagSaved" />
  <MusicBrainzLookup
    v-if="showingMBLookup"
    :initial-query="mbInitialQuery"
    :track="editingTrack"
    :batch-tracks="mbBatchTracks"
    @close="
      showingMBLookup = false;
      mbBatchTracks = undefined;
    "
    @apply="onMBApply"
  />
</template>
