<script setup lang="ts">
import { Download, Save, Upload } from '@lucide/vue';

defineProps<{
  builtInNames: readonly string[];
  userPresets: Record<string, unknown>;
  labels: Record<string, string>;
  active: string;
  naming: boolean;
  presetName: string;
  canSave: boolean;
}>();

defineEmits<{
  select: [name: string];
  delete: [name: string];
  save: [];
  export: [];
  import: [];
  'preset-name': [value: string];
  'confirm-save': [];
  'cancel-save': [];
}>();
</script>

<template>
  <div class="flex flex-wrap gap-1.5 mb-3">
    <button
      v-for="name in builtInNames"
      :key="name"
      type="button"
      :data-testid="'eq-preset-' + name"
      class="fx-noise px-2.5 py-1 fx-depth rounded-field text-2xs font-medium transition-colors"
      :class="
        active === name
          ? 'bg-primary text-primary-content'
          : 'bg-base-300 text-base-content/70 hover:bg-base-content/10'
      "
      @click="$emit('select', name)"
    >
      {{ labels[name] || name }}
    </button>
    <button
      v-for="(_, name) in userPresets"
      :key="'u-' + name"
      type="button"
      :data-testid="'eq-user-preset-' + name"
      class="fx-noise px-2.5 py-1 fx-depth rounded-field text-2xs font-medium transition-colors border border-primary/40"
      :class="
        active === name ? 'bg-primary text-primary-content' : 'bg-primary/10 text-primary-text'
      "
      @click="$emit('select', name)"
      @contextmenu.prevent="$emit('delete', name)"
    >
      {{ name }}
    </button>
    <span
      v-if="active === 'custom'"
      data-testid="eq-preset-custom"
      class="px-2.5 py-1 rounded-field text-2xs font-medium bg-primary/15 text-primary-text border border-primary/40"
    >
      {{ $t('equalizer.custom') }}
    </span>
    <button
      type="button"
      class="fx-noise px-2 py-1 fx-depth rounded-field text-2xs text-base-content/60 hover:text-base-content transition-colors"
      data-testid="eq-save-preset"
      :title="$t('equalizer.savePreset')"
      :aria-label="$t('equalizer.savePreset')"
      @click="$emit('save')"
    >
      <Save :size="12" />
    </button>
    <button
      type="button"
      class="fx-noise px-2 py-1 fx-depth rounded-field text-2xs text-base-content/60 hover:text-base-content transition-colors"
      data-testid="eq-export"
      :title="$t('equalizer.export')"
      :aria-label="$t('equalizer.export')"
      @click="$emit('export')"
    >
      <Download :size="12" />
    </button>
    <button
      type="button"
      class="fx-noise px-2 py-1 fx-depth rounded-field text-2xs text-base-content/60 hover:text-base-content transition-colors"
      data-testid="eq-import"
      :title="$t('equalizer.import')"
      :aria-label="$t('equalizer.import')"
      @click="$emit('import')"
    >
      <Upload :size="12" />
    </button>
  </div>

  <div
    v-if="naming"
    class="flex items-center gap-2 mb-3"
    data-testid="eq-preset-name"
    @keydown.esc="$emit('cancel-save')"
  >
    <input
      :value="presetName"
      type="text"
      :aria-label="$t('equalizer.presetName')"
      :placeholder="$t('equalizer.presetName')"
      class="flex-1 min-w-0 px-2 py-1 rounded-field bg-base-100 border border-hairline text-xs focus:border-primary focus:outline-hidden"
      data-testid="eq-preset-name-input"
      @input="$emit('preset-name', ($event.target as HTMLInputElement).value)"
      @keydown.enter="$emit('confirm-save')"
    />
    <button
      type="button"
      class="fx-noise px-2.5 py-1 fx-depth rounded-field bg-primary text-primary-content text-2xs font-medium transition-colors disabled:opacity-40"
      :disabled="!canSave"
      data-testid="eq-preset-name-confirm"
      @click="$emit('confirm-save')"
    >
      {{ $t('equalizer.savePreset') }}
    </button>
    <button
      type="button"
      class="fx-noise px-2.5 py-1 fx-depth rounded-field bg-base-300 text-base-content/70 text-2xs font-medium transition-colors"
      data-testid="eq-preset-name-cancel"
      @click="$emit('cancel-save')"
    >
      {{ $t('common.cancel') }}
    </button>
  </div>
</template>
