import type { ComputedRef, Ref } from 'vue';
import type { Annotation, CropRect } from '@renderer/utils/imageStudio';
import type { StudioTool } from './useImageStudioInteraction';
import {
  drawAnnotations,
  drawCropOverlay,
  renderBaseCanvas,
  renderExportCanvas as renderExportCanvasIn
} from '@renderer/utils/imageStudioCanvas';

export interface ImageStudioAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  sharpen: number;
}

interface ImageStudioCanvasOptions {
  canvasRef: Ref<HTMLCanvasElement | null>;
  image: Ref<HTMLImageElement | null>;
  sourceWidth: Ref<number>;
  sourceHeight: Ref<number>;
  rotation: Ref<number>;
  flipH: Ref<boolean>;
  flipV: Ref<boolean>;
  adjust: ImageStudioAdjustments;
  crop: CropRect;
  annotations: Ref<Annotation[]>;
  selectedId: Ref<string | null>;
  tool: Ref<StudioTool>;
  previewW: ComputedRef<number>;
  previewH: ComputedRef<number>;
  previewScale: ComputedRef<number>;
  orientedW: ComputedRef<number>;
  orientedH: ComputedRef<number>;
  outputWidth: Ref<number>;
}

/**
 * Rysowanie podglądu i eksportu w Studio obrazów. Cache bazowego canvasu
 * unieważnia się przy każdej zmianie źródła (`invalidateBaseCache`).
 */
export function useImageStudioCanvas(options: ImageStudioCanvasOptions) {
  const { canvasRef, image, sourceWidth, sourceHeight, rotation, flipH, flipV, adjust } = options;
  const { crop, annotations, selectedId, tool, previewW, previewH, previewScale } = options;
  const { orientedW, orientedH, outputWidth } = options;

  let baseCache: { key: string; canvas: HTMLCanvasElement } | null = null;
  let imageRevision = 0;

  function invalidateBaseCache(): void {
    imageRevision++;
    baseCache = null;
  }

  function baseCacheKey(maxDimension: number): string {
    return [
      imageRevision,
      maxDimension,
      rotation.value,
      flipH.value ? 1 : 0,
      flipV.value ? 1 : 0,
      adjust.brightness,
      adjust.contrast,
      adjust.saturation,
      adjust.temperature,
      adjust.sharpen
    ].join('|');
  }

  function buildBaseCanvas(maxDimension?: number): HTMLCanvasElement {
    const cacheKey = maxDimension ? baseCacheKey(maxDimension) : '';
    if (maxDimension && baseCache?.key === cacheKey) return baseCache.canvas;
    const canvas = renderBaseCanvas({
      image: image.value as HTMLImageElement,
      sourceWidth: sourceWidth.value,
      sourceHeight: sourceHeight.value,
      orientedWidth: orientedW.value,
      orientedHeight: orientedH.value,
      rotation: rotation.value,
      flipH: flipH.value,
      flipV: flipV.value,
      adjust,
      maxDimension
    });
    if (maxDimension) baseCache = { key: cacheKey, canvas };
    return canvas;
  }

  function renderPreview(): void {
    const canvas = canvasRef.value;
    if (!canvas || !image.value) return;
    canvas.width = previewW.value;
    canvas.height = previewH.value;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const base = buildBaseCanvas(Math.max(canvas.width, canvas.height));
    const baseScale = base.width / orientedW.value;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
    drawAnnotations(
      ctx,
      annotations.value,
      selectedId.value,
      base,
      baseScale,
      (annotation) => ({
        x: annotation.x1 * previewScale.value,
        y: annotation.y1 * previewScale.value,
        w: (annotation.x2 - annotation.x1) * previewScale.value,
        h: (annotation.y2 - annotation.y1) * previewScale.value
      }),
      previewScale.value
    );
    if (tool.value === 'crop') drawCropOverlay(ctx, canvas, crop, previewScale.value);
  }

  function renderExportCanvas(maxDimension: number): HTMLCanvasElement | null {
    if (!image.value || !crop.w || !crop.h || !outputWidth.value) return null;
    return renderExportCanvasIn({
      base: () => buildBaseCanvas(),
      orientedWidth: orientedW.value,
      crop,
      outputWidth: outputWidth.value,
      annotations: annotations.value,
      selectedId: selectedId.value,
      maxDimension
    });
  }

  return { invalidateBaseCache, renderPreview, renderExportCanvas };
}
