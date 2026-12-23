import { nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue';

const EDGE = 8;

// 押すと開く部品の開閉。外側を押す、Esc、フォーカスが外へ移る、のどれでも閉じるので、同時に開くのは 1 つになる
export function usePopup(root: Ref<HTMLElement | null>, panel: Ref<HTMLElement | null>) {
  const open = ref(false);

  function close(refocus = false) {
    open.value = false;
    if (refocus) root.value?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
  }

  function onPointerDown(e: PointerEvent) {
    if (!root.value?.contains(e.target as Node)) close();
  }
  function onFocusIn(e: FocusEvent) {
    if (!root.value?.contains(e.target as Node)) close();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    // 設定欄の中で開いたときに、設定欄まで閉じないようにする
    e.preventDefault();
    close(true);
  }

  function unlisten() {
    document.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('keydown', onKeyDown);
  }

  // 画面や設定欄の左右からはみ出す分だけずらす
  function place() {
    const el = panel.value;
    if (!el) return;
    const bounds = (el.closest('dialog') ?? document.documentElement).getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    const left = Math.max(bounds.left + EDGE, Math.min(rect.left, bounds.right - EDGE - rect.width));
    el.style.translate = `${Math.round(left - rect.left)}px 0`;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  watch(open, async (value) => {
    if (!value) return unlisten();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('keydown', onKeyDown);
    await nextTick();
    place();
  });
  onBeforeUnmount(unlisten);

  return { open, close };
}
