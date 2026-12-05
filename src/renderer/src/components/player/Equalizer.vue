<script setup lang="ts">
import { ref } from 'vue';
import { EQUALIZER_PRESETS } from '@renderer/utils/constants/audio';
import EqBandRow from './EqBandRow.vue';
import EqualizerToolbar from './EqualizerToolbar.vue';
import EqualizerSliders from './EqualizerSliders.vue';
import EqualizerPresets from './EqualizerPresets.vue';
import EqualizerCurve from './EqualizerCurve.vue';
import ExplorerPromptDialog from '@renderer/components/explorer/ExplorerPromptDialog.vue';
import { useEqualizerPanel } from '@renderer/composables/useEqualizerPanel';

// Refy DOM wiązane przez `ref="panel"` / `ref="curveEl"` w szablonie —
// composable dostaje je gotowe i używa w onClickOutside / timeFromEvent.
const panel = ref<HTMLElement | null>(null);
const curveEl = ref<HTMLElement | null>(null);

// Szablon korzysta z tych samych nazw co wcześniej — logika jest w composable.
const {
  showControls,
  menuBand,
  fx,
  audio,
  prompt,
  bandTypes,
  limits,
  presetLabels,
  bands,
  color,
  solo,
  toggleSolo,
  userPresets,
  activePreset,
  curvePath,
  zeroLineY,
  spectrumPath,
  draggingBand,
  hoverBand,
  menuBelow,
  onCurveDown,
  onCurveMove,
  onCurveUp,
  onCurveDblClick,
  onMarkerDblClick,
  onMarkerContext,
  selectPreset,
  setType,
  patchBand,
  addBand,
  removeBand,
  typeLabel,
  naming,
  presetName,
  canSavePreset,
  savePreset,
  confirmSavePreset,
  deletePreset,
  exportEq,
  importEq
} = useEqualizerPanel({ panel, curveEl });

const builtInPresetNames = Object.keys(EQUALIZER_PRESETS);
</script>

<template>
  <div
    ref="panel"
    data-testid="equalizer"
    class="bg-base-100 border border-hairline rounded-box p-4 w-135 max-w-[95vw]"
  >
    <EqualizerToolbar
      :enabled="fx.equalizerEnabled"
      :mono="fx.equalizerMono"
      :night="fx.nightMode"
      :snap="fx.equalizerSnap"
      :multicolor="fx.equalizerMulticolor"
      :show-controls="showControls"
      :can-add-band="bands.length < limits.maxBands"
      @toggle-enabled="audio.setEqEnabled(!fx.equalizerEnabled)"
      @toggle-mono="audio.setEqMono(!fx.equalizerMono)"
      @toggle-night="audio.setNightMode(!fx.nightMode)"
      @toggle-snap="audio.setEqSnap(!fx.equalizerSnap)"
      @toggle-multicolor="audio.setEqMulticolor(!fx.equalizerMulticolor)"
      @add-band="addBand"
      @toggle-controls="showControls = !showControls"
      @reset="selectPreset('flat')"
    />

    <EqualizerSliders
      :preamp="fx.equalizerPreamp"
      :delay-ms="fx.audioDelayMs"
      @preamp="audio.setEqPreamp"
      @delay="audio.setAudioDelay"
    />

    <EqualizerPresets
      :built-in-names="builtInPresetNames"
      :user-presets="userPresets"
      :labels="presetLabels"
      :active="activePreset"
      :naming="naming"
      :preset-name="presetName"
      :can-save="canSavePreset"
      @select="selectPreset"
      @delete="deletePreset"
      @save="savePreset"
      @export="exportEq"
      @import="importEq"
      @preset-name="presetName = $event"
      @confirm-save="confirmSavePreset"
      @cancel-save="naming = false"
    />

    <EqualizerCurve
      :bands="bands"
      :band-types="bandTypes"
      :color="color"
      :type-label="typeLabel"
      :preamp="fx.equalizerPreamp"
      :curve-path="curvePath"
      :zero-line-y="zeroLineY"
      :spectrum-path="spectrumPath"
      :hover-band="hoverBand"
      :dragging-band="draggingBand"
      :menu-band="menuBand"
      :menu-below="menuBelow"
      @ready="curveEl = $event"
      @curve-dblclick="onCurveDblClick"
      @marker-down="onCurveDown"
      @marker-move="onCurveMove"
      @marker-up="onCurveUp"
      @marker-dblclick="onMarkerDblClick"
      @marker-context="onMarkerContext"
      @hover="hoverBand = $event"
      @set-type="setType"
      @remove="removeBand"
    />

    <!-- pasma -->
    <div v-if="showControls" class="space-y-2 max-h-72 overflow-auto pr-1">
      <EqBandRow
        v-for="(band, i) in bands"
        :key="i"
        :band="band"
        :index="i"
        :color="color(i)"
        :soloed="solo === i"
        :hovered="hoverBand === i"
        :can-remove="bands.length > 1"
        :snap-enabled="fx.equalizerSnap"
        :band-types="bandTypes"
        :type-label="typeLabel"
        @patch="(patch) => patchBand(i, patch)"
        @toggle-solo="toggleSolo(i)"
        @remove="removeBand(i)"
        @mouseenter="hoverBand = i"
        @mouseleave="hoverBand = null"
      />
    </div>

    <ExplorerPromptDialog
      :visible="prompt.promptVisible.value"
      :is-confirm="prompt.promptIsConfirm.value"
      :message="prompt.promptMessage.value"
      :value="prompt.promptValue.value"
      @update:value="prompt.promptValue.value = $event"
      @confirm="prompt.promptConfirm"
      @cancel="prompt.promptCancel"
    />
  </div>
</template>
