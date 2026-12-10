import { createRouter, createWebHashHistory } from 'vue-router';
import { moduleManager } from '@renderer/modules/ModuleManager';

const ROUTE_MODULE_MAP: Record<string, string> = {
  home: 'home',
  player: 'player',
  audio: 'player',
  explorer: 'explorer',
  library: 'library',
  online: 'online',
  webcast: 'online',
  downloads: 'online',
  sources: 'sources',
  settings: 'settings',
  tools: 'tools',
  curator: 'library'
};

let _isSwitching = false;
let _pendingSwitch: string | null = null;

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@renderer/views/HomeView.vue'),
      meta: { title: 'Home', icon: 'home' }
    },
    {
      path: '/library',
      name: 'library',
      component: () => import('@renderer/views/LibraryView.vue'),
      meta: { title: 'Library', icon: 'library' }
    },
    {
      path: '/explorer',
      name: 'explorer',
      component: () => import('@renderer/views/ExplorerView.vue'),
      meta: { title: 'Explorer', icon: 'folder-open' }
    },
    {
      path: '/explorer/window/:id',
      name: 'explorer-window',
      component: () => import('@renderer/views/ExplorerWindowView.vue')
    },
    {
      path: '/image-viewer',
      name: 'image-viewer',
      component: () => import('@renderer/views/ImageViewerWindowView.vue')
    },
    {
      path: '/online',
      name: 'online',
      component: () => import('@renderer/views/OnlineView.vue'),
      meta: { title: 'Online', icon: 'radio' }
    },
    {
      path: '/youtube',
      redirect: '/online'
    },
    {
      path: '/webcast',
      name: 'webcast',
      component: () => import('@renderer/views/WebcastView.vue'),
      meta: { title: 'Webcast', icon: 'radio-tower' }
    },
    {
      path: '/downloads',
      name: 'downloads',
      component: () => import('@renderer/views/DownloadsView.vue'),
      meta: { title: 'Downloads', icon: 'download' }
    },
    {
      path: '/curator',
      name: 'curator',
      component: () => import('@renderer/views/CuratorView.vue'),
      meta: { title: 'Curator', icon: 'sparkles' }
    },
    {
      path: '/sources',
      name: 'sources',
      component: () => import('@renderer/views/SourcesView.vue'),
      meta: { title: 'Sources', icon: 'globe' }
    },
    {
      path: '/tools',
      name: 'tools',
      component: () => import('@renderer/views/ToolsView.vue'),
      meta: { title: 'Tools', icon: 'wrench' }
    },
    {
      path: '/tools/converter',
      name: 'tool-converter',
      component: () => import('@renderer/views/tools/ConverterToolView.vue'),
      meta: { title: 'Converter' }
    },
    {
      path: '/tools/video-clipper',
      name: 'tool-video-clipper',
      component: () => import('@renderer/views/tools/VideoClipperToolView.vue'),
      meta: { title: 'Video Clipper' }
    },
    {
      path: '/tools/video-concat',
      name: 'tool-video-concat',
      component: () => import('@renderer/views/tools/VideoConcatToolView.vue'),
      meta: { title: 'Video Concat' }
    },
    {
      path: '/tools/tag-editor',
      name: 'tool-tag-editor',
      component: () => import('@renderer/views/tools/TagEditorToolView.vue'),
      meta: { title: 'Tag Editor' }
    },
    {
      path: '/tools/image-studio',
      name: 'tool-image-studio',
      component: () => import('@renderer/views/tools/ImageStudioToolView.vue'),
      meta: { title: 'Image Studio' }
    },
    {
      path: '/tools/batch-images',
      name: 'tool-batch-images',
      component: () => import('@renderer/views/tools/BatchImagesToolView.vue'),
      meta: { title: 'Batch Images' }
    },
    {
      path: '/tools/history-export',
      name: 'tool-history-export',
      component: () => import('@renderer/views/tools/HistoryExportToolView.vue'),
      meta: { title: 'History Export' }
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@renderer/views/SettingsView.vue'),
      meta: { title: 'Settings', icon: 'settings' }
    },
    {
      path: '/player',
      name: 'player',
      component: () => import('@renderer/views/PlayerView.vue'),
      meta: { title: 'Player', icon: 'play' }
    },
    {
      path: '/audio',
      name: 'audio',
      component: () => import('@renderer/views/AudioView.vue'),
      meta: { title: 'Audio', icon: 'music' }
    }
  ]
});

router.beforeEach(async (to) => {
  const routeName = to.name as string;
  const moduleId = ROUTE_MODULE_MAP[routeName];
  if (!moduleId) return true;

  // Zapobiegaj rekurencji, gdy switchTo wywołuje nawigację (np. watch w App.vue)
  if (_isSwitching) {
    _pendingSwitch = routeName;
    return false;
  }

  _isSwitching = true;
  try {
    await moduleManager.switchTo(moduleId);
  } finally {
    _isSwitching = false;
  }

  // Jeśli podczas switchTo nastąpiła inna nawigacja, przekieruj
  if (_pendingSwitch && _pendingSwitch !== routeName) {
    const target = _pendingSwitch;
    _pendingSwitch = null;
    router.push({ name: target });
  } else {
    _pendingSwitch = null;
  }

  return true;
});

export default router;
