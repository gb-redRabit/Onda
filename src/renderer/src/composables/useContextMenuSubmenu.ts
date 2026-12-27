import { nextTick, ref, type Ref } from 'vue';
import type { ContextMenuItem, useUIStore } from '@renderer/stores/ui';
import { navigableIndexes } from './contextMenuNavigation';

const SUB_W = 240;
/** Shared safe delay for moving the pointer between the menu and its submenu. */
const MENU_CLOSE_DELAY_MS = 500;

interface ContextMenuSubmenuOptions {
  ui: ReturnType<typeof useUIStore>;
  itemRefs: Ref<Array<HTMLElement | null>>;
  activeIndex: Ref<number>;
}

/**
 * Submenu state and interactions for the context menu: hover timers, positioning,
 * keyboard navigation and cleanup. The main composable handles the root menu.
 */
export function useContextMenuSubmenu({ ui, itemRefs, activeIndex }: ContextMenuSubmenuOptions) {
  const openSubIndex = ref(-1);
  const subStyle = ref<Record<string, string>>({});
  const subSide = ref<'left' | 'right'>('right');
  const subActiveIndex = ref(-1);
  // Focus target of the submenu (keyboard navigation).
  const subItemRefs = ref<Array<HTMLElement | null>>([]);
  const submenuEl = ref<HTMLElement | null>(null);
  let openTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  function closeSub(): void {
    openSubIndex.value = -1;
    subActiveIndex.value = -1;
    subItemRefs.value = [];
    submenuEl.value = null;
    subStyle.value = {};
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  }

  async function openSub(idx: number, el: HTMLElement): Promise<void> {
    openSubIndex.value = idx;
    const rect = el.getBoundingClientRect();
    // The panel gets its own padding on the menu side (hover bridge), so the
    // wrapper's left edge touches the menu and content starts 4 px further.
    const openRight = rect.right + 4 + SUB_W <= window.innerWidth;
    subSide.value = openRight ? 'right' : 'left';
    const left = openRight ? rect.right : Math.max(4, rect.left - SUB_W - 4);
    // Estimate initially, then measure the rendered submenu height — fixed
    // 320 px pushed short submenus past the bottom edge.
    subStyle.value = {
      left: left + 'px',
      top: Math.max(4, Math.min(rect.top, window.innerHeight - 320 - 8)) + 'px'
    };
    await nextTick();
    const height = submenuEl.value?.getBoundingClientRect().height ?? 0;
    if (height > 0) {
      const top = Math.max(4, Math.min(rect.top, window.innerHeight - height - 8));
      subStyle.value = { left: left + 'px', top: top + 'px' };
    }
  }

  function onItemEnter(idx: number, el: HTMLElement): void {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (openTimer) {
      clearTimeout(openTimer);
    }
    const item = ui.contextMenu?.items[idx];
    if (item?.children?.length) {
      openTimer = setTimeout(() => void openSub(idx, el), 120);
    } else if (openSubIndex.value >= 0) {
      // Moving the pointer over another item on the way to the submenu must
      // not close the panel immediately — wait briefly for entering the submenu.
      scheduleCloseSub(250);
    }
  }

  function onItemLeave(): void {
    // Leaving an item alone does not close the submenu: the pointer must cross
    // the few-pixel gap to the teleported panel. The menu/submenu leave handlers
    // or entering another item decide when to close it.
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
  }

  function scheduleCloseSub(delay = MENU_CLOSE_DELAY_MS): void {
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      closeTimer = null;
      // The pointer may already be over the submenu (including its transparent bridge).
      if (submenuEl.value?.matches(':hover')) return;
      closeSub();
    }, delay);
  }

  function onMenuEnter(): void {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  }

  function onMenuLeave(): void {
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    scheduleCloseSub();
  }

  function onSubEnter(): void {
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    onMenuEnter();
  }

  // `ref` inside `v-for` returned an array; set the single currently rendered submenu.
  function setSubmenuEl(el: unknown): void {
    submenuEl.value = (el as HTMLElement | null) ?? null;
  }

  function focusSubFirst(): void {
    nextTick(() => {
      const idx = navigableIndexes(ui.contextMenu?.items[openSubIndex.value]?.children)[0];
      if (idx === undefined) return;
      subActiveIndex.value = idx;
      subItemRefs.value[idx]?.focus();
    });
  }

  /** Opens the selected item's submenu and moves focus into it (ArrowRight/Enter). */
  function openSubKeyboard(idx: number): void {
    const el = itemRefs.value[idx];
    const item = ui.contextMenu?.items[idx];
    if (!el || !item) return;
    const first = navigableIndexes(item.children)[0];
    if (first === undefined) return;
    subActiveIndex.value = first;
    void openSub(idx, el);
    focusSubFirst();
  }

  function moveSubActive(children: ContextMenuItem[], dir: 1 | -1): void {
    const indexes = navigableIndexes(children);
    if (!indexes.length) return;
    const pos = indexes.indexOf(subActiveIndex.value);
    const next = indexes[(pos + dir + indexes.length) % indexes.length];
    subActiveIndex.value = next;
    subItemRefs.value[next]?.focus();
  }

  function onSubKeydown(e: KeyboardEvent): void {
    const parent = ui.contextMenu?.items[openSubIndex.value];
    const children = parent?.children ?? [];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSubActive(children, 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSubActive(children, -1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      closeSub();
      itemRefs.value[openSubIndex.value >= 0 ? openSubIndex.value : activeIndex.value]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const indexes = navigableIndexes(children);
      if (!indexes.length) return;
      const next = e.key === 'Home' ? indexes[0] : indexes[indexes.length - 1];
      subActiveIndex.value = next;
      subItemRefs.value[next]?.focus();
    }
  }

  function dispose(): void {
    if (openTimer) clearTimeout(openTimer);
    if (closeTimer) clearTimeout(closeTimer);
    openTimer = null;
    closeTimer = null;
  }

  return {
    openSubIndex,
    subStyle,
    subSide,
    subActiveIndex,
    subItemRefs,
    submenuEl,
    closeSub,
    onItemEnter,
    onItemLeave,
    onMenuEnter,
    onMenuLeave,
    onSubEnter,
    setSubmenuEl,
    openSubKeyboard,
    onSubKeydown,
    dispose
  };
}
