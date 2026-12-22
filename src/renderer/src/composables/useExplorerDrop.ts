import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useExplorerStore } from '@renderer/stores/explorer';
import { useSettingsStore } from '@renderer/stores/settings';
import { getDroppedFilePaths } from '@renderer/utils/fileDrag';
import { handleTabDrop } from '@renderer/utils/explorerTabDrop';
import { applyExplorerTransfer } from '@renderer/utils/explorerSync';

export function useExplorerDrop(
  explorer: ReturnType<typeof useExplorerStore>,
  settings: ReturnType<typeof useSettingsStore>,
  showConfirm: (msg: string) => Promise<boolean>
) {
  const { t } = useI18n();
  const hoveredFolderPath = ref<string | null>(null);

  function getDropPaths(dt: DataTransfer | null, raw: string): string[] {
    const fromPlain = raw.split('\n').filter(Boolean);
    if (fromPlain.length > 0) return fromPlain;
    return getDroppedFilePaths(dt);
  }

  const contentRef = ref<HTMLElement | null>(null);

  function onContentDragOver(e: DragEvent) {
    if (e.dataTransfer) e.dataTransfer.dropEffect = e.ctrlKey || e.metaKey ? 'copy' : 'move';
    const el = (e.target as HTMLElement | null)?.closest('[data-folder-path]');
    hoveredFolderPath.value = el ? el.getAttribute('data-folder-path') : null;
  }

  function onContentDragLeave(e: DragEvent) {
    // dragleave bąbelkuje przy każdym przekroczeniu granicy między elementami podrzędnymi,
    // więc czyścimy hover dopiero, gdy wskaźnik naprawdę opuści kontener upuszczania.
    const related = e.relatedTarget as Node | null;
    const container = contentRef.value;
    if (container && related && container.contains(related)) return;
    hoveredFolderPath.value = null;
  }

  async function onContentDrop(e: DragEvent) {
    e.preventDefault();
    const raw = e.dataTransfer?.getData('text/plain') || '';
    if (await handleTabDrop(raw)) return;
    const paths = getDropPaths(e.dataTransfer, raw);
    const targetDir = hoveredFolderPath.value || explorer.currentPath;
    hoveredFolderPath.value = null;
    if (paths.length === 0) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (settings.explorer.confirmBeforeMove) {
      const key = ctrl ? 'explorer.copyConfirm' : 'explorer.moveConfirm';
      const ok = await showConfirm(
        t(key, { n: paths.length, dir: targetDir.split('\\').pop() || targetDir })
      );
      if (!ok) return;
    }
    const mode = ctrl ? 'copy' : 'move';
    const changes = await window.api?.invoke(
      mode === 'copy' ? 'fs:copy' : 'fs:move',
      paths,
      targetDir
    );
    applyExplorerTransfer(explorer, changes, mode, () => {
      explorer.loadFiles(explorer.currentPath);
      window.api?.send('explorer:refreshAll');
    });
  }

  return {
    contentRef,
    hoveredFolderPath,
    onContentDragOver,
    onContentDragLeave,
    onContentDrop
  };
}
