<script setup lang="ts">
// デバイスの設定欄。PC では中央、狭い画面では下から重ねて開く
import { computed, onMounted, ref } from 'vue';
import type { Device, DevicePatch } from '../../shared/api';
import { DEVICE_ICONS } from '../../shared/icons';
import { icons } from '../lib/icons';
import { isCentral } from '../lib/status';
import DeviceAvatar from './DeviceAvatar.vue';
import DraftInput from './DraftInput.vue';
import MenuButton from './MenuButton.vue';

type NumberKey = 'altitudeM' | 'temperatureMin' | 'temperatureMax';

const props = defineProps<{
  device: Device;
  color?: string;
  saved: boolean;
  error: string | null;
  // どれも、保存できたら true を返す
  update: (device: Device, patch: DevicePatch) => Promise<boolean>;
  saveText: (device: Device, key: 'name' | 'assetTag', value: string) => Promise<boolean>;
  saveNumber: (device: Device, key: NumberKey, value: string) => Promise<boolean>;
}>();
const emit = defineEmits<{ close: [] }>();

const dialog = ref<HTMLDialogElement | null>(null);
const name = computed(() => props.device.name ?? props.device.address);
const central = computed(() => isCentral(props.device.kind));
const currentIcon = computed(() => props.device.icon ?? (central.value ? 'sensors' : 'thermostat'));

onMounted(() => dialog.value?.showModal());

// 入力の途中で閉じても保存されるよう、先にフォーカスを外す
function commitDraft() {
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
}
function close() {
  commitDraft();
  dialog.value?.close();
}

// 欄の中で押して外で離したときは、閉じない
let pressedBackdrop = false;
function onPointerDown(e: PointerEvent) {
  pressedBackdrop = e.target === dialog.value;
}
function onClick(e: MouseEvent) {
  if (pressedBackdrop && e.target === dialog.value) close();
}
</script>

<template>
  <dialog
    ref="dialog"
    :aria-label="`${name}の設定`"
    @cancel="commitDraft"
    @close="emit('close')"
    @pointerdown="onPointerDown"
    @click="onClick"
  >
    <div class="body">
      <header>
        <DeviceAvatar :device="device" :color="color" />
        <h3>{{ name }}</h3>
        <span class="saved" role="status"
          ><template v-if="saved"><component :is="icons.check" />保存しました</template></span
        >
        <button type="button" class="icon-btn" aria-label="閉じる" @click="close">
          <component :is="icons.close" />
        </button>
      </header>

      <p v-if="error" class="error-message" role="alert">{{ error }}</p>

      <div class="grid">
        <label class="field">
          名前
          <DraftInput
            type="text"
            maxlength="64"
            :value="device.name ?? ''"
            :placeholder="device.address"
            :save="(v) => saveText(device, 'name', v)"
          />
        </label>
        <label class="field">
          管理番号
          <DraftInput
            type="text"
            maxlength="32"
            :value="device.assetTag ?? ''"
            placeholder="なし"
            :save="(v) => saveText(device, 'assetTag', v)"
          />
        </label>
        <label class="field">
          温度の適正範囲 下限（℃）
          <DraftInput
            type="number"
            step="0.1"
            :value="String(device.temperatureMin ?? '')"
            placeholder="なし"
            :save="(v) => saveNumber(device, 'temperatureMin', v)"
          />
        </label>
        <label class="field">
          温度の適正範囲 上限（℃）
          <DraftInput
            type="number"
            step="0.1"
            :value="String(device.temperatureMax ?? '')"
            placeholder="なし"
            :save="(v) => saveNumber(device, 'temperatureMax', v)"
          />
        </label>
        <label v-if="central || device.lastReading?.pressure != null" class="field">
          設置場所の標高（m）
          <DraftInput
            type="number"
            step="0.1"
            :value="String(device.altitudeM ?? '')"
            placeholder="未設定"
            :save="(v) => saveNumber(device, 'altitudeM', v)"
          />
        </label>
        <div class="field">
          アイコン
          <MenuButton label="アイコン" class="icon-menu">
            <template #trigger><DeviceAvatar :device="device" :color="color" /></template>
            <template #default="{ close: closeMenu }">
              <div class="icon-grid" role="radiogroup" aria-label="アイコン">
                <button
                  v-for="icon in DEVICE_ICONS"
                  :key="icon"
                  type="button"
                  role="radio"
                  :aria-checked="currentIcon === icon"
                  :aria-label="icon"
                  @click="
                    update(device, { icon });
                    closeMenu();
                  "
                >
                  <component :is="icons[icon]" />
                </button>
              </div>
            </template>
          </MenuButton>
        </div>
      </div>
      <p class="hint">適正範囲は、片方だけでも設定できます。空欄にすると範囲なしになります。</p>

      <div class="actions">
        <button type="button" class="btn" @click="update(device, { hidden: !device.hidden })">
          <component :is="device.hidden ? icons.visibility : icons['visibility-off']" />
          {{ device.hidden ? 'ダッシュボードに表示する' : 'ダッシュボードで非表示にする' }}
        </button>
        <button type="button" class="btn" @click="update(device, { status: 'ignored' })">
          <component :is="icons.block" />記録をやめる（無視）
        </button>
      </div>
      <p class="hint">
        非表示にしても記録は続きます。無視すると、以後の観測値は記録されません。アドレス {{ device.address }}
      </p>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(600px, calc(100vw - 32px));
  max-height: 88dvh;
  padding: 0;
  overflow-y: auto;
  border: 0;
  border-radius: 20px;
  background: var(--surface);
  color: var(--on-surface);
  box-shadow: 0 20px 60px rgba(10, 22, 33, 0.4);
}
dialog::backdrop {
  background: var(--backdrop);
}
/* 余白も中身に含め、背景を押したときだけ dialog 自身が対象になるようにする */
.body {
  display: grid;
  gap: 12px;
  padding: 20px 24px 22px;
}
header {
  display: flex;
  align-items: center;
  gap: 10px;
}
header .avatar {
  --size: 44px;
}
header h3 {
  min-width: 0;
  font-size: 20px;
  overflow-wrap: anywhere;
}
header .icon-btn {
  flex: none;
}
.saved {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  font-size: 13px;
  color: var(--ok);
  white-space: nowrap;
}
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.icon-menu {
  width: max-content;
}
.icon-menu :deep(.trigger) {
  padding: 0 8px 0 6px;
  border-radius: 10px;
}
.icon-menu .avatar {
  --size: 34px;
}
.icon-menu .avatar :deep(svg) {
  font-size: inherit;
  color: inherit;
}
.icon-grid {
  display: grid;
  grid-template-columns: repeat(5, 44px);
  gap: 4px;
}
.icon-grid button {
  display: grid;
  place-items: center;
  height: 44px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--on-surface-variant);
  font-size: 26px;
  cursor: pointer;
}
.icon-grid button:hover {
  background: var(--state-hover);
}
.icon-grid button[aria-checked='true'] {
  background: var(--primary-container);
  color: var(--on-primary-container);
}
.hint {
  font-size: 13px;
  color: var(--on-surface-variant);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 高さに余裕があれば、アイコンの一覧を設定欄の外まで広げる */
@media (min-width: 720px) and (min-height: 760px) {
  dialog {
    max-height: none;
    overflow: visible;
  }
}
@media (max-width: 719px) {
  dialog {
    width: 100%;
    max-width: none;
    margin: auto 0 0;
    border-radius: 20px 20px 0 0;
  }
  .body {
    padding: 12px 16px calc(20px + env(safe-area-inset-bottom));
  }
  .actions .btn {
    width: 100%;
  }
}
</style>
