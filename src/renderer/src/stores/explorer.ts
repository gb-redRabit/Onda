import { defineStore } from 'pinia';
import { ref, shallowRef, computed, watch } from 'vue';
import type { FileItem, ViewMode, SortBy, SortOrder } from '@renderer/types/explorer';
import type { FsTransferChange, ExplorerChangeSet } from '@shared/types/explorer';
import { VIEW_MODES } from '@renderer/types/explorer';
import { useSettingsStore } from './settings';
import { parentPath, formatTabLabel, extensionOf } from '@renderer/utils/explorerPath';
import { joinPath } from '@renderer/utils/path';
import { sortFiles } from '@renderer/utils/explorerSort';
import { createBatchLoader } from '@renderer/utils/explorerLoader';
import { createExplorerTabs } from './explorer-tabs';

export const useExplorerStore = defineStore('explorer', () => {
  const settings = useSettingsStore();
  const currentPath = ref('');
  // `shallowRef`: duże katalogi nie są deep-proxyowane element po elemencie. Loader
  // woła `triggerRef` po dołożeniu partii.
  const files = shallowRef<FileItem[]>([]);
  const selectedFiles = ref<Set<string>>(new Set());
  const viewMode = ref<ViewMode>(settings.explorer.viewMode);
  const sortBy = ref<SortBy>(settings.explorer.sortBy);
  const sortOrder = ref<SortOrder>(settings.explorer.sortOrder);
  const history = ref<string[]>([]);
  const historyIndex = ref(-1);
  const isLoading = ref(false);
  // Komunikat błędu wczytania katalogu do wyświetlenia w miejscu treści (nie tylko toast).
  const loadError = ref<string | null>(null);

  const { tabs, activeTabIndex, addTab, closeTab, switchTab, reorderTab, syncActiveTab } =
    createExplorerTabs(navigateTo);

  // `currentPath === ''` to lista dysków. Sam korzeń dysku (`D:\`) jest zwykłym
  // katalogiem: ma foldery/pliki i własną ikonę, a nie kafelki dysków.
  const isDriveList = computed(() => currentPath.value === '');
  const canGoBack = computed(() => historyIndex.value > 0);
  const canGoForward = computed(() => historyIndex.value < history.value.length - 1);
  const canGoUp = computed(() => currentPath.value !== '');
  const selectedCount = computed(() => selectedFiles.value.size);

  // Podczas wsadowego ładowania nie sortuj ponownie przy każdej partii (O(n² log n) dla dużych
  // katalogów). Pokazuj surową kolejność podczas ładowania i posortuj raz po zakończeniu (lub
  // gdy kolejność sortowania zmieni się poza ładowaniem) — plan 1.5.
  const sortedFiles = computed(() =>
    isLoading.value ? files.value : sortFiles(files.value, sortBy.value, sortOrder.value)
  );

  function navigateTo(path: string) {
    currentPath.value = path;
    history.value = history.value.slice(0, historyIndex.value + 1);
    history.value.push(path);
    historyIndex.value = history.value.length - 1;
    selectedFiles.value.clear();
    loadFiles(path);
  }

  function goBack() {
    if (!canGoBack.value) return;
    historyIndex.value--;
    currentPath.value = history.value[historyIndex.value];
    selectedFiles.value.clear();
    loadFiles(currentPath.value);
  }

  function goForward() {
    if (!canGoForward.value) return;
    historyIndex.value++;
    currentPath.value = history.value[historyIndex.value];
    selectedFiles.value.clear();
    loadFiles(currentPath.value);
  }

  function goUp() {
    if (canGoUp.value) navigateTo(parentPath(currentPath.value));
  }

  const batchLoader = createBatchLoader(files, isLoading, (message) => {
    loadError.value = message;
  });

  async function loadFiles(path: string) {
    await batchLoader.load(path, { showHidden: settings.explorer.showHidden });
  }

  function toggleSelect(path: string) {
    if (selectedFiles.value.has(path)) selectedFiles.value.delete(path);
    else selectedFiles.value.add(path);
  }

  function selectAll() {
    sortedFiles.value.forEach((f) => selectedFiles.value.add(f.path));
  }

  function clearSelection() {
    selectedFiles.value.clear();
  }

  function normalizeDirectory(path: string): string {
    const trimmed = path.replace(/[\\/]+$/, '');
    if (!trimmed) return path.startsWith('/') ? '/' : '';
    return trimmed.toLowerCase();
  }

  function isInCurrentDirectory(path: string): boolean {
    if (!currentPath.value) return false;
    return normalizeDirectory(parentPath(path)) === normalizeDirectory(currentPath.value);
  }

  function removeFiles(paths: Iterable<string>): void {
    const remove = new Set(paths);
    if (remove.size === 0) return;
    const next = files.value.filter((file) => !remove.has(file.path));
    if (next.length !== files.value.length) files.value = next;
    for (const path of remove) selectedFiles.value.delete(path);
  }

  function upsertFiles(items: readonly FileItem[]): void {
    if (items.length === 0) return;
    const byPath = new Map(files.value.map((file) => [file.path, file]));
    let changed = false;
    for (const item of items) {
      if (!item || typeof item.path !== 'string' || !item.path) continue;
      byPath.set(item.path, item);
      changed = true;
    }
    if (changed) files.value = [...byPath.values()];
  }

  function addDirectory(path: string, name?: string): FileItem | undefined {
    if (!path || files.value.some((file) => file.path === path)) return undefined;
    const now = Date.now();
    const item: FileItem = {
      name: name?.trim() || formatTabLabel(path),
      path,
      isDirectory: true,
      size: 0,
      modifiedAt: now,
      createdAt: now,
      extension: ''
    };
    files.value = [...files.value, item];
    return item;
  }

  function renameFile(oldPath: string, newName: string, newPath?: string): FileItem | undefined {
    const index = files.value.findIndex((file) => file.path === oldPath);
    if (index < 0) return undefined;
    const name = newName.trim();
    if (!name) return undefined;
    const resolvedPath = newPath || joinPath(parentPath(oldPath), name);
    const updated: FileItem = {
      ...files.value[index],
      name,
      path: resolvedPath,
      extension: files.value[index].isDirectory ? '' : extensionOf(name)
    };
    const next = files.value.slice();
    next[index] = updated;
    files.value = next;
    if (selectedFiles.value.has(oldPath)) {
      selectedFiles.value.delete(oldPath);
      selectedFiles.value.add(resolvedPath);
    }
    return updated;
  }

  function applyTransfer(changes: readonly FsTransferChange[], mode: 'copy' | 'move'): void {
    if (!Array.isArray(changes) || changes.length === 0) return;
    if (mode === 'move') {
      removeFiles(changes.map((change) => change.from).filter(isInCurrentDirectory));
    }
    upsertFiles(
      changes
        .filter((change) => change?.item && isInCurrentDirectory(change.to))
        .map((change) => change.item)
    );
  }

  function applyRemoteChanges(changes: ExplorerChangeSet | null | undefined): void {
    if (!changes || typeof changes !== 'object') return;
    if (Array.isArray(changes.removed)) {
      removeFiles(changes.removed.filter((path): path is string => typeof path === 'string'));
    }
    if (Array.isArray(changes.upserted)) {
      upsertFiles(
        changes.upserted.filter(
          (item): item is FileItem =>
            !!item &&
            typeof item.path === 'string' &&
            typeof item.name === 'string' &&
            isInCurrentDirectory(item.path)
        )
      );
    }
  }

  const viewModeIndex = computed(() => VIEW_MODES.indexOf(viewMode.value));

  function nextViewMode() {
    viewMode.value = VIEW_MODES[(viewModeIndex.value + 1) % VIEW_MODES.length];
  }

  function prevViewMode() {
    viewMode.value = VIEW_MODES[(viewModeIndex.value - 1 + VIEW_MODES.length) % VIEW_MODES.length];
  }

  function setViewMode(mode: ViewMode) {
    viewMode.value = mode;
  }

  function toggleSort(field: SortBy) {
    if (sortBy.value === field) {
      sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
    } else {
      sortBy.value = field;
      sortOrder.value = 'asc';
    }
  }

  watch(viewMode, (val) => settings.updateExplorer({ viewMode: val }));
  watch(sortBy, (val) => settings.updateExplorer({ sortBy: val }));
  watch(sortOrder, (val) => settings.updateExplorer({ sortOrder: val }));
  watch(currentPath, (path) => syncActiveTab(path));

  return {
    currentPath,
    files,
    selectedFiles,
    viewMode,
    viewModeIndex,
    sortBy,
    sortOrder,
    history,
    historyIndex,
    isLoading,
    loadError,
    tabs,
    activeTabIndex,
    isDriveList,
    canGoBack,
    canGoForward,
    canGoUp,
    selectedCount,
    sortedFiles,
    navigateTo,
    goBack,
    goForward,
    goUp,
    loadFiles,
    toggleSelect,
    selectAll,
    clearSelection,
    removeFiles,
    upsertFiles,
    addDirectory,
    renameFile,
    applyTransfer,
    applyRemoteChanges,
    nextViewMode,
    prevViewMode,
    setViewMode,
    toggleSort,
    addTab,
    closeTab,
    switchTab,
    reorderTab
  };
});
