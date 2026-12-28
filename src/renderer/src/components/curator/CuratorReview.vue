<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Check, Clock, Pause, Play, ShieldCheck, Trash2 } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { useCuratorStore } from '@renderer/stores/curator';
import { usePlayerStore } from '@renderer/stores/player';
import CuratorCard from './CuratorCard.vue';
import type { CuratorKeepKind } from '@shared/types/curator';
import { parentFolderOf } from '@shared/curatorKeep';

const { t } = useI18n();
const store = useCuratorStore();
const player = usePlayerStore();

const dragX = ref(0);
const dragY = ref(0);
const dragging = ref(false);
let startX = 0;
let startY = 0;
let permanentConfirmed = false;

const threshold = 120;

const cardStyle = computed(() => ({
  transform: `translate(${dragX.value}px, ${dragY.value}px) rotate(${dragX.value / 24}deg)`,
  transition: dragging.value ? 'none' : 'transform 180ms ease-out'
}));

const current = computed(() => store.current);
const analysis = computed(() => store.analysisFor(current.value?.path));
const duplicate = computed(() => store.isDuplicate(current.value?.path));
const blurred = computed(() => store.isBlurred(current.value?.path));
const progressLabel = computed(() =>
  t('curator.progress', {
    current: Math.min(store.index + 1, store.files.length),
    total: store.files.length
  })
);
const albumName = computed(() => current.value?.metadata?.album?.trim() ?? '');
const artistName = computed(() => current.value?.metadata?.artist?.trim() ?? '');
const folderPath = computed(() => parentFolderOf(current.value?.path ?? ''));
const deleteLabel = computed(() =>
  store.permanent ? t('curator.deletePermanent') : t('curator.deleteTrash')
);

watch(
  () => [store.phase, current.value?.path, current.value?.type] as const,
  ([phase]) => {
    const file = current.value;
    if (phase !== 'review' || file?.type !== 'audio') return;
    player.setTrack(file);
    player.play();
  },
  { immediate: true }
);

function onPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return;
  dragging.value = true;
  startX = e.clientX;
  startY = e.clientY;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}

function onPointerMove(e: PointerEvent): void {
  if (!dragging.value) return;
  dragX.value = e.clientX - startX;
  dragY.value = e.clientY - startY;
}

async function removeCurrent(): Promise<void> {
  if (store.permanent && !permanentConfirmed) {
    if (!window.confirm(t('curator.deleteConfirmPermanent'))) return;
    permanentConfirmed = true;
  }
  await store.remove();
  dragX.value = 0;
  dragY.value = 0;
}

function keepCurrent(): void {
  store.keep();
  dragX.value = 0;
  dragY.value = 0;
}

async function keepPermanently(kind: CuratorKeepKind = 'path', value?: string): Promise<void> {
  await store.keepPermanently(kind, value);
  dragX.value = 0;
  dragY.value = 0;
}

function deferCurrent(): void {
  store.defer();
  dragX.value = 0;
  dragY.value = 0;
}

async function onPointerUp(): Promise<void> {
  if (!dragging.value) return;
  dragging.value = false;
  const distanceX = dragX.value;
  const distanceY = dragY.value;
  if (Math.abs(distanceY) > Math.abs(distanceX) && distanceY <= -threshold) deferCurrent();
  else if (distanceX <= -threshold) await removeCurrent();
  else if (distanceX >= threshold) keepCurrent();
  dragX.value = 0;
  dragY.value = 0;
}

function onKeydown(e: KeyboardEvent): void {
  const target = e.target instanceof HTMLElement ? e.target : null;
  if (target?.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
  if (e.key === 'ArrowLeft' || e.key === 'Delete') {
    e.preventDefault();
    void removeCurrent();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    deferCurrent();
  } else if (e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    keepCurrent();
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  if (player.currentTrack?.path === current.value?.path) player.pause();
});
</script>

<template>
  <div class="mx-auto flex h-full w-full max-w-6xl flex-col gap-4 overflow-hidden p-4">
    <div class="flex flex-wrap items-center gap-3">
      <div class="min-w-0 flex-1">
        <div class="mb-1 flex items-center justify-between text-xs text-base-content/55">
          <span>{{ progressLabel }}</span>
          <span>
            {{ t('curator.kept') }}: {{ store.keptCount }} · {{ t('curator.deleted') }}:
            {{ store.deleted.length }} · {{ t('curator.later') }}: {{ store.later.length }}
          </span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-full bg-base-200">
          <div
            class="h-full rounded-full bg-primary transition-[width] duration-200"
            :style="{ width: `${store.progress}%` }"
          />
        </div>
      </div>
    </div>

    <div
      v-if="current"
      class="min-h-0 flex-1 select-none touch-none overflow-hidden"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <div
        class="mx-auto h-full w-full"
        :class="store.category === 'image' ? 'max-w-5xl max-h-[84vh]' : 'max-w-2xl max-h-[70vh]'"
        :style="cardStyle"
      >
        <CuratorCard
          :file="current"
          :analysis="analysis"
          :duplicate="duplicate"
          :blurred="blurred"
        />
      </div>
    </div>

    <div v-if="store.error" class="text-center text-xs text-error">
      {{ t('curator.deleteFailed') }}
    </div>

    <div class="flex flex-wrap items-center justify-center gap-3">
      <button
        v-if="store.category === 'music'"
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field border border-hairline px-5 py-2.5 text-sm font-semibold text-base-content/75 transition-colors hover:bg-base-content/10"
        @click="player.togglePlay()"
      >
        <Pause v-if="player.isPlaying" :size="16" />
        <Play v-else :size="16" />
        {{ player.isPlaying ? t('curator.pause') : t('curator.play') }}
      </button>
      <button
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field border border-error/40 bg-error/10 px-5 py-2.5 text-sm font-semibold text-error transition-colors hover:bg-error/20"
        @click="removeCurrent"
      >
        <Trash2 :size="16" />
        {{ deleteLabel }}
      </button>
      <button
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field border border-warning/40 bg-warning/10 px-5 py-2.5 text-sm font-semibold text-warning transition-colors hover:bg-warning/20"
        @click="deferCurrent"
      >
        <Clock :size="16" />
        {{ t('curator.defer') }}
      </button>
      <button
        type="button"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field border border-success/40 bg-success/10 px-5 py-2.5 text-sm font-semibold text-success transition-colors hover:bg-success/20"
        @click="keepCurrent"
      >
        <Check :size="16" />
        {{ t('curator.keep') }}
      </button>
      <button
        type="button"
        data-testid="curator-keep-permanent"
        class="fx-noise fx-depth flex items-center gap-2 rounded-field border border-success/40 bg-success/10 px-5 py-2.5 text-sm font-semibold text-success transition-colors hover:bg-success/20"
        @click="keepPermanently('path')"
      >
        <ShieldCheck :size="16" />
        {{ t('curator.keepPermanently') }}
      </button>
    </div>

    <div
      v-if="albumName || artistName || folderPath"
      class="flex flex-wrap items-center justify-center gap-2"
    >
      <button
        v-if="albumName"
        type="button"
        data-testid="curator-keep-album"
        class="rounded-field border border-hairline px-3 py-1.5 text-2xs text-base-content/70 hover:bg-base-content/10"
        @click="keepPermanently('album', albumName)"
      >
        {{ t('curator.keepAlbum') }}
      </button>
      <button
        v-if="artistName"
        type="button"
        data-testid="curator-keep-artist"
        class="rounded-field border border-hairline px-3 py-1.5 text-2xs text-base-content/70 hover:bg-base-content/10"
        @click="keepPermanently('artist', artistName)"
      >
        {{ t('curator.keepArtist') }}
      </button>
      <button
        v-if="folderPath"
        type="button"
        data-testid="curator-keep-folder"
        class="rounded-field border border-hairline px-3 py-1.5 text-2xs text-base-content/70 hover:bg-base-content/10"
        @click="keepPermanently('folder', folderPath)"
      >
        {{ t('curator.keepFolder') }}
      </button>
    </div>

    <p class="text-center text-2xs text-base-content/45">
      {{ t('curator.deleteHint') }} · {{ t('curator.keyboardHint') }}
    </p>
  </div>
</template>
