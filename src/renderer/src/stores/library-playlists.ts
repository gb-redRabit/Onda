import { ref } from 'vue';
import type { MediaFile, Playlist } from '@renderer/types/media';
import { clonePlain } from '@renderer/utils/clone';

const SAVE_DEBOUNCE_MS = 500;

export function useLibraryPlaylists() {
  const playlists = ref<Playlist[]>([]);
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  // Zmienione i usunięte playlisty od ostatniego zapisu — przy zapisie
  // wysyłamy tylko je, zamiast klonować i przesyłać całą listę przez IPC.
  const dirtyIds = new Set<string>();
  const deletedIds = new Set<string>();

  function clearTimer(): void {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  async function flushPending(): Promise<void> {
    const dirty = [...dirtyIds];
    dirtyIds.clear();
    const deleted = [...deletedIds];
    deletedIds.clear();
    for (const id of deleted) {
      try {
        await window.api?.invoke('playlist:delete', id);
      } catch {
        // niekrytyczne
      }
    }
    for (const id of dirty) {
      const playlist = playlists.value.find((p) => p.id === id);
      if (!playlist) continue;
      try {
        await window.api?.invoke('playlist:saveOne', clonePlain(playlist));
      } catch {
        // niekrytyczne
      }
    }
  }

  async function savePlaylists() {
    clearTimer();
    dirtyIds.clear();
    deletedIds.clear();
    try {
      await window.api?.invoke('playlist:saveAll', clonePlain(playlists.value));
    } catch {
      // niekrytyczne
    }
  }

  // Szybkie mutacje (przeciąganie kolejności, edycje tagów) zwijają się w jeden zapis.
  function scheduleSave() {
    clearTimer();
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void flushPending();
    }, SAVE_DEBOUNCE_MS);
  }

  function markDirty(playlistId: string): void {
    deletedIds.delete(playlistId);
    dirtyIds.add(playlistId);
    scheduleSave();
  }

  function createPlaylist(name: string, description?: string): Playlist {
    const playlist: Playlist = {
      id: `playlist-${crypto.randomUUID()}`,
      name,
      description,
      tracks: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    playlists.value.push(playlist);
    markDirty(playlist.id);
    return playlist;
  }

  /** Tworzy playlistę od razu z całego albumu/zestawu utworów (bez duplikatów). */
  function createPlaylistFromTracks(name: string, tracks: readonly MediaFile[]): Playlist {
    const playlist = createPlaylist(name);
    const seen = new Set<string>();
    playlist.tracks = tracks.filter((track) => {
      if (!track.path || seen.has(track.path)) return false;
      seen.add(track.path);
      return true;
    });
    playlist.updatedAt = Date.now();
    scheduleSave();
    return playlist;
  }

  function addToPlaylist(playlistId: string, track: MediaFile) {
    const playlist = playlists.value.find((p) => p.id === playlistId);
    if (playlist) {
      if (!playlist.tracks.some((t) => t.path === track.path)) {
        playlist.tracks.push(track);
        playlist.updatedAt = Date.now();
        markDirty(playlistId);
      }
    }
  }

  function removeFromPlaylist(playlistId: string, trackPath: string) {
    const playlist = playlists.value.find((p) => p.id === playlistId);
    if (playlist) {
      playlist.tracks = playlist.tracks.filter((t) => t.path !== trackPath);
      playlist.updatedAt = Date.now();
      markDirty(playlistId);
    }
  }

  function reorderPlaylistTrack(playlistId: string, fromIdx: number, toIdx: number) {
    const playlist = playlists.value.find((p) => p.id === playlistId);
    if (!playlist) return;
    if (fromIdx < 0 || fromIdx >= playlist.tracks.length) return;
    if (toIdx < 0 || toIdx >= playlist.tracks.length) return;
    if (fromIdx === toIdx) return;
    const [track] = playlist.tracks.splice(fromIdx, 1);
    playlist.tracks.splice(toIdx, 0, track);
    playlist.updatedAt = Date.now();
    markDirty(playlistId);
  }

  function renamePlaylist(playlistId: string, name: string): void {
    const cleaned = name.trim();
    if (!cleaned) return;
    const playlist = playlists.value.find((p) => p.id === playlistId);
    if (playlist && playlist.name !== cleaned) {
      playlist.name = cleaned;
      playlist.updatedAt = Date.now();
      markDirty(playlistId);
    }
  }

  function deletePlaylist(playlistId: string) {
    const before = playlists.value.length;
    playlists.value = playlists.value.filter((p) => p.id !== playlistId);
    if (playlists.value.length === before) return;
    dirtyIds.delete(playlistId);
    deletedIds.add(playlistId);
    scheduleSave();
  }

  return {
    playlists,
    savePlaylists,
    createPlaylist,
    createPlaylistFromTracks,
    addToPlaylist,
    removeFromPlaylist,
    reorderPlaylistTrack,
    renamePlaylist,
    deletePlaylist
  };
}
