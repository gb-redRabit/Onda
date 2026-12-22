import { computed, ref, watch, type Ref } from 'vue';
import { getDroppedFilePaths } from '@renderer/utils/fileDrag';
import { filesForTool, toolContextPaths } from '@shared/tool-input';
import {
  VIDEO_TOOL_EXTS,
  type ToolWindowContext,
  type VideoClipContainer
} from '@shared/types/tools';
import { toMediaServerUrl } from '@renderer/utils/mediaUrl';
import { extensionOf } from '@renderer/utils/videoClipper';

const VIDEO_EXTS = new Set<string>(VIDEO_TOOL_EXTS);

interface VideoClipperSourceOptions {
  t: (key: string) => string;
  context: Ref<ToolWindowContext | null>;
  busy: Ref<boolean>;
  videoEl: Ref<HTMLVideoElement | null>;
  videoPath: Ref<string>;
  duration: Ref<number>;
  videoFps: Ref<number>;
  container: Ref<VideoClipContainer>;
  currentTime: Ref<number>;
  startSec: Ref<number>;
  endSec: Ref<number>;
  isPlaying: Ref<boolean>;
  resetExportState: () => void;
  onDurationReset: () => void;
  clearThumbnails: () => void;
  cancelThumbnails: () => void;
  cancelFrameStrip: () => void;
}

/** Wczytywanie i wybór filmu w Video Clipperze (dialog, drop, kontekst narzędzia). */
export function useVideoClipperSource(options: VideoClipperSourceOptions) {
  const { t, context, busy, videoEl, videoPath, duration, videoFps, container } = options;
  const { currentTime, startSec, endSec, isPlaying } = options;
  const videoLoading = ref(false);
  const videoUrl = computed(() => (videoPath.value ? toMediaServerUrl(videoPath.value) : ''));

  async function loadVideo(path: string): Promise<void> {
    videoLoading.value = path !== '';
    try {
      if (path) {
        try {
          await window.api.invoke('media:grantAccess', path);
        } catch {
          // Podgląd może się nie załadować, ale eksport nadal sprawdzi ścieżkę w main.
        }
      }
      options.cancelThumbnails();
      options.cancelFrameStrip();
      options.clearThumbnails();
      videoPath.value = path;
      const ext = extensionOf(path);
      container.value = ext === 'webm' || ext === 'mkv' ? 'mkv' : 'mp4';
      duration.value = 0;
      videoFps.value = 30;
      options.onDurationReset();
      currentTime.value = 0;
      startSec.value = 0;
      endSec.value = 0;
      options.resetExportState();
      isPlaying.value = false;
    } finally {
      videoLoading.value = false;
    }
  }

  async function pickVideo(): Promise<void> {
    if (busy.value) return;
    const result = (await window.api.invoke('dialog:openFile', {
      properties: ['openFile'],
      filters: [{ name: t('tools.video'), extensions: [...VIDEO_EXTS] }]
    })) as { canceled: boolean; filePaths: string[] };
    if (!result.canceled && result.filePaths[0]) await loadVideo(result.filePaths[0]);
  }

  function onDrop(event: DragEvent): void {
    if (busy.value) return;
    const path = getDroppedFilePaths(event.dataTransfer).find((candidate) =>
      VIDEO_EXTS.has(extensionOf(candidate))
    );
    if (path) void loadVideo(path);
  }

  function clearVideo(): void {
    if (busy.value) return;
    videoEl.value?.pause();
    void loadVideo('');
  }

  let appliedContextKey = '';
  // Nowe zaznaczenie w Eksploratorze podmienia wczytany film.
  watch(
    () => context.value,
    () => {
      if (busy.value) return;
      const path = filesForTool('video-clipper', toolContextPaths(context.value))[0];
      if (!path || path === appliedContextKey) return;
      appliedContextKey = path;
      void loadVideo(path);
    },
    { immediate: true }
  );

  return { videoLoading, videoUrl, loadVideo, pickVideo, onDrop, clearVideo };
}
