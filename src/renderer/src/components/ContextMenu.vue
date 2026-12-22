<script setup lang="ts">
import { ChevronRight } from '@lucide/vue';
import { useContextMenuInteraction } from '@renderer/composables/useContextMenuInteraction';

const {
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
} = useContextMenuInteraction();

// Referencja szablonu (`ref="rootEl"`) nie jest liczona przez vue-tsc jako u?ycie.
void rootEl;
</script>

<template>
  <Teleport to="body">
    <div
      v-if="ui.contextMenu"
      id="context-menu"
      ref="rootEl"
      data-testid="context-menu"
      role="menu"
      class="fixed z-999 bg-neutral border border-neutral-content/20 rounded-box shadow-2xl shadow-scrim/50 py-1.5 min-w-45 max-h-[80vh] overflow-y-auto"
      :style="position"
      @click.stop
      @contextmenu.prevent
      @mouseenter="onMenuEnter()"
      @mouseleave="onMenuLeave()"
    >
      <template v-for="(item, idx) in ui.contextMenu.items" :key="idx">
        <div v-if="item.separator" class="border-t border-hairline my-1 mx-2" />
        <div
          v-else
          class="relative"
          :class="{ 'bg-primary/10': activeIndex === idx }"
          @mouseenter="onItemEnter(idx, $event.currentTarget as HTMLElement)"
          @mouseleave="onItemLeave()"
        >
          <button
            :ref="(el) => setRef(idx, el)"
            type="button"
            data-testid="context-menu-item"
            :role="item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'"
            :aria-checked="item.checked !== undefined ? item.checked : undefined"
            tabindex="-1"
            :aria-haspopup="item.children?.length ? 'menu' : undefined"
            :aria-expanded="item.children?.length ? openSubIndex === idx : undefined"
            class="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-primary/10 hover:text-primary-text transition-colors"
            :class="{ 'opacity-40 pointer-events-none': item.disabled }"
            :disabled="item.disabled"
            @mousemove="activeIndex = idx"
            @click.stop="item.children?.length ? openSubKeyboard(idx) : runAction(item)"
          >
            <span v-if="item.icon" class="shrink-0 text-base-content/60">
              <component :is="item.icon" :size="14" />
            </span>
            <span class="flex-1 truncate">{{ item.label }}</span>
            <span v-if="item.checked" class="shrink-0 text-primary-text">✓</span>
            <span
              v-if="item.children?.length"
              class="shrink-0 text-base-content/50"
              :class="{ 'rotate-90': openSubIndex === idx }"
            >
              <ChevronRight :size="12" />
            </span>
            <span v-else-if="item.shortcut" class="text-2xs text-base-content/60 font-mono">{{
              item.shortcut
            }}</span>
          </button>

          <Teleport to="body">
            <div
              v-if="openSubIndex === idx && item.children?.length"
              id="context-submenu"
              :ref="setSubmenuEl"
              role="menu"
              class="fixed z-1000"
              :class="subSide === 'right' ? 'pl-1' : 'pr-1'"
              :style="subStyle"
              @mouseenter="onSubEnter()"
              @mouseleave="onMenuLeave()"
              @click.stop
              @contextmenu.prevent
            >
              <div
                class="bg-neutral border border-neutral-content/20 rounded-box shadow-2xl shadow-scrim/50 py-1.5 min-w-45 max-h-[80vh] overflow-y-auto"
              >
                <template v-for="(child, cidx) in item.children" :key="cidx">
                  <div v-if="child.separator" class="border-t border-hairline my-1 mx-2" />
                  <button
                    v-else
                    :ref="(el) => setSubRef(cidx, el)"
                    type="button"
                    data-testid="context-menu-subitem"
                    :role="child.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'"
                    :aria-checked="child.checked !== undefined ? child.checked : undefined"
                    tabindex="-1"
                    class="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-primary/10 hover:text-primary-text transition-colors"
                    :class="{ 'opacity-40 pointer-events-none': child.disabled }"
                    :disabled="child.disabled"
                    @mousemove="subActiveIndex = cidx"
                    @click.stop="runAction(child)"
                  >
                    <span v-if="child.icon" class="shrink-0 text-base-content/60">
                      <component :is="child.icon" :size="14" />
                    </span>
                    <span class="flex-1 truncate">{{ child.label }}</span>
                    <span v-if="child.checked" class="shrink-0 text-primary-text">✓</span>
                    <span v-if="child.shortcut" class="text-2xs text-base-content/60 font-mono">{{
                      child.shortcut
                    }}</span>
                  </button>
                </template>
              </div>
            </div>
          </Teleport>
        </div>
      </template>
    </div>
  </Teleport>
</template>
