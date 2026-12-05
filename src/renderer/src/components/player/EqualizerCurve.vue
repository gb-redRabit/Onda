<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { freqToRatio } from '@renderer/utils/eqCurve';
import type { EqBand, EqBandType } from '@renderer/utils/constants/audio';
import {
  EQ_CURVE as CURVE,
  EQ_GRID_DBS as GRID_DBS,
  EQ_GRID_FREQS as GRID_FREQS,
  bandX,
  bandY,
  dbToY,
  markerRadius
} from '@renderer/utils/eqGeometry';

const props = defineProps<{
  bands: EqBand[];
  bandTypes: EqBandType[];
  color: (index: number) => string;
  typeLabel: (type: EqBandType) => string;
  preamp: number;
  curvePath: string;
  zeroLineY: number;
  spectrumPath: string;
  hoverBand: number | null;
  draggingBand: number | null;
  menuBand: number | null;
  menuBelow: boolean;
}>();

const emit = defineEmits<{
  ready: [element: HTMLElement | null];
  'curve-dblclick': [event: MouseEvent];
  'marker-down': [index: number, event: PointerEvent];
  'marker-move': [event: PointerEvent];
  'marker-up': [];
  'marker-dblclick': [index: number];
  'marker-context': [event: MouseEvent, index: number];
  hover: [index: number | null];
  'set-type': [index: number, type: EqBandType];
  remove: [index: number];
}>();

const root = ref<HTMLElement | null>(null);
onMounted(() => emit('ready', root.value));
onUnmounted(() => emit('ready', null));

const menuBandData = computed(() =>
  props.menuBand === null ? null : (props.bands[props.menuBand] ?? null)
);
const menuStyle = computed(() => {
  const band = menuBandData.value;
  if (!band) return {};
  return {
    left: bandX(band.frequency) + '%',
    top: bandY(band.gain + props.preamp) + '%',
    transform: props.menuBelow ? 'translate(-50%, 14px)' : 'translate(-50%, calc(-100% - 14px))'
  };
});

function selectType(type: EqBandType): void {
  if (props.menuBand !== null) emit('set-type', props.menuBand, type);
}

function removeMenuBand(): void {
  if (props.menuBand !== null) emit('remove', props.menuBand);
}
</script>

<template>
  <div
    ref="root"
    class="relative z-30 rounded-field border border-hairline bg-base-200/(--glass-alpha) mb-3"
    data-testid="eq-curve"
    @dblclick="$emit('curve-dblclick', $event)"
  >
    <svg
      :viewBox="`0 0 ${CURVE.width} ${CURVE.height}`"
      preserveAspectRatio="none"
      class="w-full h-32 block"
      aria-hidden="true"
    >
      <!-- siatka dB -->
      <line
        v-for="db in GRID_DBS"
        :key="'d' + db"
        x1="0"
        :y1="dbToY(db)"
        :x2="CURVE.width"
        :y2="dbToY(db)"
        class="stroke-base-content/10"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      />
      <!-- siatka częstotliwości -->
      <line
        v-for="f in GRID_FREQS"
        :key="'f' + f"
        :x1="(freqToRatio(f, CURVE.minFreq, CURVE.maxFreq) * CURVE.width).toFixed(1)"
        y1="0"
        :x2="(freqToRatio(f, CURVE.minFreq, CURVE.maxFreq) * CURVE.width).toFixed(1)"
        :y2="CURVE.height"
        class="stroke-base-content/10"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      />
      <line
        x1="0"
        :y1="zeroLineY"
        :x2="CURVE.width"
        :y2="zeroLineY"
        class="stroke-base-content/25"
        stroke-width="1"
        stroke-dasharray="3 3"
        vector-effect="non-scaling-stroke"
      />
      <path v-if="spectrumPath" :d="spectrumPath" class="fill-base-content/10" stroke="none" />
      <path
        :d="curvePath"
        fill="none"
        class="stroke-primary-text"
        stroke-width="2"
        vector-effect="non-scaling-stroke"
      />
    </svg>

    <!-- etykiety siatki -->
    <span class="absolute left-1 top-0.5 text-3xs text-base-content/55">+18</span>
    <span class="absolute left-1 bottom-0.5 text-3xs text-base-content/55">-18</span>
    <span
      v-for="f in GRID_FREQS"
      :key="'lf' + f"
      class="absolute bottom-0.5 text-3xs text-base-content/55 -translate-x-1/2"
      :style="{ left: freqToRatio(f, CURVE.minFreq, CURVE.maxFreq) * 100 + '%' }"
      >{{ f >= 1000 ? f / 1000 + 'k' : f }}</span
    >

    <!-- kropki pasm -->
    <button
      v-for="(band, i) in bands"
      :key="'m' + i"
      type="button"
      class="absolute w-5 h-5 flex items-center justify-center text-3xs font-bold text-base-100 shadow cursor-grab active:cursor-grabbing"
      :style="{
        left: bandX(band.frequency) + '%',
        top: bandY(band.gain + preamp) + '%',
        backgroundColor: color(i),
        borderRadius: markerRadius(band.type),
        opacity: band.enabled === false ? 0.35 : 1,
        transform: `translate(-50%, -50%) scale(${hoverBand === i || draggingBand === i ? 1.3 : 1})`,
        zIndex: hoverBand === i || draggingBand === i ? 5 : 1
      }"
      :title="typeLabel(band.type)"
      :aria-label="`${$t('equalizer.band')} ${i + 1} — ${typeLabel(band.type)}`"
      @pointerdown="$emit('marker-down', i, $event)"
      @pointermove="$emit('marker-move', $event)"
      @pointerup="$emit('marker-up')"
      @pointercancel="$emit('marker-up')"
      @dblclick.stop="$emit('marker-dblclick', i)"
      @contextmenu="$emit('marker-context', $event, i)"
      @mouseenter="$emit('hover', i)"
      @mouseleave="$emit('hover', null)"
    >
      {{ i + 1 }}
    </button>

    <!-- menu kontekstowe kropki -->
    <div
      v-if="menuBandData"
      class="absolute z-50 w-36 p-1 rounded-field border border-hairline bg-base-100 fx-depth text-2xs"
      :style="menuStyle"
      @click.stop
    >
      <button
        v-for="tp in bandTypes"
        :key="tp"
        type="button"
        class="w-full text-left px-2 py-1 rounded-field hover:bg-base-content/10 transition-colors"
        :class="{ 'text-primary-text': menuBandData.type === tp }"
        @click="selectType(tp)"
      >
        {{ typeLabel(tp) }}
      </button>
      <div class="my-0.5 border-t border-hairline" />
      <button
        type="button"
        class="w-full text-left px-2 py-1 rounded-field text-error hover:bg-base-content/10 transition-colors"
        :disabled="bands.length <= 1"
        @click="removeMenuBand"
      >
        {{ $t('equalizer.removeBand') }}
      </button>
    </div>
  </div>
</template>
