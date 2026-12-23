<script setup lang="ts">
// ダッシュボードの 1 部屋。PC では見出しの列（--cols）に合わせて横に並べ、狭い画面では縦に積む
import { computed } from 'vue';
import type { Device } from '../../shared/api';
import { absoluteHumidity, dewPoint, discomfortIndex, discomfortLabel, seaLevelPressure } from '../../shared/derived';
import { useNow } from '../composables/useNow';
import { formatNumber, formatTime } from '../lib/format';
import { icons, moodIcon } from '../lib/icons';
import { temperatureRangeLabel } from '../lib/range';
import { type CardMetric, type RecentSeries, sparksOf, type TimeWindow, todayExtremes } from '../lib/spark';
import { attentionOf, co2Level, isCentral, kindLabel, STALE_SECONDS } from '../lib/status';
import DeviceAvatar from './DeviceAvatar.vue';
import DeviceSignal from './DeviceSignal.vue';
import ReceptionStatus from './ReceptionStatus.vue';
import SparkLine from './SparkLine.vue';
import TimeAxis from './TimeAxis.vue';

const props = defineProps<{
  device: Device;
  recent?: RecentSeries;
  color: string;
  metric: CardMetric;
  window: TimeWindow;
}>();

const now = useNow();
const reading = computed(() => props.device.lastReading);
const stale = computed(() => now.value - props.device.lastSeenAt > STALE_SECONDS);
const attention = computed(() => attentionOf(props.device, now.value));
const name = computed(() => props.device.name ?? props.device.address);

const temperature = computed(() => reading.value?.temperature ?? null);
const humidity = computed(() => reading.value?.humidity ?? null);
const derived = computed(() => {
  const t = temperature.value;
  const h = humidity.value;
  if (t === null || h === null || h <= 0) return null;
  const di = discomfortIndex(t, h);
  return { dew: dewPoint(t, h), absolute: absoluteHumidity(t, h), di, diLabel: discomfortLabel(di) };
});

const co2 = computed(() => {
  const value = reading.value?.co2 ?? null;
  return value === null ? null : { value, ...co2Level(value) };
});
const pressure = computed(() => {
  const local = reading.value?.pressure ?? null;
  if (local === null) return null;
  const t = temperature.value;
  const altitude = props.device.altitudeM;
  return { local, altitude, seaLevel: altitude !== null && t !== null ? seaLevelPressure(local, t, altitude) : null };
});

const today = computed(() => todayExtremes(props.recent, props.window.dayStart));
const sparks = computed(() => sparksOf(props.device, props.recent, props.metric));
const onTemperature = computed(() => (sparks.value.primary?.metric ?? 'temperature') === 'temperature');

const range = computed(() => ({ min: props.device.temperatureMin, max: props.device.temperatureMax }));
const rangeLabel = computed(() =>
  temperatureRangeLabel(range.value.min, range.value.max, attention.value.range, onTemperature.value),
);
</script>

<template>
  <article class="room" :class="{ attention: attention.any, stale, tall: co2 || pressure }" :aria-label="name">
    <div class="line">
      <div class="lead">
        <div class="who">
          <DeviceAvatar :device="device" :color="color" class="dim" />
          <div>
            <h2>
              <component :is="icons.warning" v-if="attention.any" class="alert" role="img" aria-label="注意" />{{
                name
              }}
              <span v-if="device.assetTag" class="asset-tag">{{ device.assetTag }}</span>
            </h2>
            <p class="kind">{{ kindLabel(device.kind) }}</p>
          </div>
        </div>
        <p class="temperature dim" :class="{ out: attention.range }">
          <span class="sr">温度 </span>{{ formatNumber(temperature, 1) }}<span class="unit">℃</span>
        </p>
        <p class="humidity dim">
          <span class="sr">湿度 </span>{{ formatNumber(humidity, 0) }}<span class="unit">%</span>
        </p>
      </div>

      <div class="reception-cell">
        <ReceptionStatus :last-seen-at="device.lastSeenAt" />
        <DeviceSignal
          :battery="reading?.battery ?? null"
          :rssi="reading?.rssi ?? null"
          :central="isCentral(device.kind)"
        />
      </div>

      <div class="trend">
        <div class="chart dim">
          <div class="plot">
            <SparkLine
              v-if="sparks.primary && recent"
              :spark="sparks.primary"
              :ts="recent.ts"
              :window="window"
              :color="color"
              :markers="onTemperature ? today : null"
              :range="onTemperature ? range : null"
              :inset="rangeLabel ? 28 : undefined"
            />
            <span v-if="rangeLabel" class="range-label" :class="{ out: attention.range }">
              <component :is="attention.range ? icons.warning : icons['check-circle']" />{{ rangeLabel }}
            </span>
          </div>
          <TimeAxis v-bind="window" class="own-axis" />
        </div>
        <div class="extremes dim">
          <span title="今日の最高">
            <component :is="icons['arrow-upward']" class="hot" /><span class="sr">今日の最高 </span>
            <b>{{ formatNumber(today?.max.v, 1) }}</b
            ><time v-if="today">{{ formatTime(today.max.t) }}</time>
          </span>
          <span title="今日の最低">
            <component :is="icons['arrow-downward']" class="cold" /><span class="sr">今日の最低 </span>
            <b>{{ formatNumber(today?.min.v, 1) }}</b
            ><time v-if="today">{{ formatTime(today.min.t) }}</time>
          </span>
        </div>
      </div>

      <dl v-if="derived" class="derived dim">
        <div>
          <dt><component :is="icons['dew-point']" />露点</dt>
          <dd>
            <b>{{ formatNumber(derived.dew, 1) }}</b
            ><small>℃</small>
          </dd>
        </div>
        <div>
          <dt><component :is="icons['water-drop']" />絶対湿度</dt>
          <dd>
            <b>{{ formatNumber(derived.absolute, 1) }}</b
            ><small>g/m³</small>
          </dd>
        </div>
        <div>
          <dt><component :is="icons[moodIcon(derived.di)]" />不快指数</dt>
          <dd>
            <b>{{ formatNumber(derived.di, 0) }}</b
            ><small class="mood">{{ derived.diLabel }}</small>
          </dd>
        </div>
      </dl>
    </div>

    <div v-if="co2 || pressure" class="line air dim">
      <div v-if="co2" class="co2" :class="{ high: attention.co2 }">
        <span class="label"><component :is="icons.co2" />CO2</span>
        <span class="value"
          ><b>{{ formatNumber(co2.value, 0) }}</b
          ><small>ppm</small></span
        >
        <span class="note">
          <component :is="icons.warning" v-if="attention.co2" /><b>{{ co2.label }}</b
          >{{ co2.note }}
        </span>
      </div>
      <div v-if="sparks.co2 && recent" class="chart">
        <div class="plot">
          <SparkLine :spark="sparks.co2" :ts="recent.ts" :window="window" :color="color" />
        </div>
        <TimeAxis v-bind="window" class="own-axis" />
      </div>
      <div v-if="pressure" class="pressure">
        <span class="label"
          ><component :is="icons.speed" />{{ pressure.seaLevel === null ? '現地気圧' : '海面気圧' }}</span
        >
        <span class="value"
          ><b>{{ formatNumber(pressure.seaLevel ?? pressure.local, 1) }}</b
          ><small>hPa</small></span
        >
        <span v-if="pressure.seaLevel === null" class="note">標高を設定すると海面気圧を出します</span>
        <span v-else class="note">
          <span>現地 {{ formatNumber(pressure.local, 1) }} hPa</span>
          <span>標高 {{ formatNumber(pressure.altitude, 0) }} m</span>
        </span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.room {
  min-width: 0;
  border-bottom: 1px solid var(--hairline);
}
.room.attention {
  --row: var(--attention);
  background: var(--attention);
  box-shadow:
    -12px 0 var(--attention),
    12px 0 var(--attention);
}
.stale .dim {
  opacity: 0.42;
  filter: grayscale(1);
}

.who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.who > div {
  min-width: 0;
}
.who h2 {
  font-size: 17px;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.alert {
  margin-right: 3px;
  font-size: 19px;
  vertical-align: -3px;
  color: var(--attention-icon);
}
.kind {
  font-size: 12px;
  line-height: 1.3;
  color: var(--muted);
}

.temperature,
.humidity {
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.02em;
  white-space: nowrap;
}
.unit {
  margin-left: 2px;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--on-surface-variant);
}
.temperature .unit {
  font-size: 17px;
  vertical-align: 14px;
}
.temperature.out {
  color: var(--warn);
}
.humidity .unit {
  font-size: 15px;
}

.reception-cell {
  display: flex;
  min-width: 0;
}

.chart {
  min-width: 0;
}
.plot {
  position: relative;
}
.range-label {
  position: absolute;
  left: 6px;
  bottom: 4px;
  max-width: calc(100% - 12px);
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px 0 3px;
  border-radius: 6px;
  background: var(--surface);
  color: var(--ok);
  font-size: 13px;
  line-height: 1.4;
  pointer-events: none;
}
.range-label svg {
  font-size: 16px;
}
.range-label.out {
  background: var(--warn-container);
  color: var(--on-warn-container);
  font-weight: 600;
}

.extremes {
  display: grid;
  gap: 2px;
  font-size: 13px;
  white-space: nowrap;
}
.extremes > span {
  display: flex;
  align-items: center;
  gap: 4px;
}
.extremes svg {
  font-size: 16px;
}
.extremes b {
  min-width: 2em;
  font-size: 16px;
  font-weight: 600;
}
.extremes time {
  margin-left: 4px;
  color: var(--muted);
}
.hot {
  color: var(--hot);
}
.cold {
  color: var(--cold);
}

.derived {
  margin: 0;
}
.derived dt {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--on-surface-variant);
  white-space: nowrap;
}
.derived dt svg {
  font-size: 16px;
}
.derived dd {
  margin: 0;
  white-space: nowrap;
}
.derived b {
  font-weight: 600;
}
.derived small {
  margin-left: 3px;
  font-size: 12px;
  color: var(--on-surface-variant);
}

.co2,
.pressure {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 12px;
}
.label,
.note {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--on-surface-variant);
  white-space: nowrap;
}
.label svg {
  font-size: 18px;
}
.note {
  gap: 8px;
}
.note svg {
  margin-right: -5px;
  font-size: 16px;
}
.note b {
  font-weight: 600;
}
.value {
  white-space: nowrap;
}
.value b {
  font-size: 26px;
  font-weight: 500;
}
.value small {
  margin-left: 3px;
  color: var(--on-surface-variant);
}
.co2.high {
  background: var(--warn-container);
  color: var(--on-warn-container);
}
.co2.high :is(.label, .note, small) {
  color: inherit;
}

@media (min-width: 1100px) {
  .line {
    display: grid;
    grid-template-columns: var(--cols);
    column-gap: var(--col-gap);
    align-items: center;
    min-height: 88px;
  }
  .lead,
  .trend {
    display: contents;
  }
  .line > *,
  .lead > *,
  .trend > * {
    grid-row: 1;
  }
  .who {
    grid-column: 1;
    --size: 46px;
  }
  .temperature {
    grid-column: 2;
    font-size: var(--temperature-size);
  }
  .extremes {
    grid-column: 3;
  }
  .humidity {
    grid-column: 4;
    font-size: 28px;
  }
  .chart {
    grid-column: 5;
    align-self: stretch;
  }
  .plot {
    height: 100%;
  }
  .own-axis {
    display: none;
  }
  .derived {
    grid-column: 6;
    display: grid;
    grid-template-columns: var(--derived-cols);
    gap: 6px;
    align-items: start;
  }
  /* 項目の名前は一覧の見出しにある */
  .derived dt {
    position: absolute;
    clip-path: inset(50%);
  }
  .derived b {
    font-size: 17px;
  }
  .derived .mood {
    display: block;
    margin: 0;
    line-height: 1.25;
    white-space: normal;
  }
  .reception-cell {
    grid-column: 7;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
  }
  .air {
    min-height: 76px;
    border-top: 1px solid var(--hairline);
  }
  .room:not(.attention) .air {
    background: var(--surface-sub);
  }
  .co2 {
    grid-column: 1 / 5;
    margin-left: 56px;
    padding: 8px 14px;
    border-radius: 12px;
  }
  .pressure {
    grid-column: 6 / 8;
  }
}

@media (max-width: 1099px) {
  .line {
    display: grid;
    gap: 6px;
    padding: 10px 0;
  }
  .lead {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .who {
    flex: 1;
  }
  .temperature {
    font-size: 34px;
  }
  .temperature .unit {
    font-size: 15px;
    vertical-align: 11px;
  }
  .humidity {
    min-width: 52px;
    font-size: 28px;
    text-align: right;
  }
  .reception-cell {
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    margin-left: 50px;
  }
  .trend {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 14px;
  }
  .plot {
    height: 72px;
  }
  .extremes {
    align-content: start;
    padding-top: 8px;
  }
  .derived {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
  }
  .derived b {
    font-size: 14px;
  }
  .air {
    padding: 10px;
    border-top: 1px solid var(--hairline);
  }
  .room:not(.attention) .air {
    margin-bottom: 10px;
    border: 0;
    border-radius: 12px;
    background: var(--surface-sub);
  }
  .co2.high {
    padding: 6px 14px;
    border-radius: 12px;
  }
  .value b {
    font-size: 22px;
  }
}
</style>
