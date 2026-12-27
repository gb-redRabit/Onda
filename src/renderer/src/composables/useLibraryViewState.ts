import { computed, ref, watch, type ComputedRef } from 'vue';
import { useRoute } from 'vue-router';
import type { useI18n } from 'vue-i18n';
import type { useLibraryStore } from '@renderer/stores/library';
import type { useSettingsStore } from '@renderer/stores/settings';
import type { usePlayerStore } from '@renderer/stores/player';
import type { useSmartPlaylists } from '@renderer/stores/smart-playlists';
import type { MediaFile } from '@renderer/types/media';
import { isTabId, buildLibraryTabs, type TabId } from '@renderer/utils/libraryTabs';
import { SMART_FOLDERS } from '@renderer/utils/smartFolders';
import {
  applyLibraryChip,
  sortLibraryTracks,
  type ChipId,
  type SortKey
} from '@renderer/utils/libraryView';
import { readString, writeString } from '@renderer/utils/localStore';

interface LibraryViewStateOptions {
  t: ReturnType<typeof useI18n>['t'];
  library: ReturnType<typeof useLibraryStore>;
  settings: ReturnType<typeof useSettingsStore>;
  player: ReturnType<typeof usePlayerStore>;
  smartPlaylists: ReturnType<typeof useSmartPlaylists>;
  filteredTracks: ComputedRef<MediaFile[]>;
}

/**
 * Stan widoku Biblioteki: zapamiętana/route'owa zakładka, zwijanie nagłówka przy
 * scrollu, tryb widoku, szybkie filtry i sortowanie utworów.
 */
export function useLibraryViewState(options: LibraryViewStateOptions) {
  const { t, library, settings, player, smartPlaylists, filteredTracks } = options;
  const route = useRoute();

  const savedTab = readString('onda.libraryTab');
  const storedTab: TabId = isTabId(route.query.tab)
    ? route.query.tab
    : isTabId(savedTab)
      ? savedTab
      : 'overview';
  const tab = ref<TabId>(storedTab);
  watch(tab, (v) => writeString('onda.libraryTab', v));

  // Nagłówek zwija się, gdy przewija się jakakolwiek lista zakładki. Scroll nie
  // bąbelkuje, więc słuchamy w fazie capture na katalogu widoku.
  const scrolled = ref(false);
  function onScrollCapture(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.scrollTop !== 'number') return;
    const next = target.scrollTop > 6;
    if (next !== scrolled.value) scrolled.value = next;
  }
  watch(tab, () => {
    scrolled.value = false;
  });
  // Nawigacja z innych widoków (np. Pobrane "w bibliotece") przekazuje ?tab=… .
  watch(
    () => route.query.tab,
    (q) => {
      if (isTabId(q)) tab.value = q;
    }
  );

  const viewMode = computed(() => settings.library.viewModes[tab.value] ?? 'list');
  function setViewMode(mode: 'list' | 'grid') {
    const viewModes = { ...settings.library.viewModes, [tab.value]: mode };
    settings.updateLibrary({ viewModes });
  }

  // Szybkie filtry + sortowanie w stylu Spotify (dla zakładki utworów)
  const chip = ref<ChipId>('all');
  const sortKey = ref<SortKey>('added');
  const sortDir = ref<'asc' | 'desc'>('desc');

  const tabs = computed(() =>
    buildLibraryTabs(t, {
      total: library.totalCount,
      audio: library.audioCount,
      video: library.videoCount,
      images: library.imageCount,
      folders: library.folders.length,
      artists: library.artists.length,
      albums: library.albums.length,
      playlists: library.playlists.length,
      smart: SMART_FOLDERS.length + smartPlaylists.smartPlaylists.length
    })
  );

  const chips = computed(() => [
    { id: 'all' as const, label: t('library.chipAll') },
    { id: 'liked' as const, label: t('library.chipLiked') },
    { id: 'recent' as const, label: t('library.chipRecent') },
    { id: 'most' as const, label: t('library.chipMost') }
  ]);

  const sortedFilteredTracks = computed(() =>
    sortLibraryTracks(
      applyLibraryChip(filteredTracks.value, chip.value, player.favorites),
      sortKey.value,
      sortDir.value
    )
  );

  function handleOverviewShowAll(section: string) {
    if (section === 'liked') chip.value = 'liked';
    else if (section === 'recent') {
      chip.value = 'all';
      sortKey.value = 'added';
      sortDir.value = 'desc';
    } else if (section === 'most') {
      chip.value = 'most';
      sortKey.value = 'plays';
      sortDir.value = 'desc';
    } else if (section === 'newest') {
      chip.value = 'all';
      sortKey.value = 'added';
      sortDir.value = 'desc';
    } else if (section === 'random') {
      chip.value = 'all';
      // tasowanie obsługuje sam przegląd
    }
    tab.value = 'tracks';
  }

  return {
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
  };
}
