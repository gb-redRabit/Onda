import type { useI18n } from 'vue-i18n';
import type { MediaFile, Playlist } from '@renderer/types/media';
import type { usePlayerStore } from '@renderer/stores/player';
import type { useLibraryStore } from '@renderer/stores/library';
import type { useLibrarySelectionStore } from '@renderer/stores/library-selection';
import type { usePluginsStore } from '@renderer/stores/plugins';
import { snapshotTrack } from '@renderer/stores/plugins';
import type { PluginHookPayload } from '@renderer/modules/plugins/pluginShim';
import type { ContextMenuAction } from '@renderer/composables/useContextMenu';
import { revealInFolder, copyPathToClipboard } from '@renderer/utils/menuActions';

export interface TrackCtx {
  track: MediaFile;
  onEdit?: () => void;
  /** Zaznacza/odznacza utwór w zakładce Utwory. `null` poza zakładką Utwory. */
  onToggleSelected?: (path: string) => void;
}
export interface AlbumCtx {
  name: string;
  tracks: MediaFile[];
}
export interface FolderCtx {
  folderPath: string;
  tracks: MediaFile[];
}
export interface ImageCtx {
  file: MediaFile;
  onOpen?: () => void;
}
export interface PlaylistCtx {
  playlist: Playlist;
  onRename: (playlist: Playlist) => void;
}

export interface LibraryMenuDeps {
  t: ReturnType<typeof useI18n>['t'];
  player: ReturnType<typeof usePlayerStore>;
  library: ReturnType<typeof useLibraryStore>;
  plugins: ReturnType<typeof usePluginsStore>;
  revealInExplorer: (path: string) => void;
  /** Store zaznaczenia biblioteki (zakładka Utwory). */
  selection?: ReturnType<typeof useLibrarySelectionStore>;
}

// Buildery definicji menu wydzielone z `composables/useLibraryContextMenu.ts`
// (plan 2.8). Każdy zwraca defs oraz obiekt kontekstu, z którym wywołujący
// otwiera; composable pozostaje odpowiedzialny za `useContextMenu().open`.
export function createLibraryMenuDefs(deps: LibraryMenuDeps) {
  const { t, player, library, plugins, revealInExplorer, selection } = deps;

  function buildMbQuery(track: MediaFile): string {
    const a = track.metadata?.artist || '';
    const b = track.metadata?.album || '';
    const c = track.metadata?.title || track.name.replace(/\.[^.]+$/, '');
    return [a, b, c].filter(Boolean).join(' ').trim() || c;
  }

  function playFirst(list: MediaFile[]) {
    if (!list.length) return;
    player.clearQueue();
    if (list.length > 1) player.addToQueueMultiple(list.slice(1));
    player.setTrack(list[0]);
    player.play();
  }

  function playlistDefs(track: MediaFile): ContextMenuAction<TrackCtx>[] {
    if (!library.playlists.length) return [{ separator: true, label: '' }];
    return [
      { separator: true, label: '' },
      ...library.playlists.map((p) => {
        const inPl = p.tracks.some((x) => x.path === track.path);
        return {
          label: `${inPl ? '−' : '+'} ${p.name}`,
          action: () => {
            if (inPl) library.removeFromPlaylist(p.id, track.path);
            else library.addToPlaylist(p.id, track);
          }
        };
      })
    ];
  }

  function pluginTrackMenu(track: MediaFile): ContextMenuAction<TrackCtx>[] {
    const cmds = plugins.commandsIn('track-menu');
    if (!cmds.length) return [];
    const snap = snapshotTrack(track) as unknown as PluginHookPayload;
    return [
      { separator: true, label: '' },
      ...cmds.map((cmd) => ({
        label: cmd.label,
        action: () => {
          plugins.invokeCommandWithContext(cmd.id, snap);
        }
      }))
    ];
  }

  function trackMenu(track: MediaFile, opts?: { onEdit?: () => void }) {
    const isFav = player.isFavorite(track.path);
    const isSelected = selection?.has(track.path) ?? false;
    const defs: ContextMenuAction<TrackCtx>[] = [
      {
        label: t('common.play'),
        action: (c) => {
          player.setTrack(c.track);
          player.play();
        }
      },
      {
        label: isFav ? t('common.removeFav') : t('common.addFav'),
        action: () => player.toggleFavorite(track.path)
      },
      // Zaznaczanie/odznaczanie utworu — widoczne tylko tam, gdzie zaznaczenie
      // ma konsumenta (zakładka Utwory udostępnia store zaznaczenia).
      {
        label: isSelected ? t('ctx.deselectTrack') : t('ctx.selectTrack'),
        when: () => !!selection,
        action: (c) => selection?.toggle(c.track.path)
      },
      { label: t('common.addToQueue'), action: (c) => player.addToQueue(c.track) },
      {
        label: t('ctx.playNext'),
        action: (c) => {
          const idx = player.queue.findIndex((q) => q.path === player.currentTrack?.path);
          if (idx >= 0) player.insertInQueue(idx + 1, c.track);
          else player.addToQueue(c.track);
        }
      },
      {
        label: t('common.editTags'),
        // Pozycja bez handlera nic nie robi — wideo i widoki bez edytora tagów
        // nie mogą jej pokazywać (wcześniej była martwym kliknięciem).
        when: () => !!opts?.onEdit,
        action: () => opts?.onEdit?.()
      },
      {
        label: t('ctx.musicBrainzSearch'),
        when: (c) => c.track.type === 'audio',
        action: (c) =>
          window.dispatchEvent(
            new CustomEvent('onda:openMusicbrainz', {
              detail: { query: buildMbQuery(c.track), track: c.track }
            })
          )
      },
      {
        label: t('common.showInFolder'),
        action: (c) => revealInFolder(c.track.path)
      },
      {
        label: t('ctx.showInExplorer'),
        action: (c) => revealInExplorer(c.track.path)
      },
      {
        label: t('explorer.copyPath'),
        action: (c) => copyPathToClipboard(c.track.path)
      },
      ...playlistDefs(track),
      ...pluginTrackMenu(track)
    ];
    return { defs, ctx: { track, onEdit: opts?.onEdit } };
  }

  function albumMenu(name: string, tracks: MediaFile[]) {
    const audioTracks = tracks.filter((track) => track.type === 'audio');
    const defs: ContextMenuAction<AlbumCtx>[] = [
      {
        label: t('common.playAlbum') + ` (${tracks.length})`,
        action: (c) => playFirst(c.tracks)
      },
      {
        label: t('common.createPlaylistFromAlbum'),
        when: () => audioTracks.length > 0,
        action: (c) => {
          const list = c.tracks.filter((track) => track.type === 'audio');
          if (list.length) library.createPlaylistFromTracks(c.name, list);
        }
      },
      {
        label: t('common.addAllToQueue'),
        action: (c) => c.tracks.forEach((tr) => player.addToQueue(tr))
      },
      {
        label: t('ctx.musicBrainzAlbum'),
        action: (c) =>
          window.dispatchEvent(
            new CustomEvent('onda:openMusicbrainz', {
              detail: { query: c.name, batchTracks: c.tracks }
            })
          )
      },
      {
        label: t('ctx.showInExplorer'),
        action: (c) => c.tracks[0] && revealInExplorer(c.tracks[0].path)
      },
      {
        label: t('explorer.copyPath'),
        when: (c) => c.tracks.length > 0,
        action: (c) => {
          const path = c.tracks[0]?.path;
          if (path) copyPathToClipboard(path);
        }
      }
    ];
    return { defs, ctx: { name, tracks } };
  }

  function folderMenu(folderPath: string, tracks: MediaFile[]) {
    const audioTracks = tracks.filter((x) => x.type !== 'image');
    const defs: ContextMenuAction<FolderCtx>[] = [
      {
        label: t('ctx.playFolder', { count: audioTracks.length }),
        when: () => audioTracks.length > 0,
        action: () => playFirst(audioTracks)
      },
      {
        label: t('ctx.playShuffle'),
        when: () => audioTracks.length > 0,
        action: () => playFirst([...audioTracks].sort(() => Math.random() - 0.5))
      },
      {
        label: t('common.addAllToQueue'),
        when: () => audioTracks.length > 0,
        action: () => audioTracks.forEach((tr) => player.addToQueue(tr))
      },
      {
        label: t('ctx.musicBrainzFolder'),
        when: () => audioTracks.length > 0,
        action: () =>
          window.dispatchEvent(
            new CustomEvent('onda:openMusicbrainz', {
              detail: {
                query: folderPath.split(/[\\/]/).pop() || '',
                batchTracks: audioTracks
              }
            })
          )
      },
      {
        label: t('ctx.showInExplorer'),
        action: () => revealInExplorer(folderPath)
      },
      {
        label: t('common.showInFolder'),
        action: () => revealInFolder(folderPath)
      },
      {
        label: t('explorer.copyPath'),
        action: () => copyPathToClipboard(folderPath)
      }
    ];
    return { defs, ctx: { folderPath, tracks } };
  }

  function imageMenu(file: MediaFile, onOpen?: () => void) {
    const defs: ContextMenuAction<ImageCtx>[] = [
      {
        label: t('explorer.openImage'),
        action: (c) => c.onOpen?.()
      },
      {
        label: t('ctx.showInExplorer'),
        action: (c) => revealInExplorer(c.file.path)
      },
      {
        label: t('common.showInFolder'),
        action: (c) => revealInFolder(c.file.path)
      },
      {
        label: t('explorer.copyPath'),
        action: (c) => copyPathToClipboard(c.file.path)
      }
    ];
    return { defs, ctx: { file, onOpen } };
  }

  function playlistMenu(playlist: Playlist, onRename: (p: Playlist) => void) {
    const defs: ContextMenuAction<PlaylistCtx>[] = [
      {
        label: t('common.play'),
        when: (c) => c.playlist.tracks.length > 0,
        action: (c) => playFirst(c.playlist.tracks)
      },
      {
        label: t('common.addAllToQueue'),
        when: (c) => c.playlist.tracks.length > 0,
        action: (c) => c.playlist.tracks.forEach((tr) => player.addToQueue(tr))
      },
      { separator: true, label: '' },
      {
        label: t('ctx.playlistRename'),
        action: (c) => c.onRename(c.playlist)
      },
      {
        label: t('ctx.playlistExport'),
        action: (c) => {
          window.api?.invoke('playlist:export', {
            id: c.playlist.id,
            name: c.playlist.name,
            tracks: c.playlist.tracks.map((tr) => tr.path)
          });
        }
      },
      { separator: true, label: '' },
      {
        label: t('ctx.playlistDelete'),
        action: (c) => library.deletePlaylist(c.playlist.id)
      }
    ];
    return { defs, ctx: { playlist, onRename } };
  }

  return { trackMenu, albumMenu, folderMenu, imageMenu, playlistMenu };
}
