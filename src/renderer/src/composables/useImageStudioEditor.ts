import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToolBridge } from '@renderer/composables/useToolBridge';
import { useImageStudioOutput } from '@renderer/composables/useImageStudioOutput';
import {
  useImageStudioInteraction,
  type StudioTool
} from '@renderer/composables/useImageStudioInteraction';
import {
  useImageStudioCanvas,
  type ImageStudioAdjustments
} from '@renderer/composables/useImageStudioCanvas';
import { useImageStudioSource } from '@renderer/composables/useImageStudioSource';
import { filesForTool, toolContextPaths } from '@shared/tool-input';
import {
  MAX_OUTPUT_DIMENSION,
  computeAspectCrop,
  extensionForFormat,
  suggestOutputPath,
  type Annotation,
  type Aspect,
  type CropRect
} from '@renderer/utils/imageStudio';
import type { ImageStudioLoadResult } from '@shared/types/tools';

export function useImageStudioEditor() {
  type Tool = StudioTool;
  const MAX_PREVIEW_W = 720;
  const MAX_PREVIEW_H = 540;

  const { t } = useI18n();
  const { context } = useToolBridge();

  const rotation = ref(0);
  const flipH = ref(false);
  const flipV = ref(false);

  const adjust = reactive<ImageStudioAdjustments>({
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temperature: 0,
    sharpen: 0
  });

  const crop = reactive<CropRect>({ x: 0, y: 0, w: 0, h: 0 });
  const aspect = ref<Aspect>('free');

  const annotations = ref<Annotation[]>([]);
  const tool = ref<Tool>('crop');
  const color = ref('#ff3b30');
  const strokeWidth = ref(8);
  const textValue = ref('');

  const outputWidth = ref(0);
  const canvasRef = ref<HTMLCanvasElement | null>(null);
  const selectedId = ref<string | null>(null);

  const {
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
  } = useImageStudioSource({
    t,
    onStart: () => {
      coverStatus.value = '';
    },
    onLoaded: onImageLoaded
  });

  const orientedW = computed(() =>
    rotation.value % 180 === 0 ? sourceWidth.value : sourceHeight.value
  );
  const orientedH = computed(() =>
    rotation.value % 180 === 0 ? sourceHeight.value : sourceWidth.value
  );
  const previewScale = computed(() => {
    if (!orientedW.value || !orientedH.value) return 1;
    return Math.min(MAX_PREVIEW_W / orientedW.value, MAX_PREVIEW_H / orientedH.value);
  });
  const previewW = computed(() => Math.max(1, Math.round(orientedW.value * previewScale.value)));
  const previewH = computed(() => Math.max(1, Math.round(orientedH.value * previewScale.value)));
  const outputHeight = computed(() => {
    if (!crop.w || !crop.h || !outputWidth.value) return 0;
    return Math.max(1, Math.round((outputWidth.value * crop.h) / crop.w));
  });
  const hasImage = computed(() => !!image.value);
  const selectedWidth = computed(
    () => annotations.value.find((annotation) => annotation.id === selectedId.value)?.width ?? null
  );

  const {
    outputFormat,
    quality,
    outputPath,
    estimatedBytes,
    savedBytes,
    savedPath,
    saving,
    estimating,
    coverAudioPath,
    coverStatus,
    coverOk,
    estimateSize,
    scheduleEstimate,
    save,
    pickOutputDir,
    pickCoverAudio,
    setAsCover
  } = useImageStudioOutput({
    renderCanvas: () => renderExportCanvas(MAX_OUTPUT_DIMENSION),
    errorMsg,
    t
  });

  const { invalidateBaseCache, renderPreview, renderExportCanvas } = useImageStudioCanvas({
    canvasRef,
    image,
    sourceWidth,
    sourceHeight,
    rotation,
    flipH,
    flipV,
    adjust,
    crop,
    annotations,
    selectedId,
    tool,
    previewW,
    previewH,
    previewScale,
    orientedW,
    orientedH,
    outputWidth
  });

  const {
    cropCursor,
    pointerToImage,
    updateCropFromDrag,
    hitCropHandle,
    resizeCrop,
    updateCursor,
    deleteSelected,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    undoAnnotation,
    clearAnnotations
  } = useImageStudioInteraction({
    canvasRef,
    image,
    crop,
    aspect,
    annotations,
    tool,
    color,
    strokeWidth,
    textValue,
    selectedId,
    orientedW,
    orientedH,
    previewScale,
    outputWidth,
    renderPreview,
    scheduleEstimate
  });

  function resetCropToFull(): void {
    crop.x = 0;
    crop.y = 0;
    crop.w = orientedW.value;
    crop.h = orientedH.value;
    outputWidth.value = Math.min(crop.w, MAX_OUTPUT_DIMENSION);
  }

  async function onImageLoaded(path: string, _result: ImageStudioLoadResult): Promise<void> {
    rotation.value = 0;
    flipH.value = false;
    flipV.value = false;
    annotations.value = [];
    resetCropToFull();
    outputPath.value = suggestOutputPath(path, outputFormat.value);
    savedPath.value = '';
    savedBytes.value = null;
    estimatedBytes.value = null;
    invalidateBaseCache();
    await nextTick();
    renderPreview();
  }

  function applyAspect(): void {
    if (!orientedW.value || !orientedH.value) return;
    const next = computeAspectCrop(aspect.value, orientedW.value, orientedH.value);
    if (!next) {
      resetCropToFull();
    } else {
      crop.x = next.x;
      crop.y = next.y;
      crop.w = next.w;
      crop.h = next.h;
      outputWidth.value = Math.min(Math.round(next.w), MAX_OUTPUT_DIMENSION);
    }
    renderPreview();
    scheduleEstimate();
  }

  function rotateBy(direction: 1 | -1): void {
    rotation.value = (rotation.value + direction * 90 + 360) % 360;
    annotations.value = [];
    resetCropToFull();
    renderPreview();
    scheduleEstimate();
  }

  function toggleFlip(axis: 'h' | 'v'): void {
    if (axis === 'h') flipH.value = !flipH.value;
    else flipV.value = !flipV.value;
    annotations.value = [];
    renderPreview();
    scheduleEstimate();
  }

  watch(
    () => context.value,
    (ctx) => {
      const path = filesForTool('image-studio', toolContextPaths(ctx))[0] ?? '';
      if (path && path !== sourcePath.value) void loadPath(path);
    },
    { immediate: true }
  );

  watch(
    adjust,
    () => {
      renderPreview();
      scheduleEstimate();
    },
    { deep: true }
  );

  watch([color, strokeWidth], () => {
    const selected = annotations.value.find((item) => item.id === selectedId.value);
    if (!selected) return;
    selected.color = color.value;
    selected.width = strokeWidth.value;
    renderPreview();
    scheduleEstimate();
  });

  watch([outputFormat, quality, outputWidth], () => {
    if (outputFormat.value) {
      outputPath.value = outputPath.value.replace(
        /\.(png|jpe?g|webp|avif)$/i,
        `.${extensionForFormat(outputFormat.value)}`
      );
    }
    scheduleEstimate();
  });

  return {
    t,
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
    onDropImage,
    orientedW,
    orientedH,
    previewScale,
    previewW,
    previewH,
    outputHeight,
    outputWidth,
    hasImage,
    selectedWidth,
    outputFormat,
    quality,
    outputPath,
    estimatedBytes,
    savedBytes,
    savedPath,
    saving,
    estimating,
    coverAudioPath,
    coverStatus,
    coverOk,
    estimateSize,
    scheduleEstimate,
    save,
    pickOutputDir,
    pickCoverAudio,
    setAsCover,
    cropCursor,
    pointerToImage,
    updateCropFromDrag,
    hitCropHandle,
    resizeCrop,
    updateCursor,
    deleteSelected,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    undoAnnotation,
    clearAnnotations,
    adjust,
    crop,
    aspect,
    annotations,
    tool,
    color,
    strokeWidth,
    textValue,
    canvasRef,
    selectedId,
    applyAspect,
    rotateBy,
    toggleFlip,
    renderPreview
  };
}
