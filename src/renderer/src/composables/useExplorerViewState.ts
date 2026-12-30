import { computed, onScopeDispose, ref, watch } from 'vue';
import { useExplorerStore } from '@renderer/stores/explorer';
import { useSettingsStore } from '@renderer/stores/settings';
import { useViewSearch } from '@renderer/composables/useViewSearch';
import { clonePlain } from '@renderer/utils/clone';
import { notifyExplorerChanges } from '@renderer/utils/explorerSync';
import { IMAGE_EXTS } from '@shared/constants';
import type { FileItem } from '@renderer/types/explorer';
import {
  applyExplorerFilters,
  emptyExplorerFilters,
  hasActiveExplorerFilters,
  type ExplorerFilters
} from '@renderer/utils/explorerFilters';

const NAV_BREAKPOINT = 1024;
const SEARCH_DEBOUNCE_MS = 150;

/**
 * Stan widoku Eksploratora: wyszukiwanie/filtr listy, panel szczegółów, panel
 * duplikatów, właściwości, wąski układ z nawigacją jako nakładką oraz akcje
 * widoku (podgląd zdjęć, zmiana nazwy z właściwości, ukryte pliki).
 */
export function useExplorerViewState() {
  const explorer = useExplorerStore();
  const settings = useSettingsStore();

  const searchQuery = ref('');
  useViewSearch(searchQuery);
  // Debounce filtering so typing in a large folder does not refilter on every keystroke.
  const debouncedSearchQuery = ref('');
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  watch(searchQuery, (query) => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      debouncedSearchQuery.value = query.trim();
    }, SEARCH_DEBOUNCE_MS);
  });
  onScopeDispose(() => {
    if (searchTimer) clearTimeout(searchTimer);
  });
  const filters = ref<ExplorerFilters>(emptyExplorerFilters());
  const hasActiveFilters = computed(() => hasActiveExplorerFilters(filters.value));
  function clearFilters(): void {
    filters.value = emptyExplorerFilters();
  }
  const dupPanelOpen = ref(false);
  const propertiesItem = ref<FileItem | null>(null);
  const contentRef = ref<{ reveal(path: string): void } | null>(null);

  // Panel szczegółów: pokazuje pojedyncze zaznaczenie i przeżywa przeładowanie
  // listy (dlatego stan jest w pamięci, a nie w selekcji). Domyślnie zamknięty.
  const detailsOpen = ref(readDetailsOpen());
  const detailItem = computed<FileItem | null>(() => {
    if (explorer.selectedCount !== 1) return null;
    const [path] = [...explorer.selectedFiles];
    return explorer.sortedFiles.find((file) => file.path === path) ?? null;
  });

  function readDetailsOpen(): boolean {
    try {
      return localStorage.getItem('onda-explorer-details') === '1';
    } catch {
      return false;
    }
  }

  function toggleDetails(): void {
    detailsOpen.value = !detailsOpen.value;
    try {
      localStorage.setItem('onda-explorer-details', detailsOpen.value ? '1' : '0');
    } catch {
      /* brak storage — panel działa nadal, tylko nie pamięta stanu */
    }
  }

  const IMAGE_EXT_SET = new Set(IMAGE_EXTS);

  // W wąskim oknie panel nawigacji zabierałby połowę szerokości na listę plików,
  // więc domyślnie się zwija. Użytkownik może go otworzyć — wtedy pokazuje się
  // jako nakładka, a przejście do folderu ponownie go zwija.
  const narrowWindow = ref(window.innerWidth < NAV_BREAKPOINT);
  const navPreference = ref<'auto' | 'open' | 'closed'>('auto');

  const showNav = computed(() => {
    if (navPreference.value === 'open') return true;
    if (navPreference.value === 'closed') return false;
    return !narrowWindow.value;
  });

  function toggleNav(): void {
    navPreference.value = showNav.value ? 'closed' : 'open';
  }

  function onWindowResize(): void {
    narrowWindow.value = window.innerWidth < NAV_BREAKPOINT;
    // Po powrocie do szerokiego okna wracamy do układu domyślnego.
    if (!narrowWindow.value) navPreference.value = 'auto';
  }

  watch(
    () => explorer.currentPath,
    () => {
      if (narrowWindow.value) navPreference.value = 'auto';
    }
  );

  const filteredFiles = computed(() => {
    const q = debouncedSearchQuery.value.toLowerCase();
    const searched = !q
      ? explorer.sortedFiles
      : explorer.sortedFiles.filter(
          (f) => f.name.toLowerCase().includes(q) || (f.extension || '').toLowerCase().includes(q)
        );
    return applyExplorerFilters(searched, filters.value);
  });

  function toggleDuplicatesPanel(): void {
    dupPanelOpen.value = !dupPanelOpen.value;
  }

  // Przełącznik plików ukrytych/systemowych: zmiana ustawienia + przeładowanie
  // bieżącego folderu, żeby lista od razu odzwierciedlała wybór.
  async function toggleHiddenFiles(): Promise<void> {
    settings.updateExplorer({ showHidden: !settings.explorer.showHidden });
    await explorer.loadFiles(explorer.currentPath);
  }

  function revealDupFile(path: string): void {
    contentRef.value?.reveal(path);
  }

  async function openImageViewer(index: number): Promise<void> {
    // Obrazy są serwowane przez lokalny serwer mediów — przed żądaniem URL-i przez
    // przeglądarkę przyznaj dostęp do bieżącego folderu.
    if (explorer.currentPath) await window.api?.grantMediaAccess(explorer.currentPath);
    const files = filteredFiles.value.filter(
      (f) => !f.isDirectory && f.extension && IMAGE_EXT_SET.has(f.extension)
    );
    const actualIndex = files.findIndex((f) => f.path === filteredFiles.value[index].path);
    const plain = clonePlain(files);
    window.api?.invoke('imageViewer:open', plain, actualIndex >= 0 ? actualIndex : 0);
  }

  function openProperties(item: FileItem): void {
    propertiesItem.value = item;
  }

  function onPropertiesRenamed(change: { oldPath: string; newPath: string; name: string }): void {
    const updated = explorer.renameFile(change.oldPath, change.name, change.newPath);
    if (updated) {
      notifyExplorerChanges({ removed: [change.oldPath], upserted: [updated] });
    }
  }

  return {
    settings,
    searchQuery,
    filters,
    hasActiveFilters,
    clearFilters,
    dupPanelOpen,
    propertiesItem,
    contentRef,
    detailsOpen,
    detailItem,
    toggleDetails,
    narrowWindow,
    showNav,
    toggleNav,
    onWindowResize,
    filteredFiles,
    toggleDuplicatesPanel,
    toggleHiddenFiles,
    revealDupFile,
    openImageViewer,
    openProperties,
    onPropertiesRenamed
  };
}
