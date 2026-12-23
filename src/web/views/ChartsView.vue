<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import type { Device, SeriesResponse } from '../../shared/api';
import { absoluteHumidity, dewPoint, discomfortIndex, seaLevelPressure } from '../../shared/derived';
import type { Metric } from '../../shared/metrics';
import DeviceAvatar from '../components/DeviceAvatar.vue';
import MenuButton from '../components/MenuButton.vue';
import SeriesChart, { type ChartPoint, type ChartSeries } from '../components/SeriesChart.vue';
import { handleApiError, useObservations } from '../composables/useObservations';
import { api } from '../lib/api';
import { deviceColors } from '../lib/colors';
import { formatDate, jst } from '../lib/format';
import { deviceIcon, type IconName, icons } from '../lib/icons';
import { isCentral } from '../lib/status';

type RangeKey = '24h' | '7d' | '30d' | '1y' | 'custom';
type ChartMetric = 'temp' | 'hum' | 'dew' | 'ah' | 'di' | 'co2' | 'slp' | 'bat';

const RANGES: { key: RangeKey; label: string; seconds?: number }[] = [
  { key: '24h', label: '24 時間', seconds: 86400 },
  { key: '7d', label: '7 日', seconds: 7 * 86400 },
  { key: '30d', label: '30 日', seconds: 30 * 86400 },
  { key: '1y', label: '1 年', seconds: 365 * 86400 },
  { key: 'custom', label: '任意' },
];

// only: その指標を測っているデバイスの種類。セントラルは電池を持たない
const METRICS: Record<
  ChartMetric,
  {
    label: string;
    icon: IconName;
    unit: string;
    digits: number;
    source: Metric[];
    only?: 'central' | 'sensor';
    derived?: boolean;
  }
> = {
  temp: { label: '温度', icon: 'thermometer', unit: '℃', digits: 1, source: ['temperature'] },
  hum: { label: '湿度', icon: 'humidity', unit: '%', digits: 0, source: ['humidity'] },
  dew: { label: '露点', icon: 'dew-point', unit: '℃', digits: 1, source: ['temperature', 'humidity'], derived: true },
  ah: {
    label: '絶対湿度',
    icon: 'water-drop',
    unit: 'g/m³',
    digits: 1,
    source: ['temperature', 'humidity'],
    derived: true,
  },
  di: {
    label: '不快指数',
    icon: 'mood-neutral',
    unit: '',
    digits: 0,
    source: ['temperature', 'humidity'],
    derived: true,
  },
  co2: { label: 'CO2', icon: 'co2', unit: 'ppm', digits: 0, source: ['co2'], only: 'central' },
  slp: {
    label: '海面気圧',
    icon: 'speed',
    unit: 'hPa',
    digits: 1,
    source: ['pressure', 'temperature'],
    only: 'central',
  },
  bat: { label: '電池', icon: 'battery-full', unit: '%', digits: 0, source: ['battery'], only: 'sensor' },
};

// 測定値をそのまま描く指標
const DIRECT: Partial<Record<ChartMetric, Metric>> = {
  temp: 'temperature',
  hum: 'humidity',
  co2: 'co2',
  bat: 'battery',
};

const GRANULARITY: Record<string, string> = {
  '1m': '1 分ごとの値',
  '10m': '10 分ごとの最小〜最大（帯）と平均（線）',
  '1d': '1 日ごとの最小〜最大（帯）と平均（線）',
};

const STORAGE_KEY = 'observator.charts';
const { latest } = useObservations();

const today = () => {
  const p = new Date(Date.now() + 9 * 3600 * 1000);
  return p.toISOString().slice(0, 10);
};

const state = reactive({
  range: '24h' as RangeKey,
  metric: 'temp' as ChartMetric,
  selected: [] as number[],
  customFrom: '',
  customTo: today(),
});
try {
  Object.assign(state, JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'));
} catch {
  // 保存した条件が読めなければ既定のまま
}
watch(state, () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 保存できなくても表示には影響しない
  }
});

const devices = computed<Device[]>(() => latest.value?.devices ?? []);
const colors = computed(() => deviceColors(devices.value));
const metric = computed(() => METRICS[state.metric]);

// 初回は先頭の 3 台を選ぶ。一覧を読み込むまでは、保存した選択に触れない
watch(
  devices,
  (list) => {
    if (list.length === 0) return;
    const ids = new Set(list.map((d) => d.id));
    state.selected = state.selected.filter((id) => ids.has(id));
    if (state.selected.length === 0)
      state.selected = list
        .filter((d) => !d.hidden)
        .slice(0, 3)
        .map((d) => d.id);
  },
  { immediate: true },
);

const jstDate = (s: string) => Date.parse(`${s}T00:00:00+09:00`) / 1000;

const period = computed(() => {
  const now = Math.floor(Date.now() / 1000);
  if (state.range === 'custom') {
    const from = state.customFrom ? jstDate(state.customFrom) : now - 7 * 86400;
    const to = state.customTo ? jstDate(state.customTo) + 86400 : now;
    return { from: Math.min(from, to - 3600), to: Math.min(Math.max(from + 3600, to), now) };
  }
  const seconds = RANGES.find((r) => r.key === state.range)!.seconds!;
  return { from: now - seconds, to: now };
});

const rangeLabel = computed(() => RANGES.find((r) => r.key === state.range)?.label);
const selectedDevices = computed(() => devices.value.filter((d) => state.selected.includes(d.id)));
const AVATARS = 3;

const measures = (d: Device) => {
  const only = metric.value.only;
  return only === undefined || (only === 'central') === isCentral(d.kind);
};
const targets = computed(() => devices.value.filter((d) => state.selected.includes(d.id) && measures(d)));

const response = shallowRef<SeriesResponse | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
let sequence = 0;

watch(
  () => [targets.value.map((d) => d.id).join(','), period.value.from, period.value.to, metric.value.source.join(',')],
  async () => {
    const ids = targets.value.map((d) => d.id);
    const current = ++sequence;
    if (ids.length === 0) {
      response.value = null;
      return;
    }
    loading.value = true;
    try {
      const result = await api.series({ deviceIds: ids, ...period.value, metrics: metric.value.source });
      if (current === sequence) {
        response.value = result;
        error.value = null;
      }
    } catch (e) {
      if (current === sequence) error.value = handleApiError(e);
    } finally {
      if (current === sequence) loading.value = false;
    }
  },
  { immediate: true },
);

const band = computed(() => response.value !== null && response.value.resolution !== '1m' && !metric.value.derived);
const usesLocalPressure = computed(() => state.metric === 'slp' && targets.value.some((d) => d.altitudeM === null));

const chartSeries = computed<ChartSeries[]>(() => {
  const r = response.value;
  if (!r) return [];
  const offset = r.resolution === '1m' ? 0 : r.step / 2;
  return r.series.flatMap((s) => {
    const device = devices.value.find((d) => d.id === s.deviceId);
    if (!device) return [];
    const v = s.values;
    const at = (m: Metric, k: 'avg' | 'min' | 'max', i: number) => v[m]?.[k]?.[i] ?? v[m]?.avg[i] ?? null;
    const points: ChartPoint[] = [];
    s.ts.forEach((ts, i) => {
      const t = ts + offset;
      const T = at('temperature', 'avg', i);
      const H = at('humidity', 'avg', i);
      switch (state.metric) {
        case 'temp':
        case 'hum':
        case 'co2':
        case 'bat': {
          const m = DIRECT[state.metric]!;
          const mean = at(m, 'avg', i);
          if (mean !== null) points.push({ t, mean, lo: at(m, 'min', i) ?? mean, hi: at(m, 'max', i) ?? mean });
          break;
        }
        case 'dew':
        case 'ah':
        case 'di': {
          if (T === null || H === null || H <= 0) break;
          const f = state.metric === 'dew' ? dewPoint : state.metric === 'ah' ? absoluteHumidity : discomfortIndex;
          points.push({ t, mean: f(T, H) });
          break;
        }
        case 'slp': {
          const p = at('pressure', 'avg', i);
          if (p === null) break;
          const convert = (x: number | null) => {
            const local = x ?? p;
            return device.altitudeM !== null && T !== null ? seaLevelPressure(local, T, device.altitudeM) : local;
          };
          points.push({
            t,
            mean: convert(p),
            lo: convert(at('pressure', 'min', i)),
            hi: convert(at('pressure', 'max', i)),
          });
          break;
        }
      }
    });
    return [
      {
        id: device.id,
        name: device.name ?? device.address,
        icon: deviceIcon(device.icon, isCentral(device.kind)),
        color: colors.value.get(device.id) ?? 'var(--s1)',
        points,
      },
    ];
  });
});

const chartRange = computed(() => {
  if (state.metric !== 'temp' || targets.value.length !== 1) return null;
  const d = targets.value[0];
  return d.temperatureMin === null && d.temperatureMax === null
    ? null
    : { min: d.temperatureMin, max: d.temperatureMax };
});

const subtitle = computed(() => {
  const r = response.value;
  const { from, to } = period.value;
  const date = (t: number) => (jst(from).year === jst(to).year ? formatDate(t) : `${jst(t).year}/${formatDate(t)}`);
  const span = `${date(from)} 〜 ${date(to)}`;
  if (!r) return span;
  return `${span} · ${metric.value.derived ? GRANULARITY[r.resolution].replace(/最小〜最大（帯）と/, '') + '（平均から計算）' : GRANULARITY[r.resolution]}`;
});

function toggle(id: number) {
  state.selected = state.selected.includes(id) ? state.selected.filter((x) => x !== id) : [...state.selected, id];
}
</script>

<template>
  <section class="charts">
    <div class="conditions" role="group" aria-label="グラフの条件">
      <h2 class="metric">
        <MenuButton :label="`指標: ${metric.label}`" plain>
          <template #trigger>
            <component :is="icons[metric.icon]" />{{ usesLocalPressure ? '気圧' : metric.label
            }}<small v-if="metric.unit">{{ metric.unit }}</small>
          </template>
          <template #default="{ close }">
            <button
              v-for="(m, key) in METRICS"
              :key="key"
              type="button"
              class="item"
              :aria-pressed="state.metric === key"
              @click="
                state.metric = key;
                close();
              "
            >
              <component :is="icons[m.icon]" />{{ m.label }}<component :is="icons.check" class="mark" />
            </button>
          </template>
        </MenuButton>
      </h2>

      <MenuButton :label="`期間: ${rangeLabel}`" class="period" align="end">
        <template #trigger><component :is="icons.calendar" class="calendar" />{{ rangeLabel }}</template>
        <template #default="{ close }">
          <button
            v-for="r in RANGES"
            :key="r.key"
            type="button"
            class="item"
            :aria-pressed="state.range === r.key"
            @click="
              state.range = r.key;
              r.key !== 'custom' && close();
            "
          >
            {{ r.label }}<component :is="icons.check" class="mark" />
          </button>
          <div v-if="state.range === 'custom'" class="custom">
            <label>開始日<input v-model="state.customFrom" type="date" :max="state.customTo" /></label>
            <label>終了日<input v-model="state.customTo" type="date" :max="today()" /></label>
          </div>
        </template>
      </MenuButton>

      <MenuButton :label="`デバイス: ${selectedDevices.length} 台を選択中`" class="targets" align="end">
        <template #trigger>
          <span v-if="selectedDevices.length" class="avatars">
            <DeviceAvatar
              v-for="d in selectedDevices.slice(0, AVATARS)"
              :key="d.id"
              :device="d"
              :color="colors.get(d.id)"
            />
            <span v-if="selectedDevices.length > AVATARS" class="more">+{{ selectedDevices.length - AVATARS }}</span>
          </span>
          <span v-else>デバイスを選択</span>
        </template>
        <button
          v-for="d in devices"
          :key="d.id"
          type="button"
          class="item"
          :class="{ na: !measures(d) }"
          :aria-pressed="state.selected.includes(d.id)"
          @click="toggle(d.id)"
        >
          <DeviceAvatar :device="d" :color="colors.get(d.id)" />
          <span class="name">{{ d.name ?? d.address }}<small v-if="!measures(d)">この指標は測っていません</small></span>
          <component :is="state.selected.includes(d.id) ? icons['check-circle'] : icons.circle" class="mark" />
        </button>
      </MenuButton>
    </div>

    <div>
      <div class="about">
        <p class="sub">{{ subtitle }}</p>
        <ul class="legend">
          <li v-for="s in chartSeries" :key="s.id" :style="{ '--c': s.color }">
            <span class="key"></span>{{ s.name }}
          </li>
          <li v-if="band && chartSeries.length"><span class="bandkey"></span>帯 = 最小〜最大、線 = 平均</li>
          <li v-if="chartRange"><span class="rangekey"></span>適正範囲</li>
        </ul>
      </div>
      <p v-if="error" class="message">グラフを読み込めませんでした（{{ error }}）</p>
      <p v-else-if="targets.length === 0" class="message">
        {{
          metric.only === 'central'
            ? 'この指標を測っているのはセントラルだけです。セントラルを選んでください。'
            : metric.only === 'sensor'
              ? 'この指標があるのは温湿度計だけです。温湿度計を選んでください。'
              : '表示するデバイスを選んでください。'
        }}
      </p>
      <p v-else-if="!loading && chartSeries.every((s) => s.points.length === 0)" class="message">
        この期間のデータはありません。
      </p>
      <SeriesChart
        v-else-if="response"
        :series="chartSeries"
        :from="period.from"
        :to="period.to"
        :step="response.step"
        :band="band"
        :unit="metric.unit"
        :digits="metric.digits"
        :label="`${metric.label}の推移`"
        :range="chartRange"
        :class="{ loading }"
      />
      <p class="note">
        <template v-if="metric.derived">露点・絶対湿度・不快指数は、温度と湿度の平均から計算した近似値です。</template>
        <template v-if="usesLocalPressure">標高が未設定のデバイスは現地気圧で描いています。</template>
        <template v-if="response?.resolution === '1d'">1 日ごとの集計は前日までです。</template>
      </p>
    </div>
  </section>
</template>

<style scoped>
.conditions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.metric {
  margin: 0 auto 0 -12px;
}
.metric :deep(.trigger) {
  gap: 8px;
  min-height: 50px;
  font-size: 25px;
}
.metric :deep(.trigger > svg) {
  font-size: 30px;
}
.metric :deep(.trigger > .caret) {
  font-size: 24px;
}
.metric small {
  font-size: 16px;
  font-weight: 400;
  color: var(--on-surface-variant);
}
.item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 4px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.item:hover {
  background: var(--state-hover);
}
.item > svg {
  font-size: 22px;
  color: var(--on-surface-variant);
}
.item > .mark {
  margin-left: auto;
  color: var(--muted);
}
.item[aria-pressed='true'] > .mark {
  color: var(--primary);
}
:is(.metric, .period) .item[aria-pressed='true'] {
  background: var(--primary-container);
}
:is(.metric, .period) .item[aria-pressed='false'] > .mark {
  visibility: hidden;
}
.item .name {
  min-width: 0;
  overflow-wrap: anywhere;
}
.item small {
  display: block;
  font-size: 12px;
  font-weight: 400;
  color: var(--on-surface-variant);
}
.item.na :is(.avatar, .name) {
  opacity: 0.6;
}
.targets {
  --size: 32px;
}
.targets :deep(.trigger) {
  padding-left: 6px;
}
.targets :deep(.trigger > span:not(.avatars)) {
  padding-left: 6px;
}
.avatars {
  display: flex;
  align-items: center;
}
.avatars > .avatar {
  box-sizing: content-box;
  border: 2px solid var(--surface);
}
.avatars > .avatar + .avatar {
  margin-left: -10px;
}
/* 丸いアイコンの色は部屋の色に合わせる */
.avatars :deep(svg),
.item .avatar :deep(svg) {
  font-size: inherit;
  color: inherit;
}
.more {
  padding: 0 2px 0 4px;
  font-size: 13px;
  color: var(--on-surface-variant);
}
.custom {
  display: grid;
  gap: 8px;
  margin-top: 6px;
  padding: 10px;
  border-top: 1px solid var(--hairline);
}
.custom label {
  display: grid;
  gap: 4px;
  font-size: 13px;
  color: var(--on-surface-variant);
}
.custom input {
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--outline);
  border-radius: 10px;
  background: var(--surface);
  color: var(--on-surface);
  font-size: 16px;
}
.about {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 20px;
  margin-bottom: 14px;
  color: var(--on-surface-variant);
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  overflow-wrap: anywhere;
}
.legend .key {
  flex: none;
  width: 16px;
  height: 3px;
  border-radius: 2px;
  background: var(--c);
}
.legend .bandkey {
  width: 16px;
  height: 10px;
  border-radius: 2px;
  background: var(--muted);
  opacity: 0.35;
}
.legend .rangekey {
  width: 16px;
  height: 10px;
  border-radius: 2px;
  background: var(--range-wash);
  box-shadow: inset 0 0 0 1px var(--range-line);
}
.message {
  padding: 48px 0;
  text-align: center;
  color: var(--on-surface-variant);
}
.note {
  font-size: 12px;
  color: var(--muted);
  margin-top: 8px;
}
.loading {
  opacity: 0.6;
  transition: opacity 0.2s;
}

@media (max-width: 719px) {
  .conditions {
    flex-wrap: wrap;
    gap: 6px 4px;
  }
  .metric small {
    font-size: 14px;
  }
  .metric :deep(.trigger) {
    gap: 4px;
    padding: 0 6px 0 10px;
    font-size: 20px;
  }
  .metric :deep(.trigger > svg) {
    font-size: 25px;
  }
  .period :deep(.trigger),
  .targets :deep(.trigger) {
    gap: 2px;
    padding: 0 4px 0 8px;
    font-size: 13px;
  }
  .targets :deep(.trigger) {
    --size: 28px;
    padding-left: 4px;
  }
  .period .calendar {
    display: none;
  }
  .avatars > .avatar + .avatar {
    margin-left: -14px;
  }
  .about {
    font-size: 13px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .loading {
    transition: none;
  }
}
</style>
