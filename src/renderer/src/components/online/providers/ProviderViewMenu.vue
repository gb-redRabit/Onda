<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { LayoutGrid, List, RotateCcw, SlidersHorizontal } from '@lucide/vue';
import type { ProviderViewPrefs } from '@renderer/composables/useProviderViewPrefs';
import OnlineButton from '../OnlineButton.vue';

const model = defineModel<ProviderViewPrefs>({ required: true });
const emit = defineEmits<{ reset: [] }>();

const { t } = useI18n();
const open = ref(false);
const root = ref<HTMLElement | null>(null);

const layoutOptions = computed(() => [
  { value: 'grid' as const, label: t('providers.viewGrid'), icon: LayoutGrid },
  { value: 'list' as const, label: t('providers.viewList'), icon: List }
]);

function patch(partial: Partial<ProviderViewPrefs>): void {
  model.value = { ...model.value, ...partial };
}

function numberFrom(event: Event, min: number, max: number): number {
  const value = Number((event.target as HTMLInputElement).value);
  return Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)));
}

function onPointerDown(event: PointerEvent): void {
  if (open.value && root.value && !root.value.contains(event.target as Node)) {
    open.value = false;
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false;
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown);
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div ref="root" class="relative">
    <OnlineButton
      variant="secondary"
      size="sm"
      data-testid="providers-view"
      :aria-expanded="open"
      @click="open = !open"
    >
      <SlidersHorizontal :size="13" />
      {{ t('providers.view') }}
    </OnlineButton>

    <div
      v-if="open"
      data-testid="providers-view-menu"
      role="dialog"
      :aria-label="t('providers.viewMenuTitle')"
      class="absolute right-0 top-full z-50 mt-1 w-64 rounded-box border border-hairline bg-base-100 p-3 shadow-xl"
    >
      <p class="mb-1.5 text-2xs font-semibold uppercase tracking-wider text-base-content/50">
        {{ t('providers.viewLayout') }}
      </p>
      <div class="flex gap-1">
        <button
          v-for="option in layoutOptions"
          :key="option.value"
          type="button"
          class="flex flex-1 items-center justify-center gap-1.5 rounded-field px-2 py-1.5 text-xs font-medium transition-colors"
          :class="
            model.layout === option.value
              ? 'bg-primary text-primary-content'
              : 'bg-base-100 text-base-content/70 hover:bg-base-content/10 hover:text-base-content'
          "
          :aria-pressed="model.layout === option.value"
          :data-testid="`providers-view-${option.value}`"
          @click="patch({ layout: option.value })"
        >
          <component :is="option.icon" :size="13" />
          {{ option.label }}
        </button>
      </div>

      <label v-if="model.layout === 'grid'" class="mt-3 block">
        <span class="mb-1 flex items-center justify-between text-2xs text-base-content/70">
          <span>{{ t('providers.viewWidth') }}</span>
          <span class="tabular-nums">{{ model.cardWidth }} px</span>
        </span>
        <input
          type="range"
          min="140"
          max="360"
          step="10"
          :value="model.cardWidth"
          class="w-full accent-primary"
          :aria-label="t('providers.viewWidth')"
          data-testid="providers-view-width"
          @input="patch({ cardWidth: numberFrom($event, 140, 360) })"
        />
      </label>

      <label class="mt-3 block">
        <span class="mb-1 flex items-center justify-between text-2xs text-base-content/70">
          <span>{{ t('providers.viewHeight') }}</span>
          <span class="tabular-nums">{{ model.previewHeight }} px</span>
        </span>
        <input
          type="range"
          min="60"
          max="260"
          step="10"
          :value="model.previewHeight"
          class="w-full accent-primary"
          :aria-label="t('providers.viewHeight')"
          data-testid="providers-view-height"
          @input="patch({ previewHeight: numberFrom($event, 60, 260) })"
        />
      </label>

      <div class="mt-3 space-y-1.5 border-t border-hairline pt-3">
        <label class="flex cursor-pointer items-center gap-2 text-xs text-base-content/80">
          <input
            type="checkbox"
            :checked="model.showCover"
            class="accent-primary"
            data-testid="providers-view-cover"
            @change="patch({ showCover: ($event.target as HTMLInputElement).checked })"
          />
          {{ t('providers.viewShowCover') }}
        </label>
        <label class="flex cursor-pointer items-center gap-2 text-xs text-base-content/80">
          <input
            type="checkbox"
            :checked="model.showTitle"
            class="accent-primary"
            data-testid="providers-view-title"
            @change="patch({ showTitle: ($event.target as HTMLInputElement).checked })"
          />
          {{ t('providers.viewShowTitle') }}
        </label>
        <label class="flex cursor-pointer items-center gap-2 text-xs text-base-content/80">
          <input
            type="checkbox"
            :checked="model.showSize"
            class="accent-primary"
            data-testid="providers-view-size"
            @change="patch({ showSize: ($event.target as HTMLInputElement).checked })"
          />
          {{ t('providers.viewShowSize') }}
        </label>
      </div>

      <button
        type="button"
        class="mt-3 flex w-full items-center justify-center gap-1.5 rounded-field border border-hairline px-2 py-1.5 text-xs text-base-content/70 transition-colors hover:border-primary hover:text-primary-text"
        data-testid="providers-view-reset"
        @click="emit('reset')"
      >
        <RotateCcw :size="12" />
        {{ t('providers.viewReset') }}
      </button>
    </div>
  </div>
</template>
