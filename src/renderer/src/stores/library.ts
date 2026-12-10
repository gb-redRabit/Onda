import { defineStore } from 'pinia';
import { ref, shallowRef, computed, triggerRef } from 'vue';
import type { MediaFile } from '@renderer/types/media';
import { isUnderPath } from '@renderer/utils/path';
import { trackMatchesQuery } from '@renderer/utils/librarySearch';
import { useLibraryDerivations } from './library-derivations';
import { useLibraryPlaylists } from './library-playlists';
import { useLibraryLoad } from './library-load';
import { createLibraryWatch } from './library-watch';

export const useLibraryStore = defineStore('library', () => {
  const tracks = shallowRef<MediaFile[]>([]);
  const folders = ref<string[]>([]);
  const folderTypes = ref<Record<string, 'audio' | 'video' | 'image' | 'mixed'>>({});
  const isScanning = ref(false);
  const scanProgress = ref({ current: 0, total: 0 });
  const isLoaded = ref(false);
  const isLoading = ref(false);
  const loadError = ref<string | null>(null);
  // Zwiększane przez `updateTrackStats`, więc widoki statystyk odtwarzania przeliczają się bez
  // unieważniania kosztownych derywacji artystów/albumów/trackStats.
  const statsRevision = ref(0);

  // Indeks ścieżka→pozycja, przebudowywany leniwie, gdy zmieni się tożsamość tablicy
  // (load/filtr tworzą nową tablicę). Bez tego każde odtworzenie skanowało O(n) do 50k.
  let pathIndexArray: MediaFile[] | null = null;
  const pathIndex = new Map<string, number>();
  function indexOfTrack(path: string): number {
    if (pathIndexArray !== tracks.value) {
      pathIndexArray = tracks.value;
      pathIndex.clear();
      for (let i = 0; i < tracks.value.length; i++) pathIndex.set(tracks.value[i].path, i);
    }
    return pathIndex.get(path) ?? -1;
  }

  const {
    playlists,
    savePlaylists,
    createPlaylist,
    createPlaylistFromTracks,
    addToPlaylist,
    removeFromPlaylist,
    reorderPlaylistTrack,
    renamePlaylist,
    deletePlaylist
  } = useLibraryPlaylists();
  const {
    audioCount,
    videoCount,
    imageCount,
    audioTracks,
    videoTracks,
    imageTracks,
    recentTracks,
    mostPlayed,
    artists,
    albums
  } = useLibraryDerivations(tracks, statsRevision);
  const { loadFromDisk, scheduleLoadTracksAsync, scanFolders, cancelScan } = useLibraryLoad({
    tracks,
    folders,
    folderTypes,
    playlists,
    isLoaded,
    isLoading,
    isScanning,
    scanProgress,
    loadError
  });

  const totalCount = computed(() => tracks.value.length);
  // Test przynależności O(1) dla isLibraryFolder (było folders.some() + zamiana
  // regex przy każdym wywołaniu w każdym wierszu eksploratora — plan 1.10).
  const normalizedFolders = computed(
    () => new Set(folders.value.map((f) => f.replace(/[\\/]$/, '')))
  );

  const { subscribeLibraryUpdates } = createLibraryWatch({
    isLoaded,
    tracks,
    folderTypes,
    playlists,
    scheduleLoadTracksAsync
  });

  async function addFolder(folderPath: string) {
    if (folders.value.includes(folderPath)) return;
    folders.value.push(folderPath);
    try {
      await window.api?.invoke('library:saveFolders', [...folders.value]);
    } catch {
      // Przywróć lokalny stan, jeśli zapis się nie powiódł
      folders.value = folders.value.filter((f) => f !== folderPath);
    }
  }

  async function removeFolder(folderPath: string) {
    const prevFolders = [...folders.value];
    folders.value = folders.value.filter((f) => f !== folderPath);
    try {
      await window.api?.invoke('library:saveFolders', [...folders.value]);
    } catch {
      // Przywróć lokalny stan, jeśli zapis się nie powiódł
      folders.value = prevFolders;
      return;
    }
    const newTypes = { ...folderTypes.value };
    delete newTypes[folderPath];
    folderTypes.value = newTypes;
    tracks.value = tracks.value.filter((t) => !isUnderPath(t.path, folderPath));
  }

  function getFolderType(folderPath: string): 'audio' | 'video' | 'image' | 'mixed' | 'unknown' {
    return folderTypes.value[folderPath] || 'unknown';
  }

  function addTrack(track: MediaFile) {
    const existing = indexOfTrack(track.path);
    if (existing >= 0) {
      tracks.value[existing] = track;
    } else {
      tracks.value.push(track);
      pathIndex.set(track.path, tracks.value.length - 1);
    }
    triggerRef(tracks);
  }

  function removeTrack(path: string) {
    tracks.value = tracks.value.filter((t) => t.path !== path);
  }

  function search(query: string): MediaFile[] {
    return tracks.value.filter((t) => trackMatchesQuery(t, query));
  }

  // Edycja metadanych / strukturalna: unieważnia każdy widok pochodny. Zwraca
  // zaktualizowany utwór, więc wywołujący nie potrzebują drugiego `find`.
  function updateTrack(path: string, updater: (track: MediaFile) => void): MediaFile | undefined {
    const idx = indexOfTrack(path);
    if (idx < 0) return undefined;
    const track = tracks.value[idx];
    updater(track);
    triggerRef(tracks);
    return track;
  }

  /**
   * Zmiany wielu utworów w jednej transakcji: jedno `triggerRef` zamiast N
   * przeliczeń artystów/albumów (np. po zbiorczym odczycie duration).
   */
  function updateTracksBatch(
    updates: ReadonlyArray<{ path: string; updater: (track: MediaFile) => void }>
  ): void {
    let changed = false;
    for (const { path, updater } of updates) {
      const idx = indexOfTrack(path);
      if (idx < 0) continue;
      updater(tracks.value[idx]);
      changed = true;
    }
    if (changed) triggerRef(tracks);
  }

  // Zmiana statystyk odtwarzania: tylko widoki statystyk od tego zależą, więc nie może
  // `triggerRef(tracks)` — to pogrupowałoby na nowo artystów/albumy przy każdym odtworzeniu.
  function updateTrackStats(
    path: string,
    updater: (track: MediaFile) => void
  ): MediaFile | undefined {
    const idx = indexOfTrack(path);
    if (idx < 0) return undefined;
    const track = tracks.value[idx];
    updater(track);
    statsRevision.value++;
    return track;
  }

  function refreshDerived() {
    triggerRef(tracks);
  }

  function clearRecent(path: string): void {
    const t = updateTrackStats(path, (track) => {
      track.lastPlayed = undefined;
    });
    if (t) {
      window.api?.invoke('library:updateStats', [{ path, playCount: t.playCount, lastPlayed: 0 }]);
    }
  }

  subscribeLibraryUpdates();

  return {
    tracks,
    playlists,
    folders,
    folderTypes,
    isScanning,
    scanProgress,
    isLoaded,
    isLoading,
    loadError,
    totalCount,
    normalizedFolders,
    audioCount,
    videoCount,
    imageCount,
    audioTracks,
    videoTracks,
    imageTracks,
    recentTracks,
    mostPlayed,
    artists,
    albums,
    loadFromDisk,
    scheduleLoadTracksAsync,
    scanFolders,
    cancelScan,
    savePlaylists,
    addFolder,
    removeFolder,
    getFolderType,
    addTrack,
    removeTrack,
    updateTrack,
    updateTracksBatch,
    updateTrackStats,
    createPlaylist,
    createPlaylistFromTracks,
    addToPlaylist,
    removeFromPlaylist,
    reorderPlaylistTrack,
    renamePlaylist,
    deletePlaylist,
    search,
    refreshDerived,
    clearRecent
  };
});
