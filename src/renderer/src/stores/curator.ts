import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { MediaFile } from '@renderer/types/media';
import type { CuratorCategory, CuratorImageAnalysis } from '@shared/types/curator';
import { useLibraryStore } from './library';
import { usePlayerStore } from './player';

export type CuratorPhase = 'setup' | 'loading' | 'review' | 'summary';

const BLUR_THRESHOLD = 80;

function isUnder(filePath: string, root: string): boolean {
  const file = filePath.replace(/\\/g, '/').replace(/\/+$/, '');
  const base = root.replace(/\\/g, '/').replace(/\/+$/, '');
  return file === base || file.startsWith(`${base}/`);
}

function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export const useCuratorStore = defineStore('curator', () => {
  const library = useLibraryStore();
  const player = usePlayerStore();

  const phase = ref<CuratorPhase>('setup');
  const category = ref<CuratorCategory>('music');
  const selectedFolders = ref<string[]>([]);
  const extraFolders = ref<string[]>([]);
  const files = ref<MediaFile[]>([]);
  const index = ref(0);
  const keptCount = ref(0);
  const deleted = ref<string[]>([]);
  const permanent = ref(false);
  const shuffle = ref(true);
  const onlyBlurred = ref(false);
  const onlyDuplicates = ref(false);
  const onlyMissingCover = ref(false);
  const analysis = ref<Record<string, CuratorImageAnalysis>>({});
  const loadingMessage = ref('');
  const error = ref<string | null>(null);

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

  function init(): void {
    selectedFolders.value = [...library.folders];
    extraFolders.value = [];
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
    selectedFolders.value = [...library.folders];
  }

  async function addFolder(): Promise<void> {
    const paths = (await window.api?.invoke('dialog:openFolder')) ?? [];
    for (const path of paths) {
      if (!extraFolders.value.includes(path)) extraFolders.value.push(path);
    }
  }

  function removeExtraFolder(folder: string): void {
    extraFolders.value = extraFolders.value.filter((item) => item !== folder);
  }

  function collectLibraryFiles(): MediaFile[] {
    const source = category.value === 'music' ? library.audioTracks : library.imageTracks;
    if (selectedFolders.value.length === 0) return [];
    return source.filter((file) => selectedFolders.value.some((root) => isUnder(file.path, root)));
  }

  async function collectExtraFiles(): Promise<MediaFile[]> {
    const result: MediaFile[] = [];
    for (const folder of extraFolders.value) {
      try {
        const found = await window.api?.invoke('curator:scanFolder', folder, category.value);
        if (found?.length) result.push(...found);
      } catch {
        // Pojedynczy niedostępny folder nie może przerwać całej sesji.
      }
    }
    return result;
  }

  function dedupe(items: readonly MediaFile[]): MediaFile[] {
    const seen = new Set<string>();
    return items.filter((file) => {
      if (seen.has(file.path)) return false;
      seen.add(file.path);
      return true;
    });
  }

  async function applyImageFilters(items: MediaFile[]): Promise<MediaFile[]> {
    if (category.value !== 'image' || (!onlyBlurred.value && !onlyDuplicates.value)) {
      analysis.value = {};
      return items;
    }
    const paths = items.map((file) => file.path);
    const results = (await window.api?.invoke('curator:analyze', paths)) ?? [];
    analysis.value = Object.fromEntries(results.map((item) => [item.path, item]));
    return items.filter((file) => {
      if (onlyBlurred.value && !isBlurred(file.path)) return false;
      if (onlyDuplicates.value && !isDuplicate(file.path)) return false;
      return true;
    });
  }

  async function start(): Promise<void> {
    error.value = null;
    if (selectedFolders.value.length === 0 && extraFolders.value.length === 0) {
      error.value = 'no-folders';
      return;
    }
    phase.value = 'loading';
    loadingMessage.value = category.value === 'image' ? 'analyzing' : 'loading';
    try {
      let pool = collectLibraryFiles();
      pool.push(...(await collectExtraFiles()));
      pool = dedupe(pool);
      if (category.value === 'music' && onlyMissingCover.value) {
        pool = pool.filter((file) => file.hasCover !== true);
      }
      pool = await applyImageFilters(pool);
      files.value = shuffle.value ? shuffled(pool) : pool;
      index.value = 0;
      keptCount.value = 0;
      deleted.value = [];
      phase.value = files.value.length > 0 ? 'review' : 'summary';
      if (files.value.length === 0) error.value = 'empty';
    } catch (e) {
      phase.value = 'setup';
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

  async function remove(): Promise<void> {
    if (phase.value !== 'review') return;
    const file = current.value;
    if (!file) return;
    const roots = [...selectedFolders.value, ...extraFolders.value];
    let result;
    try {
      result = await window.api?.invoke('curator:delete', {
        paths: [file.path],
        roots,
        category: category.value,
        permanent: permanent.value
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
    advance();
  }

  function reset(): void {
    phase.value = 'setup';
    files.value = [];
    index.value = 0;
    keptCount.value = 0;
    deleted.value = [];
    analysis.value = {};
    error.value = null;
  }

  return {
    phase,
    category,
    selectedFolders,
    extraFolders,
    files,
    index,
    keptCount,
    deleted,
    permanent,
    shuffle,
    onlyBlurred,
    onlyDuplicates,
    onlyMissingCover,
    analysis,
    loadingMessage,
    error,
    current,
    progress,
    finished,
    blurThreshold: BLUR_THRESHOLD,
    init,
    toggleFolder,
    selectAllFolders,
    addFolder,
    removeExtraFolder,
    start,
    keep,
    remove,
    reset,
    analysisFor,
    isDuplicate,
    isBlurred
  };
});
