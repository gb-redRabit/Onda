import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { MediaFile } from '@renderer/types/media';
import type {
  CuratorCategory,
  CuratorImageAnalysis,
  CuratorKeepKind,
  CuratorKeepRule
} from '@shared/types/curator';
import { filterKeptFiles, parentFolderOf } from '@shared/curatorKeep';
import { isStrictUnder, isUnder, isUnderAny } from '@renderer/utils/curatorPaths';
import { useLibraryStore } from './library';
import { usePlayerStore } from './player';
import { notifyExplorerChanges } from '@renderer/utils/explorerSync';
import { dedupeMedia as dedupe, shuffled } from './curatorHelpers';

export type CuratorPhase = 'setup' | 'loading' | 'review' | 'summary';

const BLUR_THRESHOLD = 80;

export const useCuratorStore = defineStore('curator', () => {
  const library = useLibraryStore();
  const player = usePlayerStore();

  const phase = ref<CuratorPhase>('setup');
  const category = ref<CuratorCategory>('music');
  /** Wszystkie zaznaczone ścieżki: korzenie biblioteki, podfoldery i foldery zewnętrzne. */
  const selectedFolders = ref<string[]>([]);
  /** Korzenie dodane ręcznie przez użytkownika (do drzewa folderów). */
  const extraRoots = ref<string[]>([]);
  const expandedFolders = ref<Record<string, boolean>>({});
  const subfolders = ref<Record<string, string[]>>({});
  const loadingFolders = ref<Record<string, boolean>>({});
  const files = ref<MediaFile[]>([]);
  const index = ref(0);
  const keptCount = ref(0);
  const deleted = ref<string[]>([]);
  const later = ref<MediaFile[]>([]);
  const permanent = ref(false);
  const shuffle = ref(true);
  const onlyBlurred = ref(false);
  const onlyDuplicates = ref(false);
  const onlyMissingCover = ref(false);
  const analysis = ref<Record<string, CuratorImageAnalysis>>({});
  const analysisProgress = ref<{ done: number; total: number } | null>(null);
  const loadingMessage = ref('');
  const error = ref<string | null>(null);
  const keepRules = ref<CuratorKeepRule[]>([]);
  // Numer sesji unieważnia wyniki asynchronicznego startu po wyjściu/resecie.
  let sessionSeq = 0;

  const current = computed<MediaFile | null>(() => files.value[index.value] ?? null);
  const progress = computed(() =>
    files.value.length === 0 ? 0 : Math.round((index.value / files.value.length) * 100)
  );
  const finished = computed(() => phase.value === 'summary');

  const duplicateCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const item of Object.values(analysis.value)) {
      counts.set(item.dhash, (counts.get(item.dhash) ?? 0) + 1);
    }
    return counts;
  });

  function analysisFor(path: string | undefined): CuratorImageAnalysis | undefined {
    return path ? analysis.value[path] : undefined;
  }

  function isDuplicate(path: string | undefined): boolean {
    if (!path) return false;
    const item = analysis.value[path];
    return !!item && (duplicateCounts.value.get(item.dhash) ?? 0) > 1;
  }

  function isBlurred(path: string | undefined): boolean {
    const item = analysisFor(path);
    return !!item && item.blur < BLUR_THRESHOLD;
  }

  function clearFolderCache(): void {
    expandedFolders.value = {};
    subfolders.value = {};
    loadingFolders.value = {};
  }

  async function loadKeepRules(): Promise<void> {
    keepRules.value = (await window.api?.invoke('curator:keep:list')) ?? [];
  }

  async function addKeepRule(kind: CuratorKeepKind, value: string): Promise<void> {
    keepRules.value =
      (await window.api?.invoke('curator:keep:add', { kind, value })) ?? keepRules.value;
  }

  async function removeKeepRule(kind: CuratorKeepKind, value: string): Promise<void> {
    keepRules.value =
      (await window.api?.invoke('curator:keep:remove', kind, value)) ?? keepRules.value;
  }

  function init(): void {
    selectedFolders.value = [...library.folders];
    extraRoots.value = [];
    clearFolderCache();
    phase.value = 'setup';
    error.value = null;
  }

  function toggleFolder(folder: string): void {
    if (selectedFolders.value.includes(folder)) {
      selectedFolders.value = selectedFolders.value.filter((item) => item !== folder);
    } else {
      selectedFolders.value.push(folder);
    }
  }

  function selectAllFolders(): void {
    selectedFolders.value = [...new Set([...library.folders, ...extraRoots.value])];
  }

  async function addFolder(): Promise<void> {
    const paths = (await window.api?.invoke('dialog:openFolder')) ?? [];
    for (const path of paths) {
      if (library.folders.includes(path)) {
        if (!selectedFolders.value.includes(path)) selectedFolders.value.push(path);
        continue;
      }
      if (!extraRoots.value.includes(path)) extraRoots.value.push(path);
      if (!selectedFolders.value.includes(path)) selectedFolders.value.push(path);
    }
  }

  function removeExtraRoot(folder: string): void {
    extraRoots.value = extraRoots.value.filter((item) => item !== folder);
    selectedFolders.value = selectedFolders.value.filter((item) => !isUnder(item, folder));
    expandedFolders.value = Object.fromEntries(
      Object.entries(expandedFolders.value).filter(([key]) => !isUnder(key, folder))
    );
    subfolders.value = Object.fromEntries(
      Object.entries(subfolders.value).filter(([key]) => !isUnder(key, folder))
    );
    loadingFolders.value = Object.fromEntries(
      Object.entries(loadingFolders.value).filter(([key]) => !isUnder(key, folder))
    );
  }

  function toggleExpand(folder: string): void {
    const open = !expandedFolders.value[folder];
    expandedFolders.value = { ...expandedFolders.value, [folder]: open };
    if (open && subfolders.value[folder] === undefined) void loadSubfolders(folder);
  }

  async function loadSubfolders(folder: string): Promise<void> {
    if (loadingFolders.value[folder]) return;
    loadingFolders.value = { ...loadingFolders.value, [folder]: true };
    try {
      const found = (await window.api?.invoke('curator:listFolders', folder)) ?? [];
      subfolders.value = { ...subfolders.value, [folder]: found };
    } catch {
      subfolders.value = { ...subfolders.value, [folder]: [] };
    } finally {
      loadingFolders.value = { ...loadingFolders.value, [folder]: false };
    }
  }

  function collectLibraryFiles(): MediaFile[] {
    const source = category.value === 'music' ? library.audioTracks : library.imageTracks;
    return source.filter((file) => selectedFolders.value.some((root) => isUnder(file.path, root)));
  }

  /** Wybrane foldery spoza biblioteki, bez tych, których rodzic też jest wybrany. */
  function selectedExtraFolders(): string[] {
    const extra = selectedFolders.value.filter((folder) => !isUnderAny(folder, library.folders));
    return extra.filter(
      (folder) => !extra.some((other) => other !== folder && isStrictUnder(folder, other))
    );
  }

  async function collectExtraFiles(): Promise<MediaFile[]> {
    const result: MediaFile[] = [];
    for (const folder of selectedExtraFolders()) {
      try {
        const found = await window.api?.invoke('curator:scanFolder', folder, category.value);
        if (found?.length) result.push(...found);
      } catch {
        // Pojedynczy niedostępny folder nie może przerwać całej sesji.
      }
    }
    return result;
  }

  async function applyImageFilters(items: MediaFile[]): Promise<MediaFile[] | null> {
    if (category.value !== 'image' || (!onlyBlurred.value && !onlyDuplicates.value)) {
      analysis.value = {};
      analysisProgress.value = null;
      return items;
    }
    const paths = items.map((file) => file.path);
    analysisProgress.value = { done: 0, total: Math.min(paths.length, 5000) };
    const stopProgress =
      typeof window.api?.on === 'function'
        ? window.api.on('curator:analyzeProgress', (...args: unknown[]) => {
            const data = args[0] as { done?: number; total?: number } | undefined;
            if (!data) return;
            analysisProgress.value = {
              done: data.done ?? 0,
              total: data.total ?? paths.length
            };
          })
        : undefined;
    try {
      const raw = await window.api?.invoke('curator:analyze', paths);
      if (raw === null) return null;
      const results = raw ?? [];
      analysis.value = Object.fromEntries(results.map((item) => [item.path, item]));
      return items.filter((file) => {
        if (onlyBlurred.value && !isBlurred(file.path)) return false;
        if (onlyDuplicates.value && !isDuplicate(file.path)) return false;
        return true;
      });
    } finally {
      stopProgress?.();
      analysisProgress.value = null;
    }
  }

  async function cancelAnalysis(): Promise<void> {
    analysisProgress.value = null;
    try {
      await window.api?.invoke('curator:cancelAnalyze');
    } catch {
      // anulowanie jest best-effort
    }
  }

  async function start(): Promise<void> {
    error.value = null;
    if (selectedFolders.value.length === 0) {
      error.value = 'no-folders';
      return;
    }
    const seq = ++sessionSeq;
    phase.value = 'loading';
    analysisProgress.value = null;
    loadingMessage.value = category.value === 'image' ? 'analyzing' : 'loading';
    try {
      let pool = collectLibraryFiles();
      pool.push(...(await collectExtraFiles()));
      if (seq !== sessionSeq) return;
      pool = filterKeptFiles(dedupe(pool), keepRules.value);
      if (category.value === 'music' && onlyMissingCover.value) {
        pool = pool.filter((file) => file.hasCover !== true);
      }
      const filtered = await applyImageFilters(pool);
      if (seq !== sessionSeq) return;
      if (filtered === null) {
        phase.value = 'setup';
        loadingMessage.value = '';
        error.value = null;
        return;
      }
      pool = filtered;
      files.value = shuffle.value ? shuffled(pool) : pool;
      index.value = 0;
      keptCount.value = 0;
      deleted.value = [];
      later.value = [];
      phase.value = files.value.length > 0 ? 'review' : 'summary';
      if (files.value.length === 0) error.value = 'empty';
    } catch (e) {
      if (seq !== sessionSeq) return;
      phase.value = 'setup';
      loadingMessage.value = '';
      error.value = e instanceof Error ? e.message : String(e);
    }
  }

  function advance(): void {
    if (index.value + 1 >= files.value.length) {
      phase.value = 'summary';
      return;
    }
    index.value++;
  }

  function keep(): void {
    if (phase.value !== 'review') return;
    keptCount.value++;
    advance();
  }

  async function keepPermanently(kind: CuratorKeepKind = 'path', rawValue?: string): Promise<void> {
    const file = current.value;
    if (phase.value !== 'review' || !file) return;
    const value =
      rawValue ??
      (kind === 'path'
        ? file.path
        : kind === 'album'
          ? file.metadata?.album
          : kind === 'artist'
            ? file.metadata?.artist
            : parentFolderOf(file.path));
    if (!value || !value.trim()) return;
    await addKeepRule(kind, value.trim());
    if (phase.value === 'review') keep();
  }

  function defer(): void {
    if (phase.value !== 'review') return;
    const file = current.value;
    if (!file) return;
    if (!later.value.some((item) => item.path === file.path)) later.value.push(file);
    advance();
  }

  function reviewLater(): void {
    if (later.value.length === 0) return;
    files.value = [...later.value];
    later.value = [];
    index.value = 0;
    phase.value = 'review';
  }

  async function remove(): Promise<void> {
    if (phase.value !== 'review') return;
    const file = current.value;
    if (!file) return;
    const roots = [...selectedFolders.value];
    let result;
    try {
      result = await window.api?.invoke('curator:delete', {
        paths: [file.path],
        roots,
        category: category.value,
        permanent: permanent.value,
        quarantine: !permanent.value
      });
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      return;
    }
    if (!result) {
      error.value = 'delete-failed';
      return;
    }
    if (result.deleted.length === 0) {
      error.value = result.failed[0]?.error ?? 'delete-failed';
      return;
    }
    deleted.value.push(file.path);
    library.removeTrack(file.path);
    for (const playlist of library.playlists) {
      library.removeFromPlaylist(playlist.id, file.path);
    }
    if (player.currentTrack?.path === file.path) {
      player.pause();
      player.clearTrack();
    }
    notifyExplorerChanges({ removed: result.deleted });
    advance();
  }

  function reset(): void {
    sessionSeq += 1;
    if (phase.value === 'loading' && loadingMessage.value === 'analyzing') {
      void cancelAnalysis();
    }
    phase.value = 'setup';
    files.value = [];
    index.value = 0;
    keptCount.value = 0;
    deleted.value = [];
    later.value = [];
    analysis.value = {};
    analysisProgress.value = null;
    loadingMessage.value = '';
    error.value = null;
  }

  return {
    phase,
    category,
    selectedFolders,
    extraRoots,
    expandedFolders,
    subfolders,
    loadingFolders,
    files,
    index,
    keptCount,
    deleted,
    later,
    permanent,
    shuffle,
    onlyBlurred,
    onlyDuplicates,
    onlyMissingCover,
    analysis,
    analysisProgress,
    loadingMessage,
    error,
    keepRules,
    loadKeepRules,
    current,
    progress,
    finished,
    blurThreshold: BLUR_THRESHOLD,
    init,
    toggleFolder,
    selectAllFolders,
    addFolder,
    removeExtraRoot,
    toggleExpand,
    loadSubfolders,
    start,
    cancelAnalysis,
    keep,
    keepPermanently,
    removeKeepRule,
    defer,
    reviewLater,
    remove,
    reset,
    analysisFor,
    isDuplicate,
    isBlurred
  };
});
