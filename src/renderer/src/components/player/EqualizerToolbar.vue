<script setup lang="ts">
import {
  Combine,
  Magnet,
  Moon,
  Palette,
  Plus,
  Power,
  RotateCcw,
  SlidersHorizontal
} from '@lucide/vue';

defineProps<{
  enabled: boolean;
  mono: boolean;
  night: boolean;
  snap: boolean;
  multicolor: boolean;
  showControls: boolean;
  canAddBand: boolean;
}>();

defineEmits<{
  'toggle-enabled': [];
  'toggle-mono': [];
  'toggle-night': [];
  'toggle-snap': [];
  'toggle-multicolor': [];
  'add-band': [];
  'toggle-controls': [];
  reset: [];
}>();
</script>

<template>
  <div class="flex items-center justify-between mb-3">
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
        :class="enabled ? 'text-primary-text' : 'text-base-content/55'"
        data-testid="eq-power"
        :title="enabled ? $t('equalizer.disable') : $t('equalizer.enable')"
        :aria-label="enabled ? $t('equalizer.disable') : $t('equalizer.enable')"
        :aria-pressed="enabled"
        @click="$emit('toggle-enabled')"
      >
        <Power :size="14" />
      </button>
      <h3 class="text-sm font-semibold">{{ $t('equalizer.title') }}</h3>
    </div>
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
        :class="mono ? 'text-primary-text' : 'text-base-content/50'"
        data-testid="eq-mono"
        :title="$t('equalizer.mono')"
        :aria-label="$t('equalizer.mono')"
        :aria-pressed="mono"
        @click="$emit('toggle-mono')"
      >
        <Combine :size="14" />
      </button>
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
        :class="night ? 'text-primary-text' : 'text-base-content/50'"
        data-testid="eq-night"
        :title="$t('player.nightMode')"
        :aria-label="$t('player.nightMode')"
        :aria-pressed="night"
        @click="$emit('toggle-night')"
      >
        <Moon :size="14" />
      </button>
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
        :class="snap ? 'text-primary-text' : 'text-base-content/50'"
        data-testid="eq-snap"
        :title="$t('equalizer.snap')"
        :aria-label="$t('equalizer.snap')"
        :aria-pressed="snap"
        @click="$emit('toggle-snap')"
      >
        <Magnet :size="14" />
      </button>
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
        :class="multicolor ? 'text-primary-text' : 'text-base-content/50'"
        data-testid="eq-multicolor"
        :title="$t('equalizer.multicolor')"
        :aria-label="$t('equalizer.multicolor')"
        :aria-pressed="multicolor"
        @click="$emit('toggle-multicolor')"
      >
        <Palette :size="14" />
      </button>
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field text-base-content/50 hover:bg-base-content/10 hover:text-base-content transition-colors disabled:opacity-30"
        data-testid="eq-add-band"
        :title="$t('equalizer.addBand')"
        :aria-label="$t('equalizer.addBand')"
        :disabled="!canAddBand"
        @click="$emit('add-band')"
      >
        <Plus :size="14" />
      </button>
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field transition-colors"
        :class="showControls ? 'text-primary-text' : 'text-base-content/50'"
        data-testid="eq-toggle-controls"
        :title="showControls ? $t('equalizer.hideControls') : $t('equalizer.showControls')"
        :aria-label="showControls ? $t('equalizer.hideControls') : $t('equalizer.showControls')"
        @click="$emit('toggle-controls')"
      >
        <SlidersHorizontal :size="14" />
      </button>
      <button
        type="button"
        class="fx-noise p-1.5 fx-depth rounded-field text-base-content/50 hover:bg-base-content/10 hover:text-base-content transition-colors"
        :title="$t('equalizer.reset')"
        :aria-label="$t('equalizer.reset')"
        @click="$emit('reset')"
      >
        <RotateCcw :size="14" />
      </button>
    </div>
  </div>
</template>
