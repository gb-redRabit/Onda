<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Plus, Sparkles, Trash2, X } from '@lucide/vue';
import ModalShell from '@renderer/components/ui/ModalShell.vue';
import { useLibraryStore } from '@renderer/stores/library';
import { usePlayerStore } from '@renderer/stores/player';
import type {
  SmartPlaylist,
  SmartPlaylistField,
  SmartPlaylistOperator
} from '@shared/types/smart-playlist';
import {
  SMART_FIELD_DEFS,
  SMART_OPERATOR_DEFS,
  SMART_PLAYLIST_TEMPLATES,
  SMART_SORT_KEYS,
  SMART_SORT_LABEL_KEYS,
  fieldDef
} from '@renderer/utils/smartPlaylists';
import { useSmartPlaylistForm } from '@renderer/composables/useSmartPlaylistForm';

const props = defineProps<{ playlist?: SmartPlaylist | null }>();
const emit = defineEmits<{
  save: [payload: Pick<SmartPlaylist, 'name' | 'match' | 'rules' | 'sort' | 'sortDir' | 'limit'>];
  cancel: [];
}>();

const { t } = useI18n();
const library = useLibraryStore();
const player = usePlayerStore();
void player.ensureFavorites();

const {
  name,
  match,
  rules,
  sort,
  sortDir,
  limit,
  title,
  preview,
  canSave,
  setField,
  setOperator,
  setValue,
  setNumberValue,
  valueKind,
  addRule,
  removeRule,
  applyTemplate,
  buildPayload
} = useSmartPlaylistForm({ playlist: props.playlist, t, library, player });

function save(): void {
  const payload = buildPayload();
  if (payload) emit('save', payload);
}

function close(): void {
  emit('cancel');
}
</script>

<template>
  <ModalShell
    labelled-by="smart-playlist-dialog-title"
    backdrop="dim-blur"
    panel-class="w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col"
    @close="close"
    @escape="close"
  >
    <div class="flex items-center gap-3 px-5 py-4 border-b border-hairline shrink-0">
      <Sparkles :size="16" class="text-primary-text shrink-0" />
      <h3 id="smart-playlist-dialog-title" class="flex-1 text-sm font-semibold">{{ title }}</h3>
      <button
        type="button"
        class="fx-noise p-1 fx-depth rounded-field text-base-content/50 hover:text-base-content hover:bg-base-content/10 transition-colors"
        :aria-label="$t('common.close')"
        @click="close"
      >
        <X :size="16" />
      </button>
    </div>

    <div class="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-[1fr_12rem] gap-3">
        <label class="block">
          <span class="text-2xs font-medium text-base-content/60">
            {{ t('library.smartPlaylists.name') }}
          </span>
          <input
            v-model="name"
            data-testid="smart-playlist-name"
            type="text"
            :placeholder="t('library.smartPlaylists.namePlaceholder')"
            class="mt-1 w-full px-2.5 py-2 fx-depth rounded-field bg-base-100 border border-hairline text-sm focus:outline-hidden focus:ring-1 focus:ring-primary"
          />
        </label>
        <label class="block">
          <span class="text-2xs font-medium text-base-content/60">
            {{ t('library.smartPlaylists.match') }}
          </span>
          <select
            v-model="match"
            class="mt-1 w-full px-2.5 py-2 fx-depth rounded-field bg-base-100 border border-hairline text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary"
          >
            <option value="all">{{ t('library.smartPlaylists.matchAll') }}</option>
            <option value="any">{{ t('library.smartPlaylists.matchAny') }}</option>
          </select>
        </label>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-2xs font-medium text-base-content/60 mr-1">
          {{ t('library.smartPlaylists.templatesLabel') }}
        </span>
        <button
          v-for="template in SMART_PLAYLIST_TEMPLATES"
          :key="template.key"
          type="button"
          class="fx-noise px-2 py-1 fx-depth rounded-field border border-hairline text-2xs text-base-content/70 hover:bg-base-content/10 hover:text-base-content transition-colors"
          @click="applyTemplate(template)"
        >
          {{ t(template.labelKey) }}
        </button>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-2xs font-medium text-base-content/60">
            {{ t('library.smartPlaylists.rules') }}
          </span>
          <button
            type="button"
            data-testid="smart-playlist-add-rule"
            class="fx-noise flex items-center gap-1 px-2 py-1 fx-depth rounded-field border border-hairline text-2xs text-base-content/70 hover:bg-base-content/10 hover:text-base-content transition-colors"
            @click="addRule"
          >
            <Plus :size="11" />
            {{ t('library.smartPlaylists.addRule') }}
          </button>
        </div>

        <div
          v-for="(rule, index) in rules"
          :key="index"
          data-testid="smart-rule-row"
          class="grid grid-cols-1 sm:grid-cols-[11rem_9rem_1fr_auto] gap-2 items-center"
        >
          <select
            :value="rule.field"
            class="px-2 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary"
            :aria-label="t('library.smartPlaylists.field')"
            @change="
              setField(index, ($event.target as HTMLSelectElement).value as SmartPlaylistField)
            "
          >
            <option v-for="def in SMART_FIELD_DEFS" :key="def.field" :value="def.field">
              {{ t(def.labelKey) }}
            </option>
          </select>

          <select
            :value="rule.operator"
            class="px-2 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary"
            :aria-label="t('library.smartPlaylists.operator')"
            @change="
              setOperator(
                index,
                ($event.target as HTMLSelectElement).value as SmartPlaylistOperator
              )
            "
          >
            <option v-for="op in fieldDef(rule.field)?.operators ?? []" :key="op" :value="op">
              {{ t(SMART_OPERATOR_DEFS[op].labelKey) }}
            </option>
          </select>

          <div class="min-w-0">
            <input
              v-if="valueKind(rule) === 'text'"
              :value="String(rule.value ?? '')"
              type="text"
              class="w-full px-2 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs focus:outline-hidden focus:ring-1 focus:ring-primary"
              :aria-label="t('library.smartPlaylists.value')"
              @input="setValue(index, ($event.target as HTMLInputElement).value)"
            />
            <div
              v-else-if="valueKind(rule) === 'number' || valueKind(rule) === 'days'"
              class="flex items-center gap-1"
            >
              <input
                :value="Number(rule.value) || 0"
                type="number"
                min="0"
                class="w-full min-w-0 px-2 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs focus:outline-hidden focus:ring-1 focus:ring-primary"
                :aria-label="t('library.smartPlaylists.value')"
                @input="setNumberValue(index, ($event.target as HTMLInputElement).value)"
              />
              <span
                v-if="valueKind(rule) === 'days'"
                class="shrink-0 text-2xs text-base-content/40"
              >
                {{ t('library.smartPlaylists.days') }}
              </span>
            </div>
            <div v-else-if="valueKind(rule) === 'between'" class="flex items-center gap-1">
              <input
                :value="Array.isArray(rule.value) ? rule.value[0] : 0"
                type="number"
                class="w-full min-w-0 px-2 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs focus:outline-hidden focus:ring-1 focus:ring-primary"
                :aria-label="t('library.smartPlaylists.value')"
                @input="setNumberValue(index, ($event.target as HTMLInputElement).value, 0)"
              />
              <span class="text-2xs text-base-content/40">–</span>
              <input
                :value="Array.isArray(rule.value) ? rule.value[1] : 0"
                type="number"
                class="w-full min-w-0 px-2 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs focus:outline-hidden focus:ring-1 focus:ring-primary"
                :aria-label="t('library.smartPlaylists.value')"
                @input="setNumberValue(index, ($event.target as HTMLInputElement).value, 1)"
              />
            </div>
            <span v-else class="text-2xs text-base-content/40">—</span>
          </div>

          <button
            type="button"
            class="fx-noise p-1.5 fx-depth rounded-field text-base-content/40 hover:text-error hover:bg-error/10 transition-colors"
            :title="t('library.smartPlaylists.removeRule')"
            :aria-label="t('library.smartPlaylists.removeRule')"
            @click="removeRule(index)"
          >
            <Trash2 :size="12" />
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label class="block">
          <span class="text-2xs font-medium text-base-content/60">
            {{ t('library.smartPlaylists.sort') }}
          </span>
          <select
            v-model="sort"
            class="mt-1 w-full px-2.5 py-2 fx-depth rounded-field bg-base-100 border border-hairline text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary"
          >
            <option value="">{{ t('library.smartPlaylists.sortNone') }}</option>
            <option v-for="key in SMART_SORT_KEYS" :key="key" :value="key">
              {{ t(SMART_SORT_LABEL_KEYS[key]) }}
            </option>
          </select>
        </label>
        <label class="block">
          <span class="text-2xs font-medium text-base-content/60">
            {{ t('library.smartPlaylists.sortDir') }}
          </span>
          <select
            v-model="sortDir"
            class="mt-1 w-full px-2.5 py-2 fx-depth rounded-field bg-base-100 border border-hairline text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary"
          >
            <option value="asc">{{ t('library.smartPlaylists.asc') }}</option>
            <option value="desc">{{ t('library.smartPlaylists.desc') }}</option>
          </select>
        </label>
        <label class="block">
          <span class="text-2xs font-medium text-base-content/60">
            {{ t('library.smartPlaylists.limit') }}
          </span>
          <select
            v-model.number="limit"
            class="mt-1 w-full px-2.5 py-2 fx-depth rounded-field bg-base-100 border border-hairline text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary"
          >
            <option :value="0">{{ t('library.smartPlaylists.limitAll') }}</option>
            <option :value="25">25</option>
            <option :value="50">50</option>
            <option :value="100">100</option>
            <option :value="250">250</option>
            <option :value="500">500</option>
          </select>
        </label>
      </div>
    </div>

    <div
      class="flex items-center justify-between gap-2 px-5 py-3 border-t border-hairline shrink-0"
    >
      <span class="text-xs text-base-content/60" data-testid="smart-playlist-preview">
        {{ t('library.smartPlaylists.preview', { count: preview }) }}
      </span>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="fx-noise px-4 py-2 fx-depth rounded-field border border-hairline text-sm text-base-content/70 hover:bg-base-content/10 transition-colors"
          @click="close"
        >
          {{ $t('common.cancel') }}
        </button>
        <button
          type="button"
          data-testid="smart-playlist-save"
          class="fx-noise px-4 py-2 fx-depth rounded-field bg-primary hover:bg-primary/90 text-primary-content text-sm font-medium transition-colors disabled:opacity-40"
          :disabled="!canSave"
          @click="save"
        >
          {{ $t('common.save') }}
        </button>
      </div>
    </div>
  </ModalShell>
</template>
