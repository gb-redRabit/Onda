import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type ComponentPublicInstance
} from 'vue';
import { CONTEXT_MENU_WIDTH, useUIStore, type ContextMenuItem } from '@renderer/stores/ui';

const MENU_W = CONTEXT_MENU_WIDTH;
const ITEM_H = 34;
const SUB_W = 240;
/** Wspólny „bezpieczny” czas na przejście między menu a podmenu. */
const MENU_CLOSE_DELAY_MS = 500;

/**
 * Stan i interakcje menu kontekstowego: pozycjonowanie, hover/podmenu, fokus
 * klawiatury (strzałki, Home/End, type-ahead), zamykanie poza menu i skróty.
 * Widok `ContextMenu.vue` odpowiada wyłącznie za szablon.
 */
export function useContextMenuInteraction() {
  const ui = useUIStore();
  const rootEl = ref<HTMLElement | null>(null);
  const itemRefs = ref<Array<HTMLElement | null>>([]);
  const openSubIndex = ref(-1);
  const activeIndex = ref(-1);
  const subStyle = ref<Record<string, string>>({});
  const subSide = ref<'left' | 'right'>('right');
  // Element, z którego otwarto menu (prawy przycisk lub przycisk `⋯`). Po Esc
  // wracamy do niego fokusem, żeby klawiatura nie zostawała na ciele dokumentu.
  const triggerEl = ref<HTMLElement | null>(null);
  let openTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let typeAhead = '';
  let typeAheadTimer: ReturnType<typeof setTimeout> | null = null;

  // Fokus podmenu (klawiatura) — by trafić do niego strzałkami/Tabem.
  const subItemRefs = ref<Array<HTMLElement | null>>([]);
  const submenuEl = ref<HTMLElement | null>(null);
  const subActiveIndex = ref(-1);

  function resetTypeAhead(): void {
    typeAhead = '';
    if (typeAheadTimer) {
      clearTimeout(typeAheadTimer);
      typeAheadTimer = null;
    }
  }

  const position = computed(() => {
    const m = ui.contextMenu;
    if (!m) return {};
    const estimatedH = m.items.length * ITEM_H + 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const x = Math.min(m.x, vw - MENU_W - 8);
    const y = Math.min(m.y, vh - estimatedH - 8);
    return { left: Math.max(8, x) + 'px', top: Math.max(8, y) + 'px', maxHeight: vh - 16 + 'px' };
  });

  function closeSub() {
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

  async function openSub(idx: number, el: HTMLElement) {
    openSubIndex.value = idx;
    const rect = el.getBoundingClientRect();
    // Panel dostaje własny padding od strony menu (mostek hover), więc lewa
    // krawędź wrappera dotyka menu, a treść zaczyna się 4 px dalej.
    const openRight = rect.right + 4 + SUB_W <= window.innerWidth;
    subSide.value = openRight ? 'right' : 'left';
    const left = openRight ? rect.right : Math.max(4, rect.left - SUB_W - 4);
    // Wstępnie szacujemy, a po wyrenderowaniu mierzymy realną wysokość podmenu —
    // sztywne 320 px wypychało krótkie podmenu poza dolną krawędź.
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

  function onItemEnter(idx: number, el: HTMLElement) {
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
      // Przejście kursorem nad inną pozycją w drodze do podmenu nie może
      // zamykać panelu natychmiast — dopiero po chwili bez wejścia w podmenu.
      scheduleCloseSub(250);
    }
  }

  function onItemLeave() {
    // Samo opuszczenie pozycji nie zamyka podmenu: kursor musi przejść przez
    // kilkupikselową przerwę do teleportowanego panelu. Zamykamy dopiero po
    // wyjściu z całego menu/podmenu (onMenuLeave) albo wejściu w inną pozycję.
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
  }

  function scheduleCloseSub(delay = MENU_CLOSE_DELAY_MS): void {
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      closeTimer = null;
      // Kursor mógł już dojechać do podmenu (także w jego przezroczysty
      // mostek) — wtedy panel zostaje otwarty.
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

  function onMenuLeave() {
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    scheduleCloseSub();
  }

  function onSubEnter() {
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    onMenuEnter();
  }

  function restoreFocus(): void {
    const el = triggerEl.value;
    triggerEl.value = null;
    if (el?.isConnected) el.focus();
  }

  function runAction(item: ContextMenuItem) {
    const trigger = triggerEl.value;
    ui.hideContextMenu();
    if (trigger?.isConnected) trigger.focus();
    item.action?.();
  }

  /** Indeksy pozycji, do których da się przenieść fokus strzałkami. */
  function navigableIndexes(items: ContextMenuItem[] | undefined): number[] {
    return (items ?? [])
      .map((it, i) => (it.separator || it.disabled ? -1 : i))
      .filter((i) => i >= 0);
  }

  // `ref` wewnątrz `v-for` dawał tablicę; funkcja ustawia pojedynczy element
  // aktualnie otwartego podmenu (tylko jedno jest renderowane).
  function setSubmenuEl(el: Element | ComponentPublicInstance | null): void {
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

  /** Otwiera podmenu wybranej pozycji i przenosi do niego fokus (ArrowRight/Enter). */
  function openSubKeyboard(idx: number) {
    const el = itemRefs.value[idx];
    const item = ui.contextMenu?.items[idx];
    if (!el || !item) return;
    const first = navigableIndexes(item.children)[0];
    if (first === undefined) return;
    subActiveIndex.value = first;
    void openSub(idx, el);
    focusSubFirst();
  }

  function onSubKeydown(e: KeyboardEvent) {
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

  function moveSubActive(children: ContextMenuItem[], dir: 1 | -1): void {
    const indexes = navigableIndexes(children);
    if (!indexes.length) return;
    const pos = indexes.indexOf(subActiveIndex.value);
    const next = indexes[(pos + dir + indexes.length) % indexes.length];
    subActiveIndex.value = next;
    subItemRefs.value[next]?.focus();
  }

  function selectableIndexes(): number[] {
    const items = ui.contextMenu?.items ?? [];
    // Pozycje z podmenu też są osiągalne z klawiatury (ArrowRight je otwiera),
    // więc nie wykluczamy ich z nawigacji strzałkami.
    return items.map((it, i) => (it.separator || it.disabled ? -1 : i)).filter((i) => i >= 0);
  }

  // Po otwarciu ustaw aktywnego kandydata i przenieś fokus do menu, żeby strzałki
  // działały od razu (wcześniej fokus zostawał poza menu).
  watch(
    () => ui.contextMenu,
    (menu) => {
      activeIndex.value = -1;
      closeSub();
      resetTypeAhead();
      if (!menu) return;
      const active = document.activeElement;
      triggerEl.value = active instanceof HTMLElement && active !== document.body ? active : null;
      const first = selectableIndexes()[0];
      activeIndex.value = first ?? -1;
      if (first !== undefined) {
        // Teleport dopina dzieci po ticku renderu — fokus na jeszcze niedołączonym
        // elemencie zostałby zignorowany. Kilka prób pokrywa wolniejsze środowiska.
        const focusFirst = (retries: number): void => {
          nextTick(() => {
            if (!ui.contextMenu || activeIndex.value !== first) return;
            const el = itemRefs.value[first];
            if (el) el.focus();
            else if (retries > 0) focusFirst(retries - 1);
          });
        };
        focusFirst(5);
      }
    },
    { flush: 'post' }
  );

  function moveActive(dir: 1 | -1) {
    const indexes = selectableIndexes();
    if (!indexes.length) return;
    const pos = indexes.indexOf(activeIndex.value);
    const next = indexes[(pos + dir + indexes.length) % indexes.length];
    activeIndex.value = next;
    const el = itemRefs.value[next];
    el?.scrollIntoView({ block: 'nearest' });
  }

  /** Wyszukiwanie literą w menu (WAI-ARIA type-ahead). Zwraca true, gdy zużyto klawisz. */
  function onTypeAhead(e: KeyboardEvent): boolean {
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (!/^[a-z0-9]$/i.test(e.key)) return false;
    typeAhead += e.key.toLowerCase();
    if (typeAheadTimer) clearTimeout(typeAheadTimer);
    typeAheadTimer = setTimeout(resetTypeAhead, 600);

    const inSub = openSubIndex.value >= 0;
    const items = inSub
      ? (ui.contextMenu?.items[openSubIndex.value]?.children ?? [])
      : (ui.contextMenu?.items ?? []);
    const indexes = navigableIndexes(items);
    const find = (needle: string): number | undefined =>
      indexes.find((i) => (items[i]?.label ?? '').toLowerCase().startsWith(needle));

    let match = find(typeAhead);
    if (match === undefined) {
      // Po zmianie litery zacznij od nowa, żeby „sa” po „s” nadal trafiało w „San”.
      typeAhead = e.key.toLowerCase();
      match = find(typeAhead);
    }
    if (match === undefined) return false;

    if (inSub) {
      subActiveIndex.value = match;
      subItemRefs.value[match]?.focus();
    } else {
      activeIndex.value = match;
      itemRefs.value[match]?.focus();
      itemRefs.value[match]?.scrollIntoView({ block: 'nearest' });
    }
    return true;
  }

  function onKeydown(e: KeyboardEvent) {
    if (!ui.contextMenu) return;
    if (e.key === 'Escape') {
      closeSub();
      ui.hideContextMenu();
      restoreFocus();
      return;
    }
    if (e.key === 'Tab') {
      // Zamykamy menu, ale nie blokujemy przejścia fokusu (to zachowanie Tab).
      closeSub();
      ui.hideContextMenu();
      return;
    }
    if (onTypeAhead(e)) {
      e.preventDefault();
      return;
    }
    // Gdy fokus jest w podmenu, obsługuje je onSubKeydown (także strzałki i Home/End).
    if (openSubIndex.value >= 0) {
      onSubKeydown(e);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveActive(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveActive(-1);
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const indexes = selectableIndexes();
      if (!indexes.length) return;
      const next = e.key === 'Home' ? indexes[0] : indexes[indexes.length - 1];
      activeIndex.value = next;
      itemRefs.value[next]?.focus();
      itemRefs.value[next]?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key === 'ArrowRight' && activeIndex.value >= 0) {
      const item = ui.contextMenu.items[activeIndex.value];
      if (item?.children?.length) {
        e.preventDefault();
        openSubKeyboard(activeIndex.value);
      }
      return;
    }
    if (e.key === 'Enter' && activeIndex.value >= 0) {
      e.preventDefault();
      const item = ui.contextMenu.items[activeIndex.value];
      if (!item || item.disabled) return;
      // Pozycja z podmenu: otwórz je i przenieś fokus zamiast ignorować Enter.
      if (item.children?.length) openSubKeyboard(activeIndex.value);
      else runAction(item);
    }
  }

  function onClickOutside(e: MouseEvent) {
    if (!ui.contextMenu) return;
    const target = e.target as Node;
    // Podmenu jest teleportowane poza `rootEl`; bez tego klik w jego pozycję
    // zamykał menu na `mousedown` i akcja nigdy nie odpalała.
    if (rootEl.value?.contains(target) || submenuEl.value?.contains(target)) return;
    closeSub();
    ui.hideContextMenu();
  }

  function onScroll(e?: Event) {
    // Przewijanie samego menu (długie listy) i podmenu nie może go zamykać.
    const target = e?.target as Node | null;
    if (
      target &&
      target instanceof Node &&
      (rootEl.value?.contains(target) || submenuEl.value?.contains(target))
    ) {
      return;
    }
    ui.hideContextMenu();
  }

  onMounted(() => {
    nextTick(() => {
      itemRefs.value = [];
    });
    window.addEventListener('keydown', onKeydown);
    window.addEventListener('mousedown', onClickOutside);
    window.addEventListener('blur', onScroll);
    window.addEventListener('resize', onScroll);
    // Capture: przewijanie dowolnego kontenera (lista, panel) też zamyka menu.
    window.addEventListener('scroll', onScroll, true);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown);
    window.removeEventListener('mousedown', onClickOutside);
    window.removeEventListener('blur', onScroll);
    window.removeEventListener('resize', onScroll);
    window.removeEventListener('scroll', onScroll, true);
    // W przeciwnym razie timery hover przeżywają komponent: menu odmontowane
    // w trakcie otwierania podmenu zostawiało timeout sięgający później martwego refa.
    if (openTimer) clearTimeout(openTimer);
    if (closeTimer) clearTimeout(closeTimer);
    resetTypeAhead();
    openTimer = null;
    closeTimer = null;
  });

  function setRef(i: number, el: unknown) {
    // `:ref` z inline funkcją jest wywoływany ponownie przy re-renderze; ignorujemy
    // `null` ze starej funkcji, żeby nie wyczyścić referencji do wciąż żywego elementu.
    if (el) itemRefs.value[i] = el as HTMLElement;
  }

  function setSubRef(i: number, el: unknown) {
    if (el) subItemRefs.value[i] = el as HTMLElement;
  }

  return {
    ui,
    rootEl,
    activeIndex,
    openSubIndex,
    subStyle,
    subSide,
    subActiveIndex,
    position,
    onItemEnter,
    onItemLeave,
    onMenuEnter,
    onMenuLeave,
    onSubEnter,
    openSubKeyboard,
    runAction,
    setSubmenuEl,
    setRef,
    setSubRef
  };
}
