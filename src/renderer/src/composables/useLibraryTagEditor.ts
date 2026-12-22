import { ref } from 'vue';
import { logger } from '@shared/logger';
import { clonePlain } from '@renderer/utils/clone';
import type { useLibraryStore } from '@renderer/stores/library';
import type { usePlayerStore } from '@renderer/stores/player';
import type { MediaFile } from '@renderer/types/media';
import { notifyExplorerChanges } from '@renderer/utils/explorerSync';
import { extensionOf } from '@renderer/utils/explorerPath';

interface LibraryTagInput {
  title?: string;
  artist?: string;
  album?: string;
  year?: number;
  genre?: string;
  track?: { no: number };
  name?: string;
  path?: string;
}

interface LibraryMbApplyData {
  title?: string;
  artist?: string;
  album?: string;
  year?: number;
  genre?: string;
  track?: { no: number };
  coverData?: number[];
  coverMime?: string;
}

function persistScanned(upsert: MediaFile[], removePaths: string[] = []) {
  if (upsert.length === 0 && removePaths.length === 0) return;
  try {
    // Wysyłamy tylko zmienione wpisy — main scala je z biblioteką. Pełna lista
    // przy każdym tagu była kosztowna i pozwalała nadpisać całość nieświeżym stanem.
    const upsertFiles = upsert.map((track) => clonePlain(track));
    window.api
      ?.invoke('library:saveScanned', { upsertFiles, removePaths })
      .catch((err) => logger.error('Library', 'saveScanned', err));
  } catch (_e) {
    /* serializacja nie powiodła się po cichu */
  }
}

export function useLibraryTagEditor(
  library: ReturnType<typeof useLibraryStore>,
  player: ReturnType<typeof usePlayerStore>
) {
  const editingTrack = ref<MediaFile | null>(null);
  const showingMBLookup = ref(false);

  function onTagSaved(tags: LibraryTagInput) {
    if (!editingTrack.value) return;
    const oldPath = editingTrack.value.path;
    const updated = library.updateTrack(oldPath, (track) => {
      track.metadata = {
        ...(track.metadata || {}),
        title: tags.title,
        artist: tags.artist,
        album: tags.album,
        year: tags.year,
        genre: tags.genre,
        track: tags.track
      };
      if (tags.name) {
        track.name = tags.name + (track.name.match(/\.[^.]+$/)?.[0] || '');
      }
      if (tags.path) {
        track.path = tags.path;
        track.id = tags.path;
      }
    });
    if (tags.path) {
      player.invalidateCoverCache(oldPath);
    }
    persistScanned(updated ? [updated] : [], tags.path ? [oldPath] : []);
    if (updated && tags.path) {
      notifyExplorerChanges({
        removed: [oldPath],
        upserted: [
          {
            name: updated.name,
            path: updated.path,
            isDirectory: false,
            size: updated.size,
            modifiedAt: updated.mtime ?? 0,
            createdAt: updated.addedAt ?? 0,
            extension: extensionOf(updated.name),
            mimeType: updated.mimeType
          }
        ]
      });
    }
  }

  function onMBApply(data: LibraryMbApplyData) {
    if (!editingTrack.value) return;
    const targetPath = editingTrack.value.path;
    // updateTrack wyzwala reaktywne odświeżenie (triggerRef) potrzebne widokom pochodnym
    const updated = library.updateTrack(targetPath, (track) => {
      track.metadata = {
        ...(track.metadata || {}),
        title: data.title || track.metadata?.title,
        artist: data.artist || track.metadata?.artist,
        album: data.album || track.metadata?.album,
        year: data.year || track.metadata?.year,
        genre: data.genre || track.metadata?.genre,
        track: data.track || track.metadata?.track
      };
    });
    if (data.coverData) {
      try {
        // wyślij jako Uint8Array (wydajniejsze niż number[] dla structuredClone)
        const buf = new Uint8Array(data.coverData);
        window.api?.writeCover(targetPath, Array.from(buf));
      } catch (e) {
        logger.warn('Library', 'writeCover failed', e);
      }
      try {
        player.invalidateCoverCache(targetPath);
      } catch (e) {
        logger.warn('Library', 'invalidateCoverCache failed', e);
      }
    }
    // updateTrack już zrobił refreshDerived, ale dla pewności
    persistScanned(updated ? [updated] : []);
    showingMBLookup.value = false;
    editingTrack.value = null;
  }

  return { editingTrack, showingMBLookup, onTagSaved, onMBApply };
}
