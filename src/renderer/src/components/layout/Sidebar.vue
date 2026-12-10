<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useOnlineStore } from '@renderer/stores/online';
import {
  Home,
  Disc3,
  FolderOpen,
  Download,
  Globe2,
  Library,
  Settings,
  ChevronLeft,
  ChevronRight,
  Rss,
  Tv,
  Sparkles,
  Wrench,
  ChevronDown,
  ChevronRight as ChevronRightSmall
} from '@lucide/vue';
import { useLibraryStore } from '@renderer/stores/library';
import { useSettingsStore } from '@renderer/stores/settings';
import SidebarPlaylists from './SidebarPlaylists.vue';
import SidebarQueuePreview from './SidebarQueuePreview.vue';
import { groupLabel } from '@renderer/utils/libraryLabels';

const router = useRouter();
const route = useRoute();
const { t } = useI18n();
const library = useLibraryStore();
const settings = useSettingsStore();
const collapsed = ref(settings.appearance.sidebarCollapsed);
const width = ref(220);
const isResizing = ref(false);
const albumsExpanded = ref(true);

watch(collapsed, (val) => {
  settings.updateAppearance({ sidebarCollapsed: val });
});
watch(
  () => settings.appearance.sidebarCollapsed,
  (val) => {
    collapsed.value = val;
  }
);

// Mruga ikoną nawigacji Pobierania, gdy nowe zadanie dołączy do kolejki — nie
// ma znaczenia, który widok je dodał (Online, Źródła, Zapisane/Webcast...). Pierwsza
// synchronizacja (przywrócenie kolejki przy starcie) jest połykana jako punkt odniesienia.
const yt = useOnlineStore();
const downloadBlink = ref(false);
let blinkTimer: number | undefined;
let prevQueueLen: number | null = null;
watch(
  () => yt.downloads.length,
  (len) => {
    if (prevQueueLen === null) {
      prevQueueLen = len;
      return;
    }
    if (len > prevQueueLen) {
      downloadBlink.value = true;
      window.clearTimeout(blinkTimer);
      blinkTimer = window.setTimeout(() => {
        downloadBlink.value = false;
      }, 1800);
    }
    prevQueueLen = len;
  }
);

interface NavEntry {
  label: string;
  icon: unknown;
  route: string;
  blink?: boolean;
}

const navItems = computed<NavEntry[]>(() => [
  { label: t('nav.home'), icon: Home, route: '/' },
  { label: t('nav.library'), icon: Library, route: '/library' },
  { label: t('nav.explorer'), icon: FolderOpen, route: '/explorer' },
  { label: t('nav.online'), icon: Globe2, route: '/online' },
  { label: t('nav.sources'), icon: Rss, route: '/sources' },
  { label: t('nav.webcast'), icon: Tv, route: '/webcast' },
  { label: t('nav.downloads'), icon: Download, route: '/downloads', blink: downloadBlink.value },
  { label: t('nav.curator'), icon: Sparkles, route: '/curator' }
]);

function onResizeStart(e: MouseEvent) {
  isResizing.value = true;
  const startX = e.clientX;
  const startW = width.value;

  function onMove(ev: MouseEvent) {
    const delta = ev.clientX - startX;
    width.value = Math.max(160, Math.min(400, startW + delta));
  }
  function onUp() {
    isResizing.value = false;
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
  }
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}
</script>

<template>
  <div class="relative shrink-0 h-full self-stretch">
    <aside
      class="bg-base-100/(--glass-alpha) border-r border-hairline/80 flex flex-col overflow-hidden transition-[width] duration-150 h-full"
      :style="{ width: (collapsed ? 54 : width) + 'px' }"
    >
      <nav class="flex-1 p-2 space-y-0.5 overflow-y-auto">
        <button
          v-for="item in navItems"
          :key="item.label"
          type="button"
          class="relative w-full flex items-center gap-3 px-3 py-2.5 rounded-field text-sm font-medium transition-colors"
          :aria-label="item.label"
          :title="collapsed ? item.label : undefined"
          :aria-current="route.path === item.route ? 'page' : undefined"
          :class="
            route.path === item.route
              ? 'bg-primary/14 text-primary-text font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.75 before:rounded-full before:bg-primary'
              : 'text-base-content/65 hover:bg-base-content/8 hover:text-base-content'
          "
          @click="router.push(item.route)"
        >
          <component
            :is="item.icon"
            :size="18"
            class="shrink-0"
            :class="{ 'animate-download-blink text-primary-text': item.blink }"
          />
          <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
        </button>

        <!-- sekcja playlist -->
        <template v-if="!collapsed">
          <SidebarPlaylists v-if="settings.appearance.showPlaylists" />

          <!-- sekcja albumów -->
          <div v-if="settings.appearance.showAlbums" class="pt-1">
            <button
              type="button"
              class="w-full flex items-center gap-2 px-3 py-1.5 text-2xs font-medium text-base-content/50 uppercase tracking-wider hover:text-base-content/70 transition-colors"
              @click="albumsExpanded = !albumsExpanded"
            >
              <ChevronDown v-if="albumsExpanded" :size="12" />
              <ChevronRightSmall v-else :size="12" />
              <span>{{ $t('library.albums') }}</span>
              <span class="ml-auto text-base-content/60">{{ library.albums.length }}</span>
            </button>
            <div v-if="albumsExpanded" class="mt-1 space-y-0.5">
              <div
                v-for="[album, tracks] in library.albums"
                :key="album"
                v-activate
                class="group flex items-center gap-2 px-3 py-2 rounded-field text-xs text-base-content/70 hover:bg-base-content/8 hover:text-base-content transition-colors cursor-pointer"
                @click="router.push('/library?album=' + encodeURIComponent(album))"
              >
                <Disc3 :size="13" class="shrink-0 text-primary-text/70" />
                <span class="truncate flex-1">{{ groupLabel(album, $t) }}</span>
                <span class="text-2xs text-base-content/50">{{ tracks.length }}</span>
              </div>
            </div>
          </div>
        </template>
      </nav>

      <SidebarQueuePreview v-if="!collapsed" />

      <div class="p-2 space-y-0.5 border-t border-hairline/60">
        <button
          type="button"
          class="relative w-full flex items-center gap-3 px-3 py-2 rounded-field text-sm font-medium transition-colors"
          :aria-label="$t('nav.tools')"
          :aria-current="route.path === '/tools' ? 'page' : undefined"
          :class="
            route.path === '/tools'
              ? 'bg-primary/14 text-primary-text font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.75 before:rounded-full before:bg-primary'
              : 'text-base-content/65 hover:bg-base-content/8 hover:text-base-content'
          "
          @click="router.push('/tools')"
        >
          <Wrench :size="18" class="shrink-0" />
          <span v-if="!collapsed">{{ $t('nav.tools') }}</span>
        </button>
        <button
          type="button"
          class="relative w-full flex items-center gap-3 px-3 py-2 rounded-field text-sm font-medium transition-colors"
          :aria-label="$t('nav.settings')"
          :aria-current="route.path === '/settings' ? 'page' : undefined"
          :class="
            route.path === '/settings'
              ? 'bg-primary/14 text-primary-text font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.75 before:rounded-full before:bg-primary'
              : 'text-base-content/65 hover:bg-base-content/8 hover:text-base-content'
          "
          @click="router.push('/settings')"
        >
          <Settings :size="18" class="shrink-0" />
          <span v-if="!collapsed">{{ $t('nav.settings') }}</span>
        </button>
        <button
          type="button"
          class="w-full flex items-center gap-3 px-3 py-2 rounded-field text-sm text-base-content/50 hover:bg-base-content/8 hover:text-base-content/75 transition-colors"
          :aria-label="collapsed ? $t('nav.expand') : $t('nav.collapse')"
          @click="collapsed = !collapsed"
        >
          <ChevronRight v-if="collapsed" :size="18" class="shrink-0" />
          <ChevronLeft v-else :size="18" class="shrink-0" />
          <span v-if="!collapsed">{{ $t('nav.collapse') }}</span>
        </button>
      </div>
    </aside>

    <!-- uchwyt zmiany rozmiaru -->
    <div
      v-if="!collapsed"
      class="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/40 transition-colors z-10"
      :class="{ 'bg-primary/40': isResizing }"
      @mousedown.prevent="onResizeStart"
    />
  </div>
</template>
