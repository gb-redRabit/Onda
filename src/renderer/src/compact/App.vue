<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import {
  AlertCircle,
  AppWindow,
  Disc3,
  ListMusic,
  Music2,
  Pause,
  Pin,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X
} from '@lucide/vue';
import { useCoreSync } from '@renderer/composables/useCoreSync';
import { useMediaSession } from '@renderer/composables/useMediaSession';
import { useSessionPersistence } from '@renderer/composables/useSessionPersistence';
import { useAudioPlayer } from '@renderer/composables/useAudioPlayer';
import { useAudioPiP } from '@renderer/composables/useAudioPiP';
import { useCompactSeek } from '@renderer/composables/useCompactSeek';
import { useCompactShortcuts } from '@renderer/composables/useCompactShortcuts';
import { useCompactViewModel } from '@renderer/composables/useCompactViewModel';
import { useCompactLifecycle } from '@renderer/composables/useCompactLifecycle';
import { registerMediaIpcEvents } from '@renderer/composables/appIpc/registerMediaIpcEvents';
import { usePlayerStore } from '@renderer/stores/player';
import { useSettingsStore } from '@renderer/stores/settings';
import MediaCover from '@renderer/components/MediaCover.vue';
import Slider from '@renderer/components/ui/Slider.vue';
import CompactTracks from './CompactTracks.vue';
import CompactQueue from './CompactQueue.vue';
import CompactAlbums from './CompactAlbums.vue';

const { t } = useI18n();
useCoreSync();
const mediaSession = useMediaSession();
useSessionPersistence();
const player = usePlayerStore();
const settings = useSettingsStore();
const { appearance } = storeToRefs(settings);
const removeMediaIpcEvents = registerMediaIpcEvents(player);
const audio = useAudioPlayer();
const audioPip = useAudioPiP({ prewarm: false });
audioPip.dock.value = settings.appearance.audioPipDock;
audioPip.setAutoShow(settings.appearance.audioPipAutoShow);

const tracksRef = ref<InstanceType<typeof CompactTracks> | null>(null);

const {
  tab,
  setTab,
  onTabKeydown,
  current,
  title,
  artist,
  duration,
  progress,
  formatTime,
  setVolume,
  hideToTray,
  openMainWindow,
  repeatLabel,
  queueCount,
  queueBadge,
  playbackError,
  dismissError
} = useCompactViewModel({ t, player, audio });

const {
  seekEl,
  seeking,
  seekBy,
  onSeekPointerDown,
  onSeekPointerMove,
  onSeekPointerUp,
  onSeekPointerCancel
} = useCompactSeek({ audio, duration });

// Referencja szablonu (`ref="seekEl"`) nie jest liczona przez vue-tsc jako u?ycie.
void seekEl;

const { onKeydown } = useCompactShortcuts({
  tab,
  tracksRef,
  player,
  seekBy,
  hideToTray
});

const { pinned, togglePin } = useCompactLifecycle({
  settings,
  appearance,
  audio,
  audioPip,
  mediaSession,
  removeMediaIpcEvents,
  onKeydown
});
</script>

<template>
  <div class="compact-root" data-testid="compact-root">
    <header
      class="compact-titlebar flex items-center gap-2 px-3 h-9 shrink-0 border-b border-hairline/60"
    >
      <span
        class="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-base-content/80"
      >
        <span class="w-1.5 h-1.5 rounded-full bg-primary" />
        {{ $t('compact.appName') }}
      </span>
      <span class="text-3xs text-base-content/40 truncate hidden min-[400px]:inline">{{
        $t('compact.focusMode')
      }}</span>
      <span class="flex-1" />
      <button
        type="button"
        class="grid place-items-center w-6 h-6 rounded-field text-base-content/60 hover:text-base-content hover:bg-base-content/10"
        :class="pinned ? 'text-primary-text' : ''"
        :title="pinned ? $t('compact.unpin') : $t('compact.pin')"
        :aria-label="pinned ? $t('compact.unpin') : $t('compact.pin')"
        data-testid="compact-pin"
        @click="togglePin"
      >
        <Pin :size="13" />
      </button>
      <button
        type="button"
        class="grid place-items-center w-6 h-6 rounded-field text-base-content/60 hover:text-base-content hover:bg-base-content/10"
        :title="$t('compact.fullWindow')"
        :aria-label="$t('compact.fullWindow')"
        data-testid="compact-expand"
        @click="openMainWindow"
      >
        <AppWindow :size="13" />
      </button>
      <button
        type="button"
        class="grid place-items-center w-6 h-6 rounded-field text-base-content/60 hover:text-error hover:bg-error/10"
        :title="$t('compact.hideToTray')"
        :aria-label="$t('compact.hideToTray')"
        data-testid="compact-close"
        @click="hideToTray"
      >
        <X :size="14" />
      </button>
    </header>

    <div
      v-if="playbackError"
      class="mx-3 mt-2 flex items-center gap-2 px-2.5 py-2 rounded-field border border-error/40 bg-error/10 text-2xs text-error"
      role="alert"
      data-testid="compact-playback-error"
    >
      <AlertCircle :size="14" class="shrink-0" />
      <span class="min-w-0 flex-1">{{ playbackError }}</span>
      <button
        type="button"
        class="grid place-items-center w-5 h-5 rounded-field hover:bg-error/10 shrink-0"
        :title="$t('compact.dismiss')"
        :aria-label="$t('compact.dismiss')"
        @click="dismissError"
      >
        <X :size="12" />
      </button>
    </div>

    <section class="px-3 pt-3 pb-2 shrink-0">
      <div class="flex items-center gap-3">
        <div
          class="w-16 h-16 rounded-box overflow-hidden bg-base-300 shrink-0"
          data-testid="compact-cover"
        >
          <MediaCover :path="current?.path" :size="64" autoplay />
        </div>
        <div class="min-w-0 flex-1">
          <h1 class="text-sm font-semibold truncate" data-testid="compact-title" aria-live="polite">
            {{ title }}
          </h1>
          <p class="text-2xs text-base-content/55 truncate mt-0.5">{{ artist || '—' }}</p>
          <div class="flex items-center gap-1.5 mt-1.5 text-3xs text-base-content/45">
            <span>{{ formatTime(audio.currentTime.value) }}</span>
            <span>·</span>
            <span>{{ formatTime(duration) }}</span>
            <span v-if="player.repeat !== 'none'" class="ml-1 text-primary-text">
              {{ repeatLabel }}
            </span>
            <span v-if="player.shuffle" class="text-primary-text">{{
              $t('compact.shuffleOn')
            }}</span>
          </div>
        </div>
      </div>

      <div
        ref="seekEl"
        class="group relative h-1.5 mt-3 rounded-full bg-base-300 cursor-pointer touch-none before:absolute before:-inset-y-2 before:inset-x-0 before:content-[''] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
        :class="{ 'cursor-grabbing': seeking }"
        role="slider"
        tabindex="0"
        :aria-label="$t('compact.seek')"
        :aria-valuemin="0"
        :aria-valuemax="Math.round(duration)"
        :aria-valuenow="Math.round(audio.currentTime.value)"
        data-testid="compact-progress"
        @pointerdown="onSeekPointerDown"
        @pointermove="onSeekPointerMove"
        @pointerup="onSeekPointerUp"
        @pointercancel="onSeekPointerCancel"
        @keydown.left.prevent="seekBy(-5)"
        @keydown.right.prevent="seekBy(5)"
      >
        <div class="h-full rounded-full bg-primary" :style="{ width: `${progress * 100}%` }" />
      </div>

      <div class="flex items-center gap-1.5 mt-3">
        <button
          type="button"
          class="grid place-items-center w-8 h-8 rounded-field text-base-content/65 hover:text-base-content hover:bg-base-content/10"
          :class="player.shuffle ? 'text-primary-text' : ''"
          :title="$t('compact.shuffle')"
          :aria-label="$t('compact.shuffle')"
          :aria-pressed="player.shuffle"
          data-testid="compact-shuffle"
          @click="player.toggleShuffle()"
        >
          <Shuffle :size="14" />
        </button>
        <button
          type="button"
          class="grid place-items-center w-8 h-8 rounded-field text-base-content/70 hover:text-base-content hover:bg-base-content/10"
          :title="$t('compact.previous')"
          :aria-label="$t('compact.previous')"
          data-testid="compact-prev"
          @click="player.prevTrack()"
        >
          <SkipBack :size="15" />
        </button>
        <button
          type="button"
          class="grid place-items-center w-10 h-10 rounded-full bg-primary text-primary-content hover:brightness-110 transition"
          :title="player.isPlaying ? $t('compact.pause') : $t('compact.play')"
          :aria-label="player.isPlaying ? $t('compact.pause') : $t('compact.play')"
          :data-playing="player.isPlaying ? 'true' : 'false'"
          data-testid="compact-play"
          @click="player.togglePlay()"
        >
          <Pause v-if="player.isPlaying" :size="17" />
          <Play v-else :size="17" class="translate-x-[1px]" />
        </button>
        <button
          type="button"
          class="grid place-items-center w-8 h-8 rounded-field text-base-content/70 hover:text-base-content hover:bg-base-content/10"
          :title="$t('compact.next')"
          :aria-label="$t('compact.next')"
          data-testid="compact-next"
          @click="player.nextTrack()"
        >
          <SkipForward :size="15" />
        </button>
        <button
          type="button"
          class="grid place-items-center w-8 h-8 rounded-field text-base-content/65 hover:text-base-content hover:bg-base-content/10"
          :class="player.repeat !== 'none' ? 'text-primary-text' : ''"
          :title="repeatLabel"
          :aria-label="repeatLabel"
          :aria-pressed="player.repeat !== 'none'"
          data-testid="compact-repeat"
          @click="player.cycleRepeat()"
        >
          <Repeat1 v-if="player.repeat === 'one'" :size="14" />
          <Repeat v-else :size="14" />
        </button>
        <span class="flex-1" />
        <button
          type="button"
          class="grid place-items-center w-6 h-6 rounded-field text-base-content/45 hover:text-base-content hover:bg-base-content/10 shrink-0"
          :title="player.isMuted ? $t('compact.unmute') : $t('compact.mute')"
          :aria-label="player.isMuted ? $t('compact.unmute') : $t('compact.mute')"
          :aria-pressed="player.isMuted"
          data-testid="compact-mute"
          @click="player.toggleMute()"
        >
          <VolumeX v-if="player.isMuted" :size="14" />
          <Volume2 v-else :size="14" />
        </button>
        <Slider
          :model-value="player.volume"
          class="w-20"
          data-testid="compact-volume"
          :label="$t('compact.volume')"
          :min="0"
          :max="1"
          :step="0.01"
          :value-text="`${Math.round(player.volume * 100)}%`"
          @update:model-value="setVolume"
        />
      </div>
    </section>

    <nav
      class="flex items-center gap-1 px-2 pb-1 shrink-0 border-b border-hairline/60"
      role="tablist"
      :aria-label="$t('compact.tabs')"
    >
      <button
        v-for="(item, index) in [
          { id: 'tracks', label: $t('compact.tracks'), icon: Music2 },
          { id: 'queue', label: $t('compact.queue'), icon: ListMusic },
          { id: 'albums', label: $t('compact.albums'), icon: Disc3 }
        ]"
        :id="`compact-tab-${item.id}`"
        :key="item.id"
        type="button"
        class="compact-tab flex items-center gap-1.5 px-2.5 h-8 rounded-field text-xs transition-colors"
        :class="
          tab === item.id
            ? 'bg-primary/15 text-primary-text font-medium'
            : 'text-base-content/60 hover:text-base-content hover:bg-base-content/5'
        "
        role="tab"
        :aria-selected="tab === item.id"
        aria-controls="compact-panel"
        :tabindex="tab === item.id ? 0 : -1"
        :data-testid="`compact-tab-${item.id}`"
        @click="setTab(item.id)"
        @keydown="onTabKeydown($event, index)"
      >
        <component :is="item.icon" :size="13" />
        {{ item.label }}
        <span
          v-if="item.id === 'queue' && queueCount"
          class="min-w-4 h-4 px-1 grid place-items-center rounded-full bg-base-content/10 text-4xs tabular-nums"
          data-testid="compact-queue-count"
        >
          {{ queueBadge }}
        </span>
      </button>
    </nav>

    <main
      id="compact-panel"
      class="flex-1 min-h-0"
      role="tabpanel"
      :aria-labelledby="`compact-tab-${tab}`"
      tabindex="0"
    >
      <CompactTracks v-if="tab === 'tracks'" ref="tracksRef" />
      <CompactQueue v-else-if="tab === 'queue'" />
      <CompactAlbums v-else />
    </main>
  </div>
</template>
