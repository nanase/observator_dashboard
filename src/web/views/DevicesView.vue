<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { Device, DevicePatch, DeviceStatus } from '../../shared/api';
import DeviceAvatar from '../components/DeviceAvatar.vue';
import DeviceSettings from '../components/DeviceSettings.vue';
import ReceptionStatus from '../components/ReceptionStatus.vue';
import { handleApiError, invalidateObservations } from '../composables/useObservations';
import { api } from '../lib/api';
import { deviceColors } from '../lib/colors';
import { formatNumber } from '../lib/format';
import { batteryIcon, type IconName, icons } from '../lib/icons';
import { formatTemperatureRange } from '../lib/range';
import { BATTERY_LOW, kindLabel, temperatureRangeState } from '../lib/status';

const devices = ref<Device[]>([]);
const loaded = ref(false);
const error = ref<string | null>(null);
const saved = ref<number | null>(null);
const editing = ref<number | null>(null);

async function load() {
  try {
    devices.value = await api.devices();
    loaded.value = true;
  } catch (e) {
    error.value = handleApiError(e);
  }
}
onMounted(load);

const byStatus = (status: DeviceStatus) =>
  devices.value.filter((d) => d.status === status).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
const pending = computed(() => byStatus('pending'));
const active = computed(() => byStatus('active'));
const ignored = computed(() => byStatus('ignored'));
const colors = computed(() => deviceColors(active.value));

const editingDevice = computed(() => active.value.find((d) => d.id === editing.value));
const openers = new Map<number, HTMLElement>();

function openSettings(id: number) {
  error.value = null;
  editing.value = id;
}
// ボタンを押してもフォーカスが移らないブラウザがあるので、自分で戻す
function closeSettings() {
  if (editing.value !== null) openers.get(editing.value)?.focus();
  editing.value = null;
}
// 無視すると設定欄ごと消えるので、移した先の見出しへフォーカスを移す
const ignoredSummary = ref<HTMLElement | null>(null);
watch(editingDevice, async (device) => {
  if (device || editing.value === null) return;
  editing.value = null;
  await nextTick();
  ignoredSummary.value?.focus();
});

async function save(device: Device, patch: DevicePatch) {
  const updated = await api.updateDevice(device.id, patch);
  devices.value = devices.value.map((d) => (d.id === updated.id ? updated : d));
}

let savedTimer: ReturnType<typeof setTimeout> | undefined;
function showSaved(id: number) {
  saved.value = id;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => (saved.value = null), 2000);
}

async function update(device: Device, patch: DevicePatch): Promise<boolean> {
  try {
    await save(device, patch);
    error.value = null;
    showSaved(device.id);
    await invalidateObservations();
    return true;
  } catch (e) {
    error.value = handleApiError(e);
    return false;
  }
}

// 承認したデバイスは末尾に並べる
function approve(device: Device) {
  const last = Math.max(-1, ...active.value.map((d) => d.sortOrder));
  return update(device, { status: 'active', sortOrder: last + 1 });
}

async function move(device: Device, offset: -1 | 1) {
  const list = [...active.value];
  const i = list.findIndex((d) => d.id === device.id);
  const j = i + offset;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  try {
    // 並び順を 0 から振り直し、変わったものだけを保存する
    for (const [index, d] of list.entries()) {
      if (d.sortOrder !== index) await save(d, { sortOrder: index });
    }
    error.value = null;
    showSaved(device.id);
    await invalidateObservations();
  } catch (e) {
    error.value = handleApiError(e);
    await load();
  }
}

const parseNumber = (value: string): number | null => (value.trim() === '' ? null : Number(value));

async function updateText(device: Device, key: 'name' | 'assetTag', value: string): Promise<boolean> {
  const text = value.trim();
  return update(device, { [key]: text === '' ? null : text });
}

async function updateNumber(
  device: Device,
  key: 'altitudeM' | 'temperatureMin' | 'temperatureMax',
  value: string,
): Promise<boolean> {
  const number = parseNumber(value);
  if (number !== null && !Number.isFinite(number)) {
    error.value = '数値を入力してください';
    return false;
  }
  return update(device, { [key]: number });
}

interface Fact {
  icon: IconName;
  text: string;
  warn?: boolean;
}

function facts(d: Device): Fact[] {
  const r = d.lastReading;
  const range = formatTemperatureRange(d.temperatureMin, d.temperatureMax);
  const state = temperatureRangeState(r?.temperature, d.temperatureMin, d.temperatureMax);
  const outside = state === 'below' || state === 'above';
  const out: (Fact | null)[] = [
    r ? null : { icon: 'cloud-off', text: '受信なし' },
    r?.temperature != null ? { icon: 'thermometer', text: `${formatNumber(r.temperature, 1)}℃` } : null,
    r?.humidity != null ? { icon: 'humidity', text: `${formatNumber(r.humidity, 0)}%` } : null,
    r?.co2 != null ? { icon: 'co2', text: `CO2 ${formatNumber(r.co2, 0)} ppm` } : null,
    r?.battery != null
      ? { icon: batteryIcon(r.battery), text: `電池 ${r.battery}%`, warn: r.battery < BATTERY_LOW }
      : null,
    range ? { icon: outside ? 'warning' : 'check-circle', text: `適正 ${range}`, warn: outside } : null,
  ];
  return out.filter((fact) => fact !== null);
}
</script>

<template>
  <div class="devices">
    <p v-if="error" class="error-message">{{ error }}</p>

    <section v-if="pending.length" class="pending">
      <h2><component :is="icons['how-to-reg']" />承認待ち</h2>
      <p class="hint">
        近くにある同じ機種も検出されます。自分のデバイスだけを承認してください。承認するまで観測値は記録されません。
      </p>
      <article v-for="d in pending" :key="d.id" class="row">
        <DeviceAvatar :device="d" />
        <div class="name">
          <h3>{{ d.address }}</h3>
          <p class="kind">{{ kindLabel(d.kind) }}</p>
        </div>
        <ul class="facts">
          <li v-for="fact in facts(d)" :key="fact.icon" :class="{ 'warn-value': fact.warn }">
            <component :is="icons[fact.icon]" />{{ fact.text }}
          </li>
        </ul>
        <ReceptionStatus :last-seen-at="d.lastSeenAt" class="seen" />
        <div class="decide">
          <button type="button" class="btn" @click="update(d, { status: 'ignored' })">
            <component :is="icons.block" />無視する
          </button>
          <button type="button" class="btn filled" @click="approve(d)"><component :is="icons.check" />承認する</button>
        </div>
      </article>
    </section>

    <section class="active">
      <h2><component :is="icons.devices" />デバイス</h2>
      <p v-if="loaded && active.length === 0" class="hint empty">承認済みのデバイスはまだありません。</p>
      <article v-for="(d, index) in active" :key="d.id" class="row" :class="{ hidden: d.hidden }">
        <DeviceAvatar :device="d" :color="colors.get(d.id)" />
        <div class="name">
          <h3>
            {{ d.name ?? d.address }}
            <span v-if="d.assetTag" class="asset-tag">{{ d.assetTag }}</span>
          </h3>
          <p class="kind">
            {{ kindLabel(d.kind) }}
            <span v-if="d.hidden" class="tag"><component :is="icons['visibility-off']" />非表示</span>
            <span v-if="saved === d.id" class="tag ok"><component :is="icons.check" />保存しました</span>
          </p>
        </div>
        <ul class="facts">
          <li v-for="fact in facts(d)" :key="fact.icon" :class="{ 'warn-value': fact.warn }">
            <component :is="icons[fact.icon]" />{{ fact.text }}
          </li>
        </ul>
        <ReceptionStatus :last-seen-at="d.lastSeenAt" class="seen" />
        <div class="order">
          <button type="button" class="icon-btn" aria-label="上へ" :disabled="index === 0" @click="move(d, -1)">
            <component :is="icons['expand-less']" />
          </button>
          <button
            type="button"
            class="icon-btn"
            aria-label="下へ"
            :disabled="index === active.length - 1"
            @click="move(d, 1)"
          >
            <component :is="icons['expand-more']" />
          </button>
        </div>
        <button
          :ref="(el) => void (el && openers.set(d.id, el as HTMLElement))"
          type="button"
          class="btn settings"
          aria-haspopup="dialog"
          @click="openSettings(d.id)"
        >
          <component :is="icons.settings" /><span class="text">設定</span>
        </button>
      </article>
    </section>

    <details v-if="ignored.length" class="ignored">
      <summary ref="ignoredSummary">
        <component :is="icons.block" />無視しているデバイス<span class="count">{{ ignored.length }}</span
        ><component :is="icons['expand-more']" class="caret" />
      </summary>
      <article v-for="d in ignored" :key="d.id" class="row">
        <DeviceAvatar :device="d" />
        <div class="name">
          <h3>
            {{ d.name ?? d.address }} <span v-if="d.assetTag" class="asset-tag">{{ d.assetTag }}</span>
          </h3>
          <p class="kind">{{ kindLabel(d.kind) }}・{{ d.address }}</p>
        </div>
        <button type="button" class="btn settings" @click="approve(d)"><component :is="icons.undo" />承認に戻す</button>
      </article>
    </details>

    <DeviceSettings
      v-if="editingDevice"
      :key="editingDevice.id"
      :device="editingDevice"
      :color="colors.get(editingDevice.id)"
      :saved="saved === editingDevice.id"
      :error="error"
      :update="update"
      :save-text="updateText"
      :save-number="updateNumber"
      @close="closeSettings"
    />
  </div>
</template>

<style scoped>
.devices {
  display: grid;
  gap: 20px;
}
h2 {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 17px;
}
h2 svg {
  font-size: 21px;
  color: var(--on-surface-variant);
}
.hint {
  font-size: 13px;
  color: var(--on-surface-variant);
}
.empty {
  margin-top: 10px;
}

.pending {
  display: grid;
  gap: 4px;
  padding: 12px 16px;
  border-radius: 14px;
  background: var(--attention);
}
.pending h2 svg {
  color: var(--attention-icon);
}
.active h2 {
  padding-bottom: 7px;
  border-bottom: 2px solid var(--rule);
}
.active .row {
  border-bottom: 1px solid var(--hairline);
}

.row {
  --size: 42px;
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 62px;
  padding: 8px 0;
}
.name {
  flex: 0 0 200px;
  min-width: 0;
}
.name h3 {
  font-size: 16px;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.row.hidden :is(.avatar, h3) {
  opacity: 0.6;
}
.kind {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  font-size: 12px;
  color: var(--muted);
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--on-surface-variant);
}
.tag.ok {
  color: var(--ok);
}
.facts {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 3px 16px;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.facts li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  white-space: nowrap;
}
.facts svg {
  font-size: 19px;
}
.facts li:not(.warn-value) svg {
  color: var(--on-surface-variant);
}
.order {
  display: flex;
}
.order .icon-btn {
  width: 36px;
  border-radius: 8px;
}
.decide {
  display: flex;
  gap: 8px;
}

.ignored summary {
  display: flex;
  align-items: center;
  gap: 7px;
  width: max-content;
  min-height: 44px;
  font-weight: 600;
  color: var(--on-surface-variant);
  cursor: pointer;
  list-style: none;
}
.ignored summary::-webkit-details-marker {
  display: none;
}
.ignored summary svg {
  font-size: 21px;
}
.ignored[open] .caret {
  rotate: 180deg;
}
.count {
  padding: 0 8px;
  border-radius: 9px;
  background: var(--segment);
  font-size: 13px;
}
.ignored .name {
  flex: 1;
}

@media (max-width: 1099px) {
  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    gap: 2px 10px;
    min-height: 0;
    padding: 9px 0;
  }
  .order .icon-btn {
    width: 38px;
  }
  .facts {
    grid-column: 2 / -1;
    gap: 2px 12px;
    font-size: 13px;
  }
  .facts svg {
    font-size: 17px;
  }
  .seen {
    justify-self: start;
  }
  .active .facts {
    grid-row: 2;
  }
  .active .seen {
    grid-column: 2;
    grid-row: 3;
    margin-top: 4px;
  }
  .pending h3 {
    font-size: 14px;
  }
  .pending .seen {
    grid-column: 3 / -1;
    grid-row: 1;
  }
  .decide {
    grid-column: 1 / -1;
    margin-top: 6px;
  }
  .decide .btn {
    flex: 1;
  }
  .ignored .settings {
    grid-column: 3 / -1;
  }
}
@media (max-width: 719px) {
  .active .settings {
    padding: 0 11px;
  }
  .active .settings .text {
    position: absolute;
    clip-path: inset(50%);
  }
}
</style>
