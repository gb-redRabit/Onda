export const TOOL_DEFINITIONS = {
  converter: {
    route: '/tools/converter',
    title: 'Converter',
    width: 1000,
    height: 760,
    minWidth: 720,
    minHeight: 560
  },
  'video-clipper': {
    route: '/tools/video-clipper',
    title: 'Video Clipper',
    width: 1200,
    height: 820,
    minWidth: 900,
    minHeight: 600
  },
  'video-concat': {
    route: '/tools/video-concat',
    title: 'Video Concat',
    width: 920,
    height: 720,
    minWidth: 720,
    minHeight: 520
  },
  'tag-editor': {
    route: '/tools/tag-editor',
    title: 'Tag Editor',
    width: 1100,
    height: 780,
    minWidth: 860,
    minHeight: 560
  },
  'image-studio': {
    route: '/tools/image-studio',
    title: 'Image Studio',
    width: 1240,
    height: 840,
    minWidth: 960,
    minHeight: 640
  },
  'batch-images': {
    route: '/tools/batch-images',
    title: 'Batch Images',
    width: 1000,
    height: 760,
    minWidth: 760,
    minHeight: 560
  },
  'history-export': {
    route: '/tools/history-export',
    title: 'History Export',
    width: 760,
    height: 640,
    minWidth: 620,
    minHeight: 520
  }
} as const;

export type ToolId = keyof typeof TOOL_DEFINITIONS;
export const TOOL_IDS = Object.keys(TOOL_DEFINITIONS) as ToolId[];

export * from './tool-specs';
import { BATCH_IMAGES_MAX_FILES, TAG_EDITOR_MAX_FILES, type ToolInputSpec } from './tool-specs';

export interface ToolWindowContext {
  toolId: ToolId;
  params: Record<string, unknown>;
}

export interface ToolMessageInput {
  type: string;
  payload?: unknown;
}

export interface ToolMessage extends ToolMessageInput {
  toolId: ToolId;
}

// Wspólne listy rozszerzeń wejścia narzędzi. Trzymamy je tutaj, żeby menu
// kontekstowe Eksploratora i same narzędzia korzystały z jednego źródła.
export const CONVERTER_AUDIO_EXTS = [
  'mp3',
  'flac',
  'wav',
  'ogg',
  'opus',
  'aac',
  'm4a',
  'wma'
] as const;
export const VIDEO_TOOL_EXTS = [
  'mp4',
  'mkv',
  'webm',
  'avi',
  'mov',
  'wmv',
  'flv',
  'm4v',
  'ts'
] as const;
export const TAG_AUDIO_EXTS = [
  'mp3',
  'flac',
  'm4a',
  'm4b',
  'ogg',
  'oga',
  'opus',
  'wav',
  'aac',
  'wma',
  'aiff',
  'ape'
] as const;
export const IMAGE_TOOL_EXTS = [
  'png',
  'jpg',
  'jpeg',
  'webp',
  'avif',
  'gif',
  'bmp',
  'tif',
  'tiff',
  'heic',
  'heif'
] as const;

/** Wejście plikowe narzędzia; brak wpisu = narzędzie nie przyjmuje plików. */
export const TOOL_INPUTS: Partial<Record<ToolId, ToolInputSpec>> = {
  converter: {
    kinds: ['audio', 'video'],
    extensions: { audio: CONVERTER_AUDIO_EXTS, video: VIDEO_TOOL_EXTS },
    multiple: true,
    maxFiles: 500
  },
  'video-clipper': {
    kinds: ['video'],
    extensions: { video: VIDEO_TOOL_EXTS },
    multiple: false,
    maxFiles: 1
  },
  'video-concat': {
    kinds: ['video'],
    extensions: { video: VIDEO_TOOL_EXTS },
    multiple: true,
    maxFiles: 500
  },
  'tag-editor': {
    kinds: ['audio'],
    extensions: { audio: TAG_AUDIO_EXTS },
    multiple: true,
    maxFiles: TAG_EDITOR_MAX_FILES
  },
  'image-studio': {
    kinds: ['image'],
    extensions: { image: IMAGE_TOOL_EXTS },
    multiple: false,
    maxFiles: 1
  },
  'batch-images': {
    kinds: ['image'],
    extensions: { image: IMAGE_TOOL_EXTS },
    multiple: true,
    maxFiles: BATCH_IMAGES_MAX_FILES
  }
};

/** Klucze i18n tytułów narzędzi (wspólne dla huba i menu kontekstowego). */
export const TOOL_TITLE_KEYS: Record<ToolId, string> = {
  converter: 'tools.converterTitle',
  'video-clipper': 'tools.videoClipperTitle',
  'video-concat': 'tools.videoConcatTitle',
  'tag-editor': 'tools.tagEditorTitle',
  'image-studio': 'tools.imageStudioTitle',
  'batch-images': 'tools.batchImagesTitle',
  'history-export': 'tools.historyExportTitle'
};
