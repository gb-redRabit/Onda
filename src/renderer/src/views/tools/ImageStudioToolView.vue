<script setup lang="ts">
import { Check, Image as ImageIcon, Save } from '@lucide/vue';
import EmptyState from '@renderer/components/ui/EmptyState.vue';
import Spinner from '@renderer/components/ui/Spinner.vue';
import ToolWindowShell from '@renderer/components/tools/ToolWindowShell.vue';
import Button from '@renderer/components/ui/Button.vue';
import ImageStudioAdjustPanel from '@renderer/components/tools/image/ImageStudioAdjustPanel.vue';
import ImageStudioAnnotationPanel from '@renderer/components/tools/image/ImageStudioAnnotationPanel.vue';
import ImageStudioCoverPanel from '@renderer/components/tools/image/ImageStudioCoverPanel.vue';
import ImageStudioCropPanel from '@renderer/components/tools/image/ImageStudioCropPanel.vue';
import ImageStudioOutputPanel from '@renderer/components/tools/image/ImageStudioOutputPanel.vue';
import { useImageStudioEditor } from '@renderer/composables/useImageStudioEditor';
import { fileNameOf as fileName, formatBytes } from '@renderer/utils/imageStudio';

const {
  t,
  sourcePath,
  sourceBytes,
  sourceFormat,
  sourceWidth,
  sourceHeight,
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
} = useImageStudioEditor();

// Keep internal helpers available on the component instance for existing tests.
void canvasRef;
void loadPath;
void previewScale;
void previewW;
void previewH;
void renderPreview;

// Testy steruj? tymi operacjami bezpo?rednio, tak jak zdarzenia wska?nika;
// jawny eksport dokumentuje ten kontrakt (i nie gubi go w buildzie).
defineExpose({ pointerToImage, updateCropFromDrag, hitCropHandle, resizeCrop, updateCursor });
</script>

<template>
  <ToolWindowShell :title="t('tools.imageStudioTitle')" :icon="ImageIcon">
    <div
      data-testid="image-studio-view"
      class="flex h-full flex-col"
      @dragover.prevent
      @drop.prevent="onDropImage"
    >
      <div class="flex-1 overflow-hidden">
        <div v-if="!hasImage && !loading" class="flex h-full items-center justify-center p-6">
          <div class="max-w-md text-center">
            <EmptyState
              :title="t('tools.imageStudioEmpty')"
              :description="t('tools.imageStudioDropHint')"
              :icon="ImageIcon"
            />
            <button
              type="button"
              data-testid="image-studio-open"
              class="fx-noise mt-4 rounded-field bg-primary px-4 py-2 text-sm font-medium text-primary-content transition-colors hover:bg-primary/90"
              @click="pickImage"
            >
              {{ t('tools.imageStudioOpen') }}
            </button>
          </div>
        </div>

        <div
          v-else-if="!hasImage && loading"
          class="flex h-full items-center justify-center gap-2 p-6 text-sm text-base-content/60"
        >
          <Spinner :size="18" />
          {{ t('tools.imageStudioLoading') }}
        </div>

        <div v-else class="flex h-full min-h-0">
          <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
              <canvas
                ref="canvasRef"
                data-testid="image-studio-canvas"
                :data-crop="`${Math.round(crop.x)},${Math.round(crop.y)},${Math.round(crop.w)},${Math.round(crop.h)}`"
                :data-image="`${orientedW},${orientedH}`"
                :data-output="`${Math.round(outputWidth)},${outputHeight}`"
                :data-annotation-count="annotations.length"
                :data-selected-width="selectedWidth ?? ''"
                class="max-h-full max-w-full rounded-box border border-hairline shadow-lg"
                :style="{ cursor: cropCursor }"
                @pointerdown="onPointerDown"
                @pointermove="onPointerMove"
                @pointerup="onPointerUp"
                @pointercancel="onPointerUp"
              />
            </div>
            <div
              class="flex items-center gap-3 border-t border-hairline px-3 py-2 text-2xs text-base-content/60"
            >
              <span class="truncate" :title="sourcePath">{{ fileName(sourcePath) }}</span>
              <button
                type="button"
                data-testid="image-studio-replace"
                class="fx-noise shrink-0 rounded-field border border-hairline px-2 py-0.5 text-2xs hover:bg-base-content/10 disabled:cursor-wait disabled:opacity-60"
                :disabled="loading"
                @click="pickImage"
              >
                {{ t('tools.imageStudioChange') }}
              </button>
              <span>{{ sourceWidth }}×{{ sourceHeight }} · {{ sourceFormat }}</span>
              <span>{{ t('tools.imageStudioSourceSize') }}: {{ formatBytes(sourceBytes) }}</span>
              <span class="ml-auto"
                >{{ t('tools.imageStudioCrop') }}: {{ Math.round(crop.w) }}×{{
                  Math.round(crop.h)
                }}</span
              >
            </div>
          </div>

          <aside class="w-80 shrink-0 space-y-3 overflow-y-auto border-l border-hairline p-3">
            <ImageStudioCropPanel
              v-model:aspect="aspect"
              @apply="applyAspect"
              @rotate="rotateBy"
              @flip="toggleFlip"
            />

            <ImageStudioAdjustPanel
              v-model:brightness="adjust.brightness"
              v-model:contrast="adjust.contrast"
              v-model:saturation="adjust.saturation"
              v-model:temperature="adjust.temperature"
              v-model:sharpen="adjust.sharpen"
            />

            <ImageStudioAnnotationPanel
              v-model:tool="tool"
              v-model:text-value="textValue"
              v-model:color="color"
              v-model:stroke-width="strokeWidth"
              :annotation-count="annotations.length"
              :has-selection="!!selectedId"
              @undo="undoAnnotation"
              @remove="deleteSelected"
              @clear="clearAnnotations"
            />

            <ImageStudioOutputPanel
              v-model:output-format="outputFormat"
              v-model:quality="quality"
              v-model:output-width="outputWidth"
              v-model:output-path="outputPath"
              :output-height="outputHeight"
              :estimated-bytes="estimatedBytes"
              :estimating="estimating"
              :saved-path="savedPath"
              :saved-bytes="savedBytes"
              :error-message="errorMsg"
              @estimate="estimateSize"
              @browse="pickOutputDir"
            />

            <ImageStudioCoverPanel
              v-model:cover-audio-path="coverAudioPath"
              :saved-path="savedPath"
              :status="coverStatus"
              :ok="coverOk"
              @browse="pickCoverAudio"
              @apply="setAsCover"
            />
          </aside>
        </div>
      </div>
    </div>

    <template #footer>
      <p v-if="savedPath" class="mr-auto flex items-center gap-1 text-2xs text-success">
        <Check :size="12" />
        {{ t('tools.imageStudioSaved', { size: formatBytes(savedBytes) }) }}
      </p>
      <Button
        variant="solid"
        data-testid="image-studio-save"
        :disabled="saving || !outputPath.trim()"
        :loading="saving"
        @click="save"
      >
        <template #leading><Save :size="14" /></template>
        {{ saving ? t('tools.imageStudioSaving') : t('tools.imageStudioSave') }}
      </Button>
    </template>
  </ToolWindowShell>
</template>
