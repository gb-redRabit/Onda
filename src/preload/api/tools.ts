import type { OndaAPI } from '../../shared/ipc/api';
import type {
  BatchImageRequest,
  BatchImageResult,
  HistoryExportRequest,
  HistoryExportResult,
  ImageStudioEstimateRequest,
  ImageStudioEstimateResult,
  ImageStudioLoadResult,
  ImageStudioSaveRequest,
  ImageStudioSaveResult,
  MediaConvertRequest,
  MediaConvertResult,
  TagEditorFile,
  TagEditorWriteEntry,
  TagEditorWriteResult,
  VideoClipRequest,
  VideoClipThumbnailsRequest,
  VideoConcatRequest
} from '../../shared/types/tools';
import { tryInvoke } from '../ipc-transport';

export const toolsApi: Pick<
  OndaAPI,
  | 'convertMedia'
  | 'cancelMediaConvert'
  | 'clipVideo'
  | 'cancelVideoClip'
  | 'concatVideos'
  | 'cancelVideoConcat'
  | 'clipThumbnails'
  | 'tagEditorRead'
  | 'tagEditorWrite'
  | 'imageRead'
  | 'imageSave'
  | 'imageEstimate'
  | 'batchConvertImages'
  | 'cancelBatchImages'
  | 'exportHistory'
> = {
  convertMedia: (request: MediaConvertRequest): Promise<MediaConvertResult> =>
    tryInvoke('tools:convert', request),
  cancelMediaConvert: (jobId: string): Promise<boolean> => tryInvoke('tools:cancel', jobId),
  clipVideo: (request: VideoClipRequest): Promise<MediaConvertResult> =>
    tryInvoke('tools:clip', request),
  cancelVideoClip: (jobId: string): Promise<boolean> => tryInvoke('tools:clipCancel', jobId),
  concatVideos: (request: VideoConcatRequest): Promise<MediaConvertResult> =>
    tryInvoke('tools:concat', request),
  cancelVideoConcat: (jobId: string): Promise<boolean> => tryInvoke('tools:concatCancel', jobId),
  clipThumbnails: (request: VideoClipThumbnailsRequest) =>
    tryInvoke('tools:clipThumbnails', request),
  tagEditorRead: (paths: string[]): Promise<TagEditorFile[]> =>
    tryInvoke('tools:tagEditorRead', paths),
  tagEditorWrite: (entries: TagEditorWriteEntry[]): Promise<TagEditorWriteResult[]> =>
    tryInvoke('tools:tagEditorWrite', entries),
  imageRead: (path: string): Promise<ImageStudioLoadResult> => tryInvoke('tools:imageRead', path),
  imageSave: (request: ImageStudioSaveRequest): Promise<ImageStudioSaveResult> =>
    tryInvoke('tools:imageSave', request),
  imageEstimate: (request: ImageStudioEstimateRequest): Promise<ImageStudioEstimateResult> =>
    tryInvoke('tools:imageEstimate', request),
  batchConvertImages: (request: BatchImageRequest): Promise<BatchImageResult> =>
    tryInvoke('tools:batchImagesStart', request),
  cancelBatchImages: (jobId: string): Promise<boolean> =>
    tryInvoke('tools:batchImagesCancel', jobId),
  exportHistory: (request: HistoryExportRequest): Promise<HistoryExportResult> =>
    tryInvoke('tools:exportHistory', request)
};
