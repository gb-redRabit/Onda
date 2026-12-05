<script setup lang="ts">
defineProps<{
  preamp: number;
  delayMs: number;
}>();

defineEmits<{
  preamp: [value: number];
  delay: [value: number];
}>();
</script>

<template>
  <div class="flex items-center gap-2 mb-3">
    <span class="text-2xs text-base-content/50 shrink-0">{{ $t('equalizer.preamp') }}</span>
    <input
      type="range"
      min="-12"
      max="12"
      step="1"
      :value="preamp"
      data-testid="eq-preamp"
      :aria-label="$t('equalizer.preamp')"
      class="flex-1 h-1 cursor-pointer accent-primary"
      @input="$emit('preamp', Number(($event.target as HTMLInputElement).value))"
    />
    <span class="w-14 text-right text-2xs font-mono tabular-nums text-base-content/70"
      >{{ preamp > 0 ? '+' : '' }}{{ preamp }} {{ $t('equalizer.db') }}</span
    >
  </div>

  <div class="flex items-center gap-2 mb-3">
    <span class="text-2xs text-base-content/50 shrink-0">{{ $t('equalizer.audioDelay') }}</span>
    <input
      type="range"
      min="0"
      max="500"
      step="10"
      :value="delayMs"
      data-testid="eq-audio-delay"
      :aria-label="$t('equalizer.audioDelay')"
      class="flex-1 h-1 cursor-pointer accent-primary"
      @input="$emit('delay', Number(($event.target as HTMLInputElement).value))"
    />
    <span class="w-14 text-right text-2xs font-mono tabular-nums text-base-content/70"
      >{{ delayMs }} {{ $t('equalizer.ms') }}</span
    >
  </div>
</template>
