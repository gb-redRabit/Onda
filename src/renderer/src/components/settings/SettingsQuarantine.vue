<script setup lang="ts">
import { inject, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Archive, RefreshCw, RotateCcw, Trash2 } from '@lucide/vue';
import { formatBytes } from '@shared/formatBytes';
import type { QuarantineItem } from '@shared/types/quarantine';
import SettingsGroup from './SettingsGroup.vue';
import { useSettingsStore } from '@renderer/stores/settings';

const { t } = useI18n();
const settings = useSettingsStore();
const showConfirm = inject<(msg: string) => Promise<boolean>>('showConfirm', async () => true);
const items = ref<QuarantineItem[]>([]);
const loading = ref(false);

async function load(): Promise<void> {
  loading.value = true;
  try {
    items.value = (await window.api?.invoke('fs:quarantine:list')) ?? [];
  } finally {
    loading.value = false;
  }
}

async function restore(item: QuarantineItem): Promise<void> {
  const result = await window.api?.invoke('fs:quarantine:restore', item.id);
  if (result?.success) await load();
}

async function purge(item: QuarantineItem): Promise<void> {
  if (!(await showConfirm(t('quarantine.purgeConfirm', { name: item.name })))) return;
  const ok = await window.api?.invoke('fs:quarantine:purge', item.id);
  if (ok) await load();
}

function onRetentionChange(event: Event): void {
  const raw = Number((event.target as HTMLInputElement).value);
  const days = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 30;
  settings.updateGeneral({ quarantineRetentionDays: Math.max(1, Math.min(365, days)) });
}

function dateLabel(value: number): string {
  return new Date(value).toLocaleString();
}

onMounted(() => {
  void load();
});
</script>

<template>
  <SettingsGroup :title="t('quarantine.title')" :description="t('quarantine.description')">
    <label class="flex items-center gap-2 py-2 text-xs text-base-content/70">
      {{ t('quarantine.retention') }}
      <input
        type="number"
        min="1"
        max="365"
        data-testid="quarantine-retention"
        class="h-8 w-20 rounded-field border border-hairline bg-base-200/60 px-2"
        :aria-label="t('quarantine.retention')"
        :value="settings.general.quarantineRetentionDays"
        @change="onRetentionChange"
      />
    </label>
    <div class="flex items-center justify-end pb-2">
      <button
        type="button"
        data-testid="quarantine-refresh"
        class="flex items-center gap-1.5 rounded-field border border-hairline px-2.5 py-1.5 text-xs text-base-content/70 hover:bg-base-content/10"
        :disabled="loading"
        @click="load"
      >
        <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
        {{ t('quarantine.refresh') }}
      </button>
    </div>
    <div
      v-if="items.length === 0"
      data-testid="quarantine-empty"
      class="flex items-center gap-2 py-4 text-xs text-base-content/55"
    >
      <Archive :size="16" />
      {{ t('quarantine.empty') }}
    </div>
    <ul v-else class="space-y-2 py-1" data-testid="quarantine-list">
      <li
        v-for="item in items"
        :key="item.id"
        class="flex items-center gap-3 rounded-box border border-hairline bg-base-100 px-3 py-2"
      >
        <div class="min-w-0 flex-1">
          <div class="truncate text-xs font-medium">{{ item.name }}</div>
          <div class="truncate text-2xs text-base-content/50" :title="item.originalPath">
            {{ item.originalPath }}
          </div>
          <div class="text-2xs text-base-content/45">
            {{ formatBytes(item.size) }} · {{ dateLabel(item.quarantinedAt) }}
          </div>
        </div>
        <button
          type="button"
          data-testid="quarantine-restore"
          class="flex shrink-0 items-center gap-1 rounded-field border border-hairline px-2 py-1 text-2xs hover:bg-base-content/10"
          @click="restore(item)"
        >
          <RotateCcw :size="12" />
          {{ t('quarantine.restore') }}
        </button>
        <button
          type="button"
          data-testid="quarantine-purge"
          class="flex shrink-0 items-center gap-1 rounded-field border border-error/40 px-2 py-1 text-2xs text-error hover:bg-error/10"
          @click="purge(item)"
        >
          <Trash2 :size="12" />
          {{ t('quarantine.purge') }}
        </button>
      </li>
    </ul>
  </SettingsGroup>
</template>
