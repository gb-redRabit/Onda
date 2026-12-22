import type { OndaAPI } from '../../shared/ipc/api';
import { tryInvoke } from '../ipc-transport';

export const mediaApi: Pick<
  OndaAPI,
  | 'getCover'
  | 'getCoverStill'
  | 'getDuration'
  | 'getDurations'
  | 'getVideoFps'
  | 'saveScreenshot'
  | 'writeTags'
  | 'renameFile'
  | 'writeCover'
  | 'readCover'
  | 'openImageDialog'
  | 'openSubtitleDialog'
  | 'checkAudioCodec'
  | 'transcodeAudio'
  | 'transcodeAudioChunk'
  | 'transcodeVideo'
  | 'grantMediaAccess'
> = {
  getCover: (
    filePath: string,
    size?: number
  ): Promise<{ type: 'video' | 'image' | null; data: string | null }> =>
    tryInvoke('media:getCover', filePath, size),
  getCoverStill: (
    filePath: string,
    size?: number
  ): Promise<{ type: 'image' | null; data: string | null }> =>
    tryInvoke('media:getCoverStill', filePath, size),
  getDuration: (filePath: string): Promise<number> => tryInvoke('media:getDuration', filePath),
  getVideoFps: (filePath: string): Promise<number> => tryInvoke('media:getVideoFps', filePath),
  saveScreenshot: (
    videoPath: string,
    data: number[],
    timeSec: number
  ): Promise<{ success: boolean; path?: string; error?: string }> =>
    tryInvoke('media:saveScreenshot', videoPath, data, timeSec),
  getDurations: (paths: string[]): Promise<Record<string, number>> =>
    tryInvoke('media:batchDurations', paths),
  writeTags: (
    filePath: string,
    tags: Record<string, string | undefined>
  ): Promise<{ success: boolean; error?: string }> => tryInvoke('media:writeTags', filePath, tags),
  renameFile: (
    oldPath: string,
    newName: string
  ): Promise<{ success: boolean; error?: string; newPath?: string }> =>
    tryInvoke('media:renameFile', oldPath, newName),
  writeCover: (
    filePath: string,
    imageSource: number[] | string
  ): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('media:writeCover', filePath, imageSource),
  readCover: (filePath: string): Promise<{ mime?: string; data?: number[] } | null> =>
    tryInvoke('media:readCover', filePath),
  openImageDialog: (): Promise<{ canceled: boolean; filePaths: string[] }> =>
    tryInvoke('dialog:openImage'),
  openSubtitleDialog: (): Promise<{ canceled: boolean; filePaths: string[] }> =>
    tryInvoke('dialog:openSubtitle'),
  checkAudioCodec: (filePath: string): Promise<{ codec: string; supported: boolean } | null> =>
    tryInvoke('media:checkAudioCodec', filePath),
  transcodeAudio: (filePath: string): Promise<string | null> =>
    tryInvoke('media:transcodeAudio', filePath),
  transcodeAudioChunk: (
    filePath: string,
    startTime: number,
    duration: number
  ): Promise<string | null> =>
    tryInvoke('media:transcodeAudioChunk', filePath, startTime, duration),
  transcodeVideo: (filePath: string): Promise<string | null> =>
    tryInvoke('media:transcodeVideo', filePath),
  grantMediaAccess: (filePath: string): Promise<boolean> => tryInvoke('media:grantAccess', filePath)
};
