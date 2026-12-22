import type { OndaAPI } from '../../shared/ipc/api';
import type { PipSubtitleData } from '../../shared/types/pip';
import { tryInvoke } from '../ipc-transport';

export const pipApi: Pick<
  OndaAPI,
  | 'pipStart'
  | 'pipStop'
  | 'pipRestore'
  | 'pipPreviewStart'
  | 'pipPreviewStop'
  | 'pipPreviewUpdate'
  | 'pipPreload'
  | 'pipLoadTrack'
  | 'pipUpdateSubtitle'
  | 'audioPipShow'
  | 'audioPipPrewarm'
  | 'audioPipHide'
  | 'audioPipRelease'
  | 'audioPipAutoHide'
  | 'audioPipUpdate'
  | 'audioPipPreviewStart'
  | 'audioPipPreviewStop'
  | 'audioPipPreviewUpdate'
> = {
  pipStart: async (
    videoSrc: string,
    settings?: {
      position?: string;
      width?: number;
      height?: number;
      startTime?: number;
      subtitle?: PipSubtitleData | null;
    }
  ): Promise<boolean> => {
    const r = await tryInvoke('pip:start', videoSrc, settings);
    return !!r;
  },
  pipStop: async (): Promise<boolean> => {
    const r = await tryInvoke('pip:stop');
    return !!r;
  },
  pipRestore: async (): Promise<boolean> => {
    const r = await tryInvoke('pip:restore');
    return !!r;
  },
  pipPreviewStart: async (opts: {
    position?: string;
    width?: number;
    height?: number;
  }): Promise<boolean> => {
    const r = await tryInvoke('pip:previewStart', opts);
    return !!r;
  },
  pipPreviewStop: async (): Promise<boolean> => {
    const r = await tryInvoke('pip:previewStop');
    return !!r;
  },
  pipPreviewUpdate: async (opts: {
    position?: string;
    width?: number;
    height?: number;
  }): Promise<boolean> => {
    const r = await tryInvoke('pip:previewUpdate', opts);
    return !!r;
  },
  pipPreload: async (videoSrc: string, subtitleData: PipSubtitleData | null): Promise<void> => {
    await tryInvoke('pip:preload', videoSrc, subtitleData);
  },
  pipLoadTrack: async (videoSrc: string, subtitleData: PipSubtitleData | null): Promise<void> => {
    await tryInvoke('pip:loadtrack', videoSrc, subtitleData);
  },
  pipUpdateSubtitle: async (data: PipSubtitleData | null): Promise<void> => {
    await tryInvoke('pip:updateSubtitle', data);
  },
  audioPipShow: async (
    state: Record<string, unknown>,
    opts?: { dock?: string; cornerElements?: string[]; edgeElements?: string[]; autoHide?: boolean }
  ): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:show', state, opts);
    return !!r;
  },
  audioPipPrewarm: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:prewarm');
    return !!r;
  },
  audioPipHide: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:hide');
    return !!r;
  },
  audioPipRelease: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:release');
    return !!r;
  },
  audioPipAutoHide: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:autoHide');
    return !!r;
  },
  audioPipUpdate: async (
    state: Record<string, unknown>,
    opts?: { dock?: string; cornerElements?: string[]; edgeElements?: string[]; autoHide?: boolean }
  ): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:update', state, opts);
    return !!r;
  },
  audioPipPreviewStart: async (opts?: {
    dock?: string;
    cornerElements?: string[];
    edgeElements?: string[];
    autoHide?: boolean;
  }): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:previewStart', opts);
    return !!r;
  },
  audioPipPreviewStop: async (): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:previewStop');
    return !!r;
  },
  audioPipPreviewUpdate: async (opts?: {
    dock?: string;
    cornerElements?: string[];
    edgeElements?: string[];
    autoHide?: boolean;
  }): Promise<boolean> => {
    const r = await tryInvoke('audio-pip:previewUpdate', opts);
    return !!r;
  }
};
