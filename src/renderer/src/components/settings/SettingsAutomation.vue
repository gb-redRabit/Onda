<script setup lang="ts">
import { inject, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Play, Plus, Save, Trash2 } from '@lucide/vue';
import type { AutomationRule } from '@shared/types/automation';
import SettingsGroup from './SettingsGroup.vue';

const { t } = useI18n();
const showConfirm = inject<(msg: string) => Promise<boolean>>('showConfirm', async () => true);
const rules = ref<AutomationRule[]>([]);
const busy = ref(false);
const message = ref('');
const draft = reactive({
  id: '',
  name: '',
  sourceFolder: '',
  extensions: '',
  action: 'move' as AutomationRule['action'],
  targetFolder: '',
  trigger: 'manual' as AutomationRule['trigger'],
  enabled: true
});

function resetDraft(): void {
  draft.id = '';
  draft.name = '';
  draft.sourceFolder = '';
  draft.extensions = '';
  draft.action = 'move';
  draft.targetFolder = '';
  draft.trigger = 'manual';
  draft.enabled = true;
}

async function load(): Promise<void> {
  rules.value = (await window.api?.invoke('automation:list')) ?? [];
}

async function persist(rule: AutomationRule): Promise<void> {
  busy.value = true;
  message.value = '';
  try {
    const response = await window.api?.invoke('automation:save', rule);
    if (!Array.isArray(response)) {
      message.value = t('automation.saved');
      return;
    }
    rules.value = response;
    const persisted = response.some(
      (entry) => entry.id === rule.id && entry.sourceFolder === rule.sourceFolder
    );
    message.value = persisted ? t('automation.saved') : t('automation.invalidFolder');
  } catch {
    message.value = t('automation.failed');
  } finally {
    busy.value = false;
  }
}

async function saveDraft(): Promise<void> {
  const rule: AutomationRule = {
    id: draft.id || `rule_${Date.now().toString(36)}`,
    name: draft.name.trim(),
    enabled: draft.enabled,
    trigger: draft.trigger,
    sourceFolder: draft.sourceFolder.trim(),
    extensions: draft.extensions
      .split(',')
      .map((ext) => ext.trim())
      .filter(Boolean),
    action: draft.action,
    ...(draft.action === 'move' ? { targetFolder: draft.targetFolder.trim() } : {})
  };
  await persist(rule);
  resetDraft();
}

function edit(rule: AutomationRule): void {
  draft.id = rule.id;
  draft.name = rule.name;
  draft.sourceFolder = rule.sourceFolder;
  draft.extensions = rule.extensions.join(', ');
  draft.action = rule.action;
  draft.targetFolder = rule.targetFolder ?? '';
  draft.trigger = rule.trigger;
  draft.enabled = rule.enabled;
}

async function toggleRule(rule: AutomationRule): Promise<void> {
  await persist({ ...rule, enabled: !rule.enabled });
}

async function run(rule: AutomationRule): Promise<void> {
  busy.value = true;
  message.value = '';
  try {
    const result = (await window.api?.invoke('automation:run', rule.id)) ?? {
      matched: 0,
      moved: 0,
      failed: 0,
      errors: []
    };
    message.value = t('automation.runResult', {
      matched: result.matched,
      moved: result.moved,
      failed: result.failed
    });
  } catch {
    message.value = t('automation.failed');
  } finally {
    busy.value = false;
  }
}

async function remove(rule: AutomationRule): Promise<void> {
  if (!(await showConfirm(t('automation.deleteConfirm', { name: rule.name })))) return;
  rules.value = (await window.api?.invoke('automation:delete', rule.id)) ?? rules.value;
}

onMounted(() => {
  void load();
});
</script>

<template>
  <SettingsGroup :title="t('automation.title')" :description="t('automation.description')">
    <div class="space-y-3 py-1">
      <div class="grid gap-2 rounded-box border border-hairline bg-base-100 p-3 sm:grid-cols-2">
        <input
          v-model="draft.name"
          :aria-label="t('automation.name')"
          data-testid="automation-name"
          class="rounded-field border border-hairline bg-base-200/60 px-2.5 py-1.5 text-xs"
          :placeholder="t('automation.name')"
        />
        <input
          v-model="draft.sourceFolder"
          :aria-label="t('automation.sourceFolder')"
          data-testid="automation-source"
          class="rounded-field border border-hairline bg-base-200/60 px-2.5 py-1.5 text-xs"
          :placeholder="t('automation.sourceFolder')"
        />
        <input
          v-model="draft.extensions"
          :aria-label="t('automation.extensions')"
          data-testid="automation-extensions"
          class="rounded-field border border-hairline bg-base-200/60 px-2.5 py-1.5 text-xs"
          :placeholder="t('automation.extensions')"
        />
        <select
          v-model="draft.action"
          :aria-label="t('automation.actionMove')"
          data-testid="automation-action"
          class="rounded-field border border-hairline bg-base-200/60 px-2.5 py-1.5 text-xs"
        >
          <option value="move">{{ t('automation.actionMove') }}</option>
          <option value="quarantine">{{ t('automation.actionQuarantine') }}</option>
        </select>
        <input
          v-if="draft.action === 'move'"
          v-model="draft.targetFolder"
          :aria-label="t('automation.targetFolder')"
          data-testid="automation-target"
          class="rounded-field border border-hairline bg-base-200/60 px-2.5 py-1.5 text-xs"
          :placeholder="t('automation.targetFolder')"
        />
        <select
          v-model="draft.trigger"
          :aria-label="t('automation.triggerManual')"
          data-testid="automation-trigger"
          class="rounded-field border border-hairline bg-base-200/60 px-2.5 py-1.5 text-xs"
        >
          <option value="manual">{{ t('automation.triggerManual') }}</option>
          <option value="daily">{{ t('automation.triggerDaily') }}</option>
        </select>
        <label class="flex items-center gap-2 text-xs">
          <input
            v-model="draft.enabled"
            type="checkbox"
            class="accent-primary"
            :aria-label="t('automation.enabled')"
          />
          {{ t('automation.enabled') }}
        </label>
        <div class="flex items-center justify-end gap-2">
          <button
            type="button"
            data-testid="automation-save"
            class="flex items-center gap-1 rounded-field bg-primary px-3 py-1.5 text-xs font-medium text-primary-content disabled:opacity-50"
            :disabled="busy || !draft.name.trim() || !draft.sourceFolder.trim()"
            @click="saveDraft"
          >
            <Save :size="12" />
            {{ t('automation.save') }}
          </button>
          <button
            type="button"
            class="flex items-center gap-1 rounded-field border border-hairline px-2.5 py-1.5 text-xs"
            @click="resetDraft"
          >
            <Plus :size="12" />
            {{ t('automation.clear') }}
          </button>
        </div>
      </div>

      <p v-if="message" class="text-xs text-base-content/65">{{ message }}</p>
      <p v-if="rules.length === 0" class="py-2 text-xs text-base-content/55">
        {{ t('automation.empty') }}
      </p>
      <ul v-else class="space-y-2">
        <li
          v-for="rule in rules"
          :key="rule.id"
          class="flex flex-wrap items-center gap-2 rounded-box border border-hairline bg-base-100 px-3 py-2 text-xs"
        >
          <button
            type="button"
            class="text-left font-medium hover:text-primary-text"
            @click="edit(rule)"
          >
            {{ rule.name }}
          </button>
          <span class="text-base-content/55">
            {{
              rule.action === 'move' ? t('automation.actionMove') : t('automation.actionQuarantine')
            }}
            ·
            {{
              rule.trigger === 'daily'
                ? t('automation.triggerDaily')
                : t('automation.triggerManual')
            }}
          </span>
          <span v-if="rule.extensions.length" class="text-base-content/45">
            ({{ rule.extensions.join(', ') }})
          </span>
          <div class="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              class="rounded-field border border-hairline px-2 py-1 text-2xs"
              :disabled="busy"
              @click="toggleRule(rule)"
            >
              {{ rule.enabled ? t('automation.disable') : t('automation.enable') }}
            </button>
            <button
              type="button"
              data-testid="automation-run"
              class="flex items-center gap-1 rounded-field border border-hairline px-2 py-1 text-2xs"
              :disabled="busy"
              @click="run(rule)"
            >
              <Play :size="11" />
              {{ t('automation.run') }}
            </button>
            <button
              type="button"
              class="rounded-field border border-error/40 p-1 text-error"
              :disabled="busy"
              :aria-label="t('automation.delete')"
              @click="remove(rule)"
            >
              <Trash2 :size="12" />
            </button>
          </div>
        </li>
      </ul>
    </div>
  </SettingsGroup>
</template>
