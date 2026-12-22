import type { ExplorerChangeSet, FileItem, FsTransferChange } from '@shared/types/explorer';
import type { useExplorerStore } from '@renderer/stores/explorer';

/** Rozgłasza zmiany plików do innych okien Eksploratora bez pełnego przeładowania. */
export function notifyExplorerChanges(changes: ExplorerChangeSet): void {
  const removed = Array.isArray(changes.removed) ? changes.removed : [];
  const upserted = Array.isArray(changes.upserted) ? changes.upserted : [];
  if (removed.length === 0 && upserted.length === 0) return;
  if (typeof window.api?.send === 'function') {
    window.api.send('explorer:changed', { removed, upserted });
  }
}

export function transferChangeSet(
  changes: readonly FsTransferChange[],
  mode: 'copy' | 'move'
): ExplorerChangeSet {
  return {
    removed: mode === 'move' ? changes.map((change) => change.from) : [],
    upserted: changes.map((change) => change.item).filter((item): item is FileItem => !!item)
  };
}

/**
 * Aplikuje wynik `fs:copy`/`fs:move` do lokalnego widoku i innych okien.
 * Starsze/niepełne odpowiedzi (brak tablicy zmian) kończą się bezpiecznym
 * odświeżeniem, ale normalna ścieżka nie przeładowuje folderu.
 */
export function applyExplorerTransfer(
  explorer: ReturnType<typeof useExplorerStore>,
  changes: unknown,
  mode: 'copy' | 'move',
  fallback: () => void
): void {
  if (!Array.isArray(changes)) {
    fallback();
    return;
  }
  const list = changes as FsTransferChange[];
  explorer.applyTransfer(list, mode);
  notifyExplorerChanges(transferChangeSet(list, mode));
}
