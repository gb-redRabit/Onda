import { ref } from 'vue';
import { getDroppedFilePaths } from '@renderer/utils/fileDrag';
import type { ImageStudioLoadResult } from '@shared/types/tools';

interface ImageStudioSourceOptions {
  t: (key: string) => string;
  /** Wywoływane po rozpoczęciu ładowania nowego pliku (np. reset statusu okładki). */
  onStart: () => void;
  /** Wywoływane po zdekodowaniu obrazu, przed wyrenderowaniem podglądu. */
  onLoaded: (path: string, result: ImageStudioLoadResult) => Promise<void> | void;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|avif|gif|bmp|tiff?|heic|heif)$/i;

/** Wczytywanie obrazu źródłowego w Studio obrazów (dialog, drag&drop, bridge). */
export function useImageStudioSource(options: ImageStudioSourceOptions) {
  const sourcePath = ref('');
  const sourceBytes = ref(0);
  const sourceFormat = ref('');
  const sourceWidth = ref(0);
  const sourceHeight = ref(0);
  const image = ref<HTMLImageElement | null>(null);
  const loading = ref(false);
  const errorMsg = ref('');

  function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = dataUrl;
    });
  }

  async function loadPath(path: string): Promise<void> {
    if (!path) return;
    loading.value = true;
    errorMsg.value = '';
    options.onStart();
    try {
      const result: ImageStudioLoadResult = await window.api.imageRead(path);
      if (!result.success || !result.dataUrl || !result.width || !result.height) {
        errorMsg.value = result.error || options.t('tools.imageStudioLoadFailed');
        return;
      }
      sourcePath.value = path;
      sourceBytes.value = result.bytes ?? 0;
      sourceFormat.value = result.format ?? '';
      sourceWidth.value = result.width;
      sourceHeight.value = result.height;
      image.value = await loadImageElement(result.dataUrl);
      await options.onLoaded(path, result);
    } catch (error) {
      errorMsg.value = error instanceof Error ? error.message : String(error);
    } finally {
      loading.value = false;
    }
  }

  async function pickImage(): Promise<void> {
    const result = (await window.api.invoke('dialog:openImage')) as {
      canceled: boolean;
      filePaths: string[];
    };
    const path = result.filePaths?.[0];
    if (!result.canceled && path) await loadPath(path);
  }

  function onDropImage(event: DragEvent): void {
    const paths = getDroppedFilePaths(event.dataTransfer);
    const imagePath = paths.find((path) => IMAGE_EXT_RE.test(path));
    if (imagePath) void loadPath(imagePath);
  }

  return {
    sourcePath,
    sourceBytes,
    sourceFormat,
    sourceWidth,
    sourceHeight,
    image,
    loading,
    errorMsg,
    loadPath,
    pickImage,
    onDropImage
  };
}
