import { computed, ref } from 'vue';
import type { useI18n } from 'vue-i18n';
import type { useLibraryStore } from '@renderer/stores/library';
import type { usePlayerStore } from '@renderer/stores/player';
import type {
  SmartPlaylist,
  SmartPlaylistField,
  SmartPlaylistOperator,
  SmartPlaylistRule,
  SmartPlaylistSort,
  SmartPlaylistValue
} from '@shared/types/smart-playlist';
import {
  SMART_FIELD_DEFS,
  SMART_OPERATOR_DEFS,
  countSmartPlaylist,
  fieldDef,
  type SmartPlaylistTemplate
} from '@renderer/utils/smartPlaylists';

interface SmartPlaylistFormOptions {
  playlist?: SmartPlaylist | null;
  t: ReturnType<typeof useI18n>['t'];
  library: ReturnType<typeof useLibraryStore>;
  player: ReturnType<typeof usePlayerStore>;
}

/**
 * Stan i walidacja formularza inteligentnej playlisty: reguły, operatorzy,
 * wartości, szablony oraz podgląd liczby pasujących utworów.
 */
export function useSmartPlaylistForm(options: SmartPlaylistFormOptions) {
  const { playlist, t, library, player } = options;
  void player.ensureFavorites();

  function defaultRule(): SmartPlaylistRule {
    const def = SMART_FIELD_DEFS.find((d) => d.field === 'genre') ?? SMART_FIELD_DEFS[0];
    return { field: def.field, operator: def.operators[0], value: def.defaultValue };
  }

  const name = ref(playlist?.name ?? '');
  const match = ref<'all' | 'any'>(playlist?.match ?? 'all');
  const rules = ref<SmartPlaylistRule[]>(
    playlist?.rules.map((rule) => ({ ...rule })) ?? [defaultRule()]
  );
  const sort = ref<SmartPlaylistSort | ''>(playlist?.sort ?? '');
  const sortDir = ref<'asc' | 'desc'>(playlist?.sortDir ?? 'desc');
  const limit = ref(playlist?.limit ?? 0);

  const title = computed(() =>
    playlist ? t('library.smartPlaylists.editTitle') : t('library.smartPlaylists.createTitle')
  );

  const preview = computed(() =>
    countSmartPlaylist(
      {
        id: playlist?.id ?? 'preview',
        name: name.value,
        match: match.value,
        rules: rules.value,
        sort: sort.value || undefined,
        sortDir: sortDir.value,
        limit: limit.value,
        createdAt: 0,
        updatedAt: 0
      },
      library.tracks,
      { favorites: new Set(player.favorites), now: Date.now() }
    )
  );

  const canSave = computed(() => name.value.trim().length > 0 && rules.value.length > 0);

  function setField(index: number, field: SmartPlaylistField): void {
    const def = fieldDef(field);
    if (!def) return;
    rules.value[index] = {
      field,
      operator: def.operators[0],
      value: def.defaultValue
    };
  }

  function setOperator(index: number, operator: SmartPlaylistOperator): void {
    const rule = rules.value[index];
    if (!rule) return;
    let value = rule.value;
    if (!SMART_OPERATOR_DEFS[operator].needsValue) {
      value = operator === 'isFalse' ? false : true;
    } else if (operator === 'between') {
      value = Array.isArray(value) ? value : [0, 0];
    } else if (Array.isArray(value)) {
      value = 0;
    }
    rules.value[index] = { ...rule, operator, value };
  }

  function setValue(index: number, value: SmartPlaylistValue): void {
    const rule = rules.value[index];
    if (rule) rules.value[index] = { ...rule, value };
  }

  function setNumberValue(index: number, raw: string, part?: 0 | 1): void {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const rule = rules.value[index];
    if (!rule) return;
    if (part !== undefined && Array.isArray(rule.value)) {
      const next: [number, number] = [rule.value[0], rule.value[1]];
      next[part] = value;
      setValue(index, next);
      return;
    }
    setValue(index, value);
  }

  function valueKind(rule: SmartPlaylistRule): 'text' | 'number' | 'between' | 'days' | 'none' {
    const def = fieldDef(rule.field);
    if (!def) return 'none';
    if (!SMART_OPERATOR_DEFS[rule.operator]?.needsValue) return 'none';
    if (rule.operator === 'between') return 'between';
    if (def.type === 'text') return 'text';
    if (def.type === 'date') return 'days';
    return 'number';
  }

  function addRule(): void {
    rules.value.push(defaultRule());
  }

  function removeRule(index: number): void {
    rules.value.splice(index, 1);
  }

  function applyTemplate(template: SmartPlaylistTemplate): void {
    const built = template.build();
    match.value = built.match;
    rules.value = built.rules.map((rule) => ({ ...rule }));
    sort.value = built.sort ?? '';
    sortDir.value = built.sortDir ?? 'desc';
    limit.value = built.limit ?? 0;
    if (!name.value.trim()) name.value = t(template.labelKey);
  }

  function buildPayload(): Pick<
    SmartPlaylist,
    'name' | 'match' | 'rules' | 'sort' | 'sortDir' | 'limit'
  > | null {
    if (!canSave.value) return null;
    return {
      name: name.value.trim(),
      match: match.value,
      rules: rules.value.map((rule) => ({ ...rule })),
      sort: sort.value || undefined,
      sortDir: sortDir.value,
      limit: limit.value
    };
  }

  return {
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
  };
}
