import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import type { Router } from 'vue-router';
import { getDroppedFilePaths } from '@renderer/utils/fileDrag';
import { openMediaFiles } from '@renderer/composables/useOpenMedia';

export interface ExternalFileDropOptions {
  /** Rejestruje nasłuchy tylko w oknach, które przyjmują pliki z systemu. */
  enabled: () => boolean;
  router: Router;
}

/**
 * Drag&drop plików z systemu na okno aplikacji. `types` zawiera `Files` tylko
 * dla plików z zewnątrz, więc wewnętrzne przeciąganie w Eksploratorze nie
 * pokazuje overlayu. Biblioteka, kolejka i Eksplorator mają własne strefy —
 * jeśli wywołały `preventDefault`, drop nie jest tu obsługiwany.
 */
export function useExternalFileDrop(options: ExternalFileDropOptions): {
  active: Ref<boolean>;
} {
  const active = ref(false);
  let depth = 0;

  function isExternalFileDrag(e: DragEvent): boolean {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files');
  }

  function onDragEnter(e: DragEvent): void {
    if (!isExternalFileDrag(e)) return;
    depth += 1;
    active.value = true;
  }

  function onDragOver(e: DragEvent): void {
    if (!isExternalFileDrag(e)) return;
    if (!e.defaultPrevented) e.preventDefault();
    // Nie nadpisuj kursora ustawionego przez strefę docelową (np. move w Eksploratorze).
    if (e.dataTransfer && e.dataTransfer.dropEffect === 'none') {
      e.dataTransfer.dropEffect = 'copy';
    }
    active.value = true;
  }

  function onDragLeave(): void {
    depth = Math.max(0, depth - 1);
    if (depth === 0) active.value = false;
  }

  function reset(): void {
    depth = 0;
    active.value = false;
  }

  function onDrop(e: DragEvent): void {
    if (!isExternalFileDrag(e)) return;
    reset();
    if (e.defaultPrevented) return;
    const paths = getDroppedFilePaths(e.dataTransfer);
    if (paths.length === 0) return;
    e.preventDefault();
    void openMediaFiles(paths, options.router);
  }

  onMounted(() => {
    if (!options.enabled()) return;
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', reset);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('dragenter', onDragEnter);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('dragleave', onDragLeave);
    window.removeEventListener('drop', onDrop);
    window.removeEventListener('dragend', reset);
  });

  return { active };
}
