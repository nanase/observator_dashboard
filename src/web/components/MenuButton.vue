<script setup lang="ts">
// 押すと選択肢を開くボタン。中のボタンと入力欄は上下キーで移れる
import { nextTick, ref, watch } from 'vue';
import { icons } from '../lib/icons';
import { usePopup } from '../composables/usePopup';

defineProps<{ label: string; plain?: boolean; align?: 'start' | 'end' }>();

const root = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const { open, close } = usePopup(root, panel);

const items = () => [...(panel.value?.querySelectorAll<HTMLElement>('button:not(:disabled), input') ?? [])];

// 選んである項目へ移る
async function enter() {
  await nextTick();
  const list = items();
  (list.find((el) => el.matches('[aria-pressed="true"], [aria-checked="true"]')) ?? list[0])?.focus();
}
watch(open, (value) => value && enter());

function onTriggerDown() {
  if (open.value) enter();
  else open.value = true;
}

function onKeyDown(e: KeyboardEvent) {
  // 日付の欄では、上下キーで日付を変える
  if (e.target instanceof HTMLInputElement) return;
  const list = items();
  const current = list.indexOf(e.target as HTMLElement);
  const next = {
    ArrowDown: Math.min(current + 1, list.length - 1),
    ArrowUp: Math.max(current - 1, 0),
    Home: 0,
    End: list.length - 1,
  }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  list[next]?.focus();
}
</script>

<template>
  <div ref="root" class="menu">
    <button
      type="button"
      class="trigger"
      :class="{ plain }"
      :aria-label="label"
      :aria-expanded="open"
      @click="open = !open"
      @keydown.down.prevent="onTriggerDown"
    >
      <slot name="trigger" /><component :is="icons['expand-more']" class="caret" />
    </button>
    <div v-if="open" ref="panel" class="panel" :class="align" role="group" :aria-label="label" @keydown="onKeyDown">
      <slot :close="() => close(true)" />
    </div>
  </div>
</template>

<style scoped>
.menu {
  position: relative;
}
.trigger {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--outline);
  border-radius: 12px;
  background: var(--surface);
  color: var(--on-surface);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.trigger:hover {
  background-image: linear-gradient(var(--state-hover), var(--state-hover));
}
.trigger[aria-expanded='true'] {
  border-color: var(--primary);
  box-shadow: 0 0 0 1px var(--primary);
}
.trigger.plain:not([aria-expanded='true']) {
  border-color: transparent;
}
.trigger :deep(svg) {
  font-size: 22px;
  color: var(--on-surface-variant);
}
.trigger .caret {
  margin-left: auto;
}
.trigger[aria-expanded='true'] .caret {
  rotate: 180deg;
}
.panel {
  position: absolute;
  z-index: 20;
  top: calc(100% + 6px);
  left: 0;
  width: max-content;
  min-width: 230px;
  max-width: min(320px, calc(100vw - 16px));
  max-height: min(430px, 70dvh);
  overflow-y: auto;
  padding: 6px;
  border-radius: 14px;
  background: var(--popup);
  box-shadow: var(--popup-shadow);
}
.panel.end {
  right: 0;
  left: auto;
}
</style>
