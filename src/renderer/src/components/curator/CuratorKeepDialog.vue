<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ShieldCheck, X } from '@lucide/vue';
import { useCuratorStore } from '@renderer/stores/curator';
import type { CuratorKeepKind } from '@shared/types/curator';
import { useDialogFocus } from '@renderer/composables/useDialogFocus';

defineProps<{ open: boolean }>();
const emit = defineEmits<{ 'update:open': [value: boolean] }>();
const { t } = useI18n();
const store = useCuratorStore();
const panelRef = ref<HTMLElement | null>(null);
useDialogFocus(panelRef, {
  closeOnEscape: true,
  onEscape: () => emit('update:open', false)
});

function kindLabel(kind: CuratorKeepKind): string {
  const keys: Record<CuratorKeepKind, string> = {
    path: 'curator.keepKindPath',
    folder: 'curator.keepKindFolder',
    album: 'curator.keepKindAlbum',
    artist: 'curator.keepKindArtist'
  };
  return t(keys[kind]);
}
</script>

<template>
  <div
    v-if="open"
    ref="panelRef"
    tabindex="-1"
    class="fixed inset-0 z-50 grid place-items-center bg-scrim/50 p-4"
    role="dialog"
    aria-modal="true"
    :aria-label="t('curator.keepDialogTitle')"
    @click.self="emit('update:open', false)"
  >
    <div class="w-full max-w-lg rounded-box border border-hairline bg-base-100 p-4 shadow-xl">
      <div class="mb-3 flex items-center gap-2">
        <ShieldCheck :size="16" class="text-success" />
        <h2 class="flex-1 text-sm font-semibold">{{ t('curator.keepDialogTitle') }}</h2>
        <button
          type="button"
          class="rounded-field p-1 text-base-content/60 hover:bg-base-content/10"
          :aria-label="t('common.close')"
          @click="emit('update:open', false)"
        >
          <X :size="14" />
        </button>
      </div>
      <p v-if="store.keepRules.length === 0" class="py-4 text-xs text-base-content/55">
        {{ t('curator.keepEmpty') }}
      </p>
      <ul v-else class="max-h-72 space-y-1.5 overflow-auto">
        <li
          v-for="rule in store.keepRules"
          :key="rule.kind + ':' + rule.value"
          class="flex items-center gap-2 rounded-field border border-hairline px-2.5 py-1.5 text-xs"
        >
          <span
            class="shrink-0 rounded-field bg-base-200 px-1.5 py-0.5 text-2xs text-base-content/65"
          >
            {{ kindLabel(rule.kind) }}
          </span>
          <span class="min-w-0 flex-1 truncate" :title="rule.value">{{ rule.value }}</span>
          <button
            type="button"
            class="shrink-0 rounded-field border border-error/40 px-2 py-0.5 text-2xs text-error hover:bg-error/10"
            @click="store.removeKeepRule(rule.kind, rule.value)"
          >
            {{ t('curator.keepRemove') }}
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>
