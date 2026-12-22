import { onBeforeUnmount, onMounted } from 'vue';

interface VideoClipperControlActions {
  togglePlay: () => void | Promise<void>;
  seekBy: (seconds: number) => void;
  seekByFrames: (frames: number) => void;
  setStart: () => void;
  setEnd: () => void;
  zoomBy: (direction: number) => void;
}

interface VideoClipperControlsOptions {
  actions: VideoClipperControlActions;
  onResize: () => void;
  onUnmount: () => void;
}

/** Globalne skróty klawiszowe i nasłuch resize dla Video Clippera. */
export function useVideoClipperControls(options: VideoClipperControlsOptions) {
  const { actions } = options;

  function onGlobalKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)) return;
    if (event.code === 'Space') {
      event.preventDefault();
      void actions.togglePlay();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      if (event.altKey) {
        actions.seekByFrames(direction * (event.shiftKey ? 10 : 1));
      } else {
        actions.seekBy(direction);
      }
    } else if (event.key === '[') {
      event.preventDefault();
      actions.setStart();
    } else if (event.key === ']') {
      event.preventDefault();
      actions.setEnd();
    } else if (
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'i'
    ) {
      event.preventDefault();
      actions.setStart();
    } else if (
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'o'
    ) {
      event.preventDefault();
      actions.setEnd();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      actions.zoomBy(1);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      actions.zoomBy(-1);
    }
  }

  onMounted(() => {
    document.addEventListener('keydown', onGlobalKeydown);
    window.addEventListener('resize', options.onResize);
  });

  onBeforeUnmount(() => {
    document.removeEventListener('keydown', onGlobalKeydown);
    window.removeEventListener('resize', options.onResize);
    options.onUnmount();
  });
}
