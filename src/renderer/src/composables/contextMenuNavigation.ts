import type { ContextMenuItem } from '@renderer/stores/ui';

/** Indeksy pozycji, do których da się przenieść fokus strzałkami. */
export function navigableIndexes(items: ContextMenuItem[] | undefined): number[] {
  return (items ?? []).map((it, i) => (it.separator || it.disabled ? -1 : i)).filter((i) => i >= 0);
}
