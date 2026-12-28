<script setup lang="ts">
import { ref, watch, inject } from 'vue';
import { useI18n } from 'vue-i18n';
import { Copy, X, Check, Trash2, FileText, RotateCcw } from '@lucide/vue';
import { useExplorerStore } from '@renderer/stores/explorer';
import { notifyExplorerChanges } from '@renderer/utils/explorerSync';
import Loader from '@renderer/components/layout/Loader.vue';

interface DupGroup {
  original: string;
  duplicates: string[];
}

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  reveal: [path: string];
}>();

const explorer = useExplorerStore();
const { t } = useI18n();
const showConfirm = inject<(msg: string) => Promise<boolean>>('showConfirm', async () => true);

const dupLoading = ref(false);
const dupGroups = ref<DupGroup[]>([]);
const dupSelected = ref<Set<string>>(new Set());
const undoIds = ref<string[]>([]);
const mode = ref<'identical' | 'similar'>('identical');
// Każde kliknięcie ma pokazać wynik dla folderu otwartego w Eksploratorze, więc
// skan startuje od nowa. Numer sekwencji odrzuca spóźnione odpowiedzi po szybkiej
// zmianie folderu.
let scanSeq = 0;

watch(
  () => props.open,
  (open) => {
    if (open) rescanDuplicates();
  },
  // Panel jest montowany leniwie dopiero po otwarciu (`v-if` w widoku), więc
  // pierwszy skan musi wystartować już przy montowaniu z `open = true`.
  { immediate: true }
);

watch(
  () => explorer.currentPath,
  () => {
    if (props.open) rescanDuplicates();
  }
);

function rescanDuplicates() {
  dupGroups.value = [];
  void runDuplicatesScan();
}

async function runDuplicatesScan() {
  const directory = explorer.currentPath;
  if (!directory) return;
  const seq = ++scanSeq;
  dupLoading.value = true;
  dupSelected.value = new Set();
  try {
    const channel = mode.value === 'similar' ? 'fs:findSimilarDuplicates' : 'fs:findDuplicates';
    const result = ((await window.api?.invoke(channel, directory)) as DupGroup[]) || [];
    if (seq === scanSeq) dupGroups.value = result;
  } catch {
    if (seq === scanSeq) dupGroups.value = [];
  } finally {
    if (seq === scanSeq) dupLoading.value = false;
  }
}

function setMode(next: 'identical' | 'similar'): void {
  if (mode.value === next) return;
  mode.value = next;
  rescanDuplicates();
}

function selectAllDuplicates() {
  const set = new Set<string>();
  for (const g of dupGroups.value) for (const d of g.duplicates) set.add(d);
  dupSelected.value = set;
}

function toggleDupSelection(path: string) {
  const set = new Set(dupSelected.value);
  if (set.has(path)) set.delete(path);
  else set.add(path);
  dupSelected.value = set;
}

async function quarantineOrDelete(path: string): Promise<{ ok: boolean; id?: string }> {
  const result = (await window.api?.invoke('fs:quarantine', path)) as
    { id?: string } | boolean | unknown[] | null | undefined;
  // Compatibility with older bridges/tests that only know fs:delete.
  if (result === undefined || typeof result === 'boolean' || Array.isArray(result)) {
    const ok = await window.api?.invoke('fs:delete', path);
    return { ok: ok === true };
  }
  return { ok: !!result, id: result?.id };
}

async function deleteSelectedDuplicates() {
  const paths = [...dupSelected.value];
  if (paths.length === 0) return;
  const ok = await showConfirm(t('explorer.duplicatesDeleteConfirm', { n: paths.length }));
  if (!ok) return;
  const results = await Promise.all(
    paths.map(async (path) => ({ path, ...(await quarantineOrDelete(path)) }))
  );
  const deleted = new Set(results.filter((result) => result.ok).map((result) => result.path));
  if (deleted.size === 0) return;
  const failed = new Set(paths.filter((path) => !deleted.has(path)));
  // Usuwamy tylko skasowane pliki z lokalnych grup ? bez ponownego skanowania
  // katalogu i bez prze?adowania listy Eksploratora.
  dupGroups.value = dupGroups.value
    .map((group) => ({
      ...group,
      duplicates: group.duplicates.filter((dup) => !deleted.has(dup))
    }))
    .filter((group) => group.duplicates.length > 0);
  dupSelected.value = failed;
  undoIds.value = results.filter((r) => r.ok && r.id).map((r) => r.id!);
  explorer.removeFiles([...deleted]);
  notifyExplorerChanges({ removed: [...deleted] });
}

async function undoQuarantine(): Promise<void> {
  const ids = [...undoIds.value];
  if (ids.length === 0) return;
  undoIds.value = [];
  await Promise.all(ids.map((id) => window.api?.invoke('fs:quarantine:restore', id)));
  rescanDuplicates();
}

function basenameOf(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

function dupName(group: DupGroup, di: number): string {
  return basenameOf(group.duplicates[di]);
}

function revealDupFile(path: string) {
  emit('reveal', path);
}
</script>

<template>
  <div
    v-if="open"
    data-testid="explorer-duplicates-panel"
    class="absolute right-0 top-0 bottom-0 w-80 max-w-[85%] z-20 flex flex-col bg-base-100 border-l border-hairline shadow-2xl"
  >
    <div class="flex items-center justify-between px-3 py-2.5 border-b border-hairline shrink-0">
      <h3 class="text-xs font-semibold text-base-content flex items-center gap-2">
        <Copy :size="14" class="text-primary-text" /> {{ $t('explorer.duplicates') }}
      </h3>
      <div class="flex gap-1">
        <button
          type="button"
          data-testid="explorer-duplicates-mode-identical"
          class="rounded-field px-2 py-1 text-2xs"
          :class="
            mode === 'identical'
              ? 'bg-primary/15 text-primary-text'
              : 'text-base-content/60 hover:bg-base-content/10'
          "
          @click="setMode('identical')"
        >
          {{ $t('explorer.duplicatesIdentical') }}
        </button>
        <button
          type="button"
          data-testid="explorer-duplicates-mode-similar"
          class="rounded-field px-2 py-1 text-2xs"
          :class="
            mode === 'similar'
              ? 'bg-primary/15 text-primary-text'
              : 'text-base-content/60 hover:bg-base-content/10'
          "
          @click="setMode('similar')"
        >
          {{ $t('explorer.duplicatesSimilar') }}
        </button>
      </div>

      <button
        type="button"
        data-testid="explorer-duplicates-close"
        class="fx-noise p-1 fx-depth rounded-field text-base-content/50 hover:text-base-content hover:bg-base-content/10 transition-colors"
        :aria-label="$t('common.close')"
        @click="emit('update:open', false)"
      >
        <X :size="14" />
      </button>
    </div>

    <div
      v-if="dupLoading"
      class="flex flex-col items-center justify-center py-10 text-base-content/50 gap-2"
    >
      <Loader :size="48" />
      <p class="text-xs">{{ $t('explorer.duplicatesScanning') }}</p>
    </div>

    <div
      v-else-if="dupGroups.length === 0"
      class="flex flex-col items-center justify-center py-10 text-base-content/50 gap-2"
    >
      <Check :size="24" class="opacity-40" />
      <p class="text-xs">{{ $t('explorer.duplicatesNone') }}</p>
    </div>

    <div v-else class="flex-1 overflow-y-auto p-2 space-y-2">
      <p class="text-2xs text-base-content/70 px-1">
        {{ $t('explorer.duplicatesFound', { n: dupGroups.length }) }}
      </p>
      <div
        v-for="group in dupGroups"
        :key="group.original"
        data-testid="explorer-duplicate-group"
        :data-original="group.original"
        class="rounded-field border border-hairline overflow-hidden"
      >
        <div
          v-activate
          class="flex items-center gap-2 px-2.5 py-1.5 bg-base-100 border-b border-hairline cursor-pointer hover:bg-base-content/10 transition-colors"
          @click="revealDupFile(group.original)"
        >
          <FileText :size="13" class="text-primary-text shrink-0" />
          <span class="text-xs font-medium text-base-content truncate flex-1">{{
            basenameOf(group.original)
          }}</span>
          <span
            class="text-2xs px-1.5 py-0.5 rounded-field bg-primary/15 text-primary-text font-semibold shrink-0"
            >{{ $t('explorer.duplicatesOriginal') }}</span
          >
        </div>
        <div class="py-1">
          <div
            v-for="(dup, di) in group.duplicates"
            :key="dup"
            v-activate
            class="flex items-center gap-2 px-2.5 py-1.5 hover:bg-base-content/10 transition-colors cursor-pointer"
            @click="revealDupFile(dup)"
          >
            <input
              type="checkbox"
              data-testid="explorer-duplicate-check"
              class="accent-primary shrink-0"
              :checked="dupSelected.has(dup)"
              :aria-label="dup"
              @click.stop="toggleDupSelection(dup)"
            />
            <span class="text-xs text-base-content truncate flex-1">{{ dupName(group, di) }}</span>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="undoIds.length > 0"
      data-testid="explorer-duplicates-undo-bar"
      class="flex items-center gap-2 border-t border-hairline px-3 py-2 text-2xs shrink-0"
    >
      <span class="min-w-0 flex-1 truncate text-base-content/60">
        {{ $t('quarantine.moved', { n: undoIds.length }) }}
      </span>
      <button
        type="button"
        data-testid="explorer-duplicates-undo"
        class="flex shrink-0 items-center gap-1 rounded-field border border-hairline px-2 py-1 hover:bg-base-content/10"
        @click="undoQuarantine"
      >
        <RotateCcw :size="12" /> {{ $t('quarantine.undo') }}
      </button>
    </div>

    <div
      v-if="dupGroups.length > 0"
      class="flex items-center gap-2 px-3 py-2.5 border-t border-hairline shrink-0"
    >
      <button
        type="button"
        data-testid="explorer-duplicates-select-all"
        class="fx-noise flex-1 px-2 py-1.5 fx-depth rounded-field text-2xs text-base-content/70 hover:text-base-content hover:bg-base-content/10 transition-colors"
        @click="selectAllDuplicates"
      >
        {{ $t('explorer.duplicatesSelectAll') }}
      </button>
      <button
        type="button"
        data-testid="explorer-duplicates-delete"
        class="fx-noise flex-1 px-2 py-1.5 fx-depth rounded-field text-2xs bg-error/15 text-error hover:bg-error/25 transition-colors flex items-center justify-center gap-1 disabled:opacity-40 disabled:pointer-events-none"
        :disabled="dupSelected.size === 0"
        @click="deleteSelectedDuplicates"
      >
        <Trash2 :size="12" /> {{ $t('explorer.duplicatesDelete', { n: dupSelected.size }) }}
      </button>
    </div>
  </div>
</template>
