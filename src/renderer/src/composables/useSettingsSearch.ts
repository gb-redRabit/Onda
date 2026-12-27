import { computed, ref, type Ref } from 'vue';
import { SETTINGS_TABS } from '@renderer/utils/settingsNav';
import { SETTINGS_CATALOG, type SettingsCatalogEntry } from '@renderer/utils/settingsCatalog';
import { highlightSettingsElement, waitForSettingElement } from '@renderer/utils/settingsHighlight';

interface SettingsSearchOptions {
  search: Ref<string>;
  activeSection: Ref<string | null>;
  selectTab: (tabId: string) => void;
  t: (key: string) => string;
}

interface SearchHit {
  kind: 'tab' | 'field';
  id: string;
  label: string;
  tab: string;
  description?: string;
}

/** Wyszukiwanie ustawień: dopasowanie zakładek i pól katalogu + skok do elementu. */
export function useSettingsSearch(options: SettingsSearchOptions) {
  const { search, activeSection, selectTab, t } = options;
  const searchInput = ref<HTMLInputElement | null>(null);

  const query = computed(() => search.value.trim().toLowerCase());

  const hits = computed<SearchHit[]>(() => {
    const q = query.value;
    if (!q) return [];
    const tabLabel = (id: string) => {
      const tab = SETTINGS_TABS.find((item) => item.id === id);
      return tab ? t(tab.labelKey) : id;
    };
    const tabHits: SearchHit[] = SETTINGS_TABS.filter((tab) =>
      t(tab.labelKey).toLowerCase().includes(q)
    ).map((tab) => ({ kind: 'tab', id: tab.id, label: t(tab.labelKey), tab: tab.id }));

    const fieldHits: SearchHit[] = SETTINGS_CATALOG.filter((entry: SettingsCatalogEntry) => {
      const haystack =
        `${t(entry.labelKey)} ${entry.keywords.join(' ')} ${tabLabel(entry.tab)}`.toLowerCase();
      return haystack.includes(q);
    }).map((entry) => ({
      kind: 'field',
      id: entry.id,
      label: t(entry.labelKey),
      tab: entry.tab,
      description: tabLabel(entry.tab)
    }));

    return [...fieldHits.slice(0, 24), ...tabHits.slice(0, 8)];
  });

  async function openHit(hit: SearchHit): Promise<void> {
    search.value = '';
    await openTab(hit.tab);
    if (hit.kind === 'field') {
      const el = await waitForSettingElement(hit.id);
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        highlightSettingsElement(el);
      }
    }
  }

  async function openTab(tabId: string): Promise<void> {
    const tab = SETTINGS_TABS.find((item) => item.id === tabId);
    if (tab) activeSection.value = tab.section;
    selectTab(tabId);
  }

  function tabsOfSection(sectionId: string) {
    return SETTINGS_TABS.filter((tab) => tab.section === sectionId);
  }

  function onSelectSection(id: string): void {
    const first = SETTINGS_TABS.find((tab) => tab.section === id);
    if (first) void openTab(first.id);
  }

  function onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      search.value = '';
      searchInput.value?.blur();
      return;
    }
    if (event.key === 'Enter' && hits.value.length) {
      void openHit(hits.value[0]);
    }
  }

  return {
    query,
    hits,
    searchInput,
    openHit,
    openTab,
    tabsOfSection,
    onSelectSection,
    onSearchKeydown
  };
}
