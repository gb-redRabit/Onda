<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Search,
  X,
  Settings,
  MoreHorizontal,
  RotateCcw,
  FileDown,
  FileUp,
  CornerDownLeft,
  ChevronRight
} from '@lucide/vue';
import { logger } from '@shared/logger';
import { useSettingsStore } from '@renderer/stores/settings';
import { useUIStore } from '@renderer/stores/ui';
import { usePromptDialog } from '@renderer/composables/usePromptDialog';
import { useSettingsSearch } from '@renderer/composables/useSettingsSearch';
import { useSettingsMenu } from '@renderer/composables/useSettingsMenu';
import ExplorerPromptDialog from '@renderer/components/explorer/ExplorerPromptDialog.vue';
import SettingsRail from '@renderer/components/settings/SettingsRail.vue';
import { SETTINGS_TAB_COMPONENTS } from '@renderer/components/settings/lazySettingsTabs';
import { SETTINGS_SECTIONS, SETTINGS_TABS } from '@renderer/utils/settingsNav';
import { bindSettingsStore } from '@renderer/utils/settingsDefaults';
import { useSettingsNav } from '@renderer/composables/useSettingsNav';
import PageHeader from '@renderer/components/ui/PageHeader.vue';
import EmptyState from '@renderer/components/ui/EmptyState.vue';

const settings = useSettingsStore();
const ui = useUIStore();
const { t } = useI18n();
bindSettingsStore(settings);

const {
  promptVisible,
  promptIsConfirm,
  promptMessage,
  promptValue,
  showConfirm,
  promptConfirm,
  promptCancel
} = usePromptDialog();
provide('showConfirm', showConfirm);

const { activeSection, activeTab, search, selectTab, goHome, goBackToSection, activeSectionItem } =
  useSettingsNav();

const {
  menuOpen,
  menuRef,
  onMenuDocClick,
  onMenuDocKeydown,
  onMenuKeydown,
  onMenuAction,
  onReset
} = useSettingsMenu({ settings, ui, showConfirm, t });
// Referencja szablonu (`ref="menuRef"`) nie jest liczona przez vue-tsc jako użycie.
void menuRef;

const {
  query,
  hits,
  searchInput,
  openHit,
  openTab,
  tabsOfSection,
  onSelectSection,
  onSearchKeydown
} = useSettingsSearch({ search, activeSection, selectTab, t });

// Referencja szablonu (`ref="searchInput"`) nie jest liczona przez vue-tsc jako u?ycie.
void searchInput;

const activeTabMeta = computed(
  () => SETTINGS_TABS.find((item) => item.id === activeTab.value) ?? null
);
const activeTabLabel = computed(() => (activeTabMeta.value ? t(activeTabMeta.value.labelKey) : ''));
const activeTabDesc = computed(() => (activeTabMeta.value ? t(activeTabMeta.value.descKey) : ''));

watch(activeTab, (_newTab, oldTab) => {
  if (oldTab === 'pip-video') {
    window.api?.pipPreviewStop().catch((err) => logger.error('Settings', 'pipPreviewStop', err));
  }
  if (oldTab === 'pip-audio') {
    window.api
      ?.audioPipPreviewStop()
      .catch((err) => logger.error('Settings', 'audioPipPreviewStop', err));
  }
});

onMounted(() => {
  // Link bezpośredni tylko do sekcji (`?section=network`) otwiera pierwszą
  // zakładkę tej sekcji; samo `/settings` trafia teraz na przegląd zamiast
  // dowolnej pierwszej zakładki.
  if (activeSection.value && !activeTab.value) {
    const first = SETTINGS_TABS.find((tab) => tab.section === activeSection.value);
    if (first) selectTab(first.id);
  }
  document.addEventListener('mousedown', onMenuDocClick);
  document.addEventListener('keydown', onMenuDocKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onMenuDocClick);
  document.removeEventListener('keydown', onMenuDocKeydown);
});
</script>

<template>
  <div data-testid="settings-view" class="flex flex-col h-full">
    <!-- Nagłówek: tytuł + wyszukiwanie + rzadkie akcje pod ⋯ -->
    <PageHeader
      :title="t('settings.title')"
      :subtitle="t('settings.subtitle')"
      :icon="Settings"
      compact
      class="shrink-0 relative z-30"
    >
      <template #actions>
        <div class="relative ml-2 w-[min(42vw,24rem)]">
          <Search
            :size="14"
            class="absolute left-3 top-1/2 -translate-y-1/2 text-base-content/50 pointer-events-none"
          />
          <input
            ref="searchInput"
            v-model="search"
            :placeholder="t('settings.searchSettings')"
            :aria-label="t('settings.searchSettings')"
            class="w-full pl-8 pr-8 h-9 rounded-field bg-base-200 border border-hairline text-ui text-base-content outline-hidden transition placeholder:text-base-content/50 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
            data-testid="settings-search"
            @keydown="onSearchKeydown"
          />
          <button
            v-if="search"
            type="button"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-base-content/50 hover:text-base-content hover:bg-base-content/10 transition-colors"
            :aria-label="t('common.close')"
            @click="search = ''"
          >
            <X :size="13" />
          </button>
        </div>

        <div class="ml-auto flex items-center gap-1.5 shrink-0 relative z-40">
          <button
            type="button"
            class="ui-icon-button fx-noise fx-depth relative z-40"
            :title="t('settings.more')"
            :aria-label="t('settings.more')"
            :aria-expanded="menuOpen"
            aria-haspopup="menu"
            aria-controls="settings-menu"
            data-testid="settings-more"
            @click="menuOpen = !menuOpen"
          >
            <MoreHorizontal :size="16" />
          </button>
        </div>
      </template>

      <!-- Rzadkie akcje: eksport / import / reset -->
      <template #overlay>
        <div
          v-if="menuOpen"
          id="settings-menu"
          ref="menuRef"
          role="menu"
          :aria-label="t('settings.more')"
          class="absolute right-6 top-full z-50 mt-1 w-56 rounded-box border border-hairline bg-base-100 fx-depth p-1.5 text-ui"
          data-testid="settings-menu"
          @keydown="onMenuKeydown"
        >
          <button
            type="button"
            role="menuitem"
            class="flex items-center gap-2 w-full px-2.5 h-8 rounded-field text-left hover:bg-base-content/10 transition-colors"
            data-testid="settings-export"
            @click="onMenuAction('export')"
          >
            <FileDown :size="14" />{{ t('settings.export') }}
          </button>
          <button
            type="button"
            role="menuitem"
            class="flex items-center gap-2 w-full px-2.5 h-8 rounded-field text-left hover:bg-base-content/10 transition-colors"
            data-testid="settings-import"
            @click="onMenuAction('import')"
          >
            <FileUp :size="14" />{{ t('settings.import') }}
          </button>
          <div class="my-1 h-px bg-base-300" />
          <button
            type="button"
            role="menuitem"
            class="flex items-center gap-2 w-full px-2.5 h-8 rounded-field text-left text-error hover:bg-error/10 transition-colors"
            data-testid="settings-reset-menu"
            @click="onMenuAction('reset')"
          >
            <RotateCcw :size="14" />{{ t('settings.reset') }}
          </button>
        </div>
      </template>
    </PageHeader>

    <div class="flex flex-1 min-h-0">
      <!-- Rail tylko przy otwartej zakładce: przegląd pokazuje te same sekcje jako
           karty, więc stały rail byłby drugim menu obok siebie. -->
      <SettingsRail
        v-if="activeTab"
        :sections="SETTINGS_SECTIONS"
        :tabs="SETTINGS_TABS"
        :active-section="activeSection"
        :active-tab="activeTab"
        @select-section="onSelectSection"
        @select-tab="openTab"
        @reset="onReset"
      />

      <main class="flex-1 min-w-0 overflow-auto">
        <!-- Wyniki wyszukiwania -->
        <div v-if="query" class="ui-page-content">
          <EmptyState v-if="!hits.length" :title="t('settings.noResults')" :icon="Search" />
          <ul v-else class="space-y-0.5">
            <li v-for="hit in hits" :key="hit.id" data-testid="settings-search-hit">
              <button
                type="button"
                class="flex items-center gap-3 w-full px-3 py-2 rounded-field text-left hover:bg-base-content/5 transition-colors"
                @click="openHit(hit)"
              >
                <span class="min-w-0 flex-1">
                  <span class="block text-ui text-base-content truncate">{{ hit.label }}</span>
                  <span v-if="hit.description" class="block text-2xs text-base-content/60 truncate">
                    {{ hit.description }}
                  </span>
                </span>
                <span
                  v-if="hit.kind === 'field'"
                  class="shrink-0 text-2xs uppercase tracking-wider text-base-content/60"
                >
                  {{ t('settings.searchField') }}
                </span>
                <CornerDownLeft :size="13" class="shrink-0 text-base-content/55" />
              </button>
            </li>
          </ul>
        </div>

        <!-- Przegląd: ekran startowy ze wszystkimi sekcjami i zakładkami -->
        <div
          v-else-if="!activeTab"
          class="ui-page-content space-y-8"
          data-testid="settings-overview"
        >
          <section v-for="section in SETTINGS_SECTIONS" :key="section.id">
            <button
              type="button"
              class="group mb-3 flex items-center gap-2 rounded-field text-2xs font-semibold uppercase tracking-wider text-base-content/60 transition-colors hover:text-base-content"
              :data-testid="`settings-section-header-${section.id}`"
              @click="tabsOfSection(section.id)[0] && openTab(tabsOfSection(section.id)[0]!.id)"
            >
              <component :is="section.icon" :size="15" class="text-primary-text" />
              {{ t(section.labelKey) }}
              <ChevronRight
                :size="12"
                class="text-base-content/30 transition-colors group-hover:text-base-content/60"
              />
            </button>
            <div class="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(17rem,1fr))]">
              <button
                v-for="tab in tabsOfSection(section.id)"
                :key="tab.id"
                type="button"
                class="flex items-start p-4 fx-depth fx-noise rounded-box bg-base-100 border border-hairline text-left transition-colors hover:border-primary/40 hover:bg-base-content/5"
                :data-testid="`settings-overview-${tab.id}`"
                @click="openTab(tab.id)"
              >
                <span class="min-w-0">
                  <span class="block text-sm font-medium truncate">{{ t(tab.labelKey) }}</span>
                  <span class="block text-xs text-base-content/55 line-clamp-2 mt-0.5">
                    {{ t(tab.descKey) }}
                  </span>
                </span>
              </button>
            </div>
          </section>
        </div>

        <!-- Aktywna zakładka -->
        <div v-else :key="'tab-' + activeTab" class="ui-page-content">
          <!-- Powrót: przegląd → sekcja → zakładka. Wcześniej z otwartej zakładki
               nie było drogi do przeglądu poza ponownym klikaniem w rail. -->
          <nav
            class="mb-4 flex items-center gap-1 text-2xs text-base-content/50"
            :aria-label="t('settings.title')"
          >
            <button
              type="button"
              class="rounded-field px-1 py-0.5 transition-colors hover:bg-base-content/8 hover:text-base-content"
              data-testid="settings-breadcrumb-home"
              @click="goHome"
            >
              {{ t('settings.overview') }}
            </button>
            <template v-if="activeSectionItem">
              <ChevronRight :size="11" class="shrink-0" />
              <button
                type="button"
                class="rounded-field px-1 py-0.5 transition-colors hover:bg-base-content/8 hover:text-base-content"
                @click="goBackToSection"
              >
                {{ t(activeSectionItem.labelKey) }}
              </button>
            </template>
            <ChevronRight :size="11" class="shrink-0" />
            <span class="truncate px-1 text-base-content/70">{{ activeTabLabel }}</span>
          </nav>
          <header class="mb-6 flex items-start gap-3">
            <span
              v-if="activeTabMeta"
              class="grid place-items-center w-10 h-10 rounded-box bg-primary/10 text-primary-text shrink-0"
            >
              <component :is="activeTabMeta.icon" :size="20" />
            </span>
            <div class="min-w-0">
              <h2 class="text-lg font-bold tracking-tight">{{ activeTabLabel }}</h2>
              <p v-if="activeTabDesc" class="text-sm text-base-content/55 mt-0.5">
                {{ activeTabDesc }}
              </p>
            </div>
          </header>
          <div class="space-y-6">
            <component :is="SETTINGS_TAB_COMPONENTS[activeTab ?? '']" />
          </div>
        </div>
      </main>
    </div>

    <ExplorerPromptDialog
      v-if="promptVisible"
      :visible="promptVisible"
      :is-confirm="promptIsConfirm"
      :message="promptMessage"
      :value="promptValue"
      @confirm="promptConfirm"
      @cancel="promptCancel"
    />
  </div>
</template>
