<script setup lang="ts">
// PC の小窓やスマホのホーム画面から開く、温度と湿度を中心にした表示
import { computed } from 'vue';
import { seaLevelPressure } from '../../shared/derived';
import DeviceAvatar from '../components/DeviceAvatar.vue';
import DeviceSignal from '../components/DeviceSignal.vue';
import ReceptionStatus from '../components/ReceptionStatus.vue';
import { useNow } from '../composables/useNow';
import { useObservations } from '../composables/useObservations';
import { deviceColors } from '../lib/colors';
import { formatAgo, formatNumber, formatTime } from '../lib/format';
import { icons } from '../lib/icons';
import { attentionOf, isCentral, STALE_SECONDS } from '../lib/status';

const { latest, shownDevices, fetchedAt } = useObservations();
const now = useNow();
const colors = computed(() => deviceColors(latest.value?.devices ?? []));

const rows = computed(() =>
  shownDevices.value.map((d) => {
    const r = d.lastReading;
    const p = r?.pressure ?? null;
    const t = r?.temperature ?? null;
    return {
      device: d,
      name: d.name ?? d.address,
      color: colors.value.get(d.id) ?? 'var(--s1)',
      central: isCentral(d.kind),
      stale: now.value - d.lastSeenAt > STALE_SECONDS,
      attention: attentionOf(d, now.value),
      temperature: t,
      humidity: r?.humidity ?? null,
      battery: r?.battery ?? null,
      rssi: r?.rssi ?? null,
      co2: r?.co2 ?? null,
      pressure:
        p === null
          ? null
          : d.altitudeM !== null && t !== null
            ? { label: '海面', value: seaLevelPressure(p, t, d.altitudeM) }
            : { label: '現地', value: p },
    };
  }),
);
</script>

<template>
  <div class="mini">
    <header class="top">
      <span class="u">
        <component :is="icons.update" />{{ formatTime(now) }}
        <template v-if="fetchedAt">・{{ formatAgo(now - fetchedAt) }}</template>
      </span>
      <RouterLink to="/" class="icon-btn" aria-label="ダッシュボードを開く"
        ><component :is="icons.dashboard"
      /></RouterLink>
    </header>
    <ul class="list">
      <li
        v-for="row in rows"
        :key="row.device.id"
        class="row"
        :class="{ stale: row.stale, attention: row.attention.any }"
      >
        <DeviceAvatar :device="row.device" :color="row.color" class="dim" />
        <div class="who">
          <span class="nm">
            <span class="n dim">{{ row.name }}</span>
            <span v-if="row.device.assetTag" class="tag dim">{{ row.device.assetTag }}</span>
            <component :is="icons.warning" v-if="row.attention.any" class="alert" role="img" aria-label="注意" />
            <ReceptionStatus :last-seen-at="row.device.lastSeenAt" variant="icon" />
          </span>
          <DeviceSignal :battery="row.battery" :rssi="row.rssi" :central="row.central" class="dim" />
        </div>
        <span class="vals dim">
          <span class="t" :class="{ out: row.attention.range }"
            >{{ formatNumber(row.temperature, 1) }}<small>℃</small></span
          >
          <span class="h">{{ formatNumber(row.humidity, 0) }}<small>%</small></span>
        </span>
        <div v-if="row.co2 !== null || row.pressure" class="extra dim">
          <span v-if="row.co2 !== null" :class="{ 'warn-value': row.attention.co2 }" title="CO2">
            <component :is="icons.co2" /><b>{{ formatNumber(row.co2, 0) }}</b
            >ppm
          </span>
          <span v-if="row.pressure" :title="`${row.pressure.label}気圧`">
            <component :is="icons.speed" /><b>{{ formatNumber(row.pressure.value, 1) }}</b
            >hPa
          </span>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.mini {
  max-width: 560px;
  margin: 0 auto;
  min-height: 100vh;
}
.top {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 0 8px 0 16px;
  border-bottom: 1px solid var(--hairline);
  font-size: 12px;
  color: var(--on-surface-variant);
}
.top .u {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.top .u svg {
  font-size: 16px;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0 0 8px;
}
.row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 2px 10px;
  padding: 8px 16px;
}
.row + .row {
  border-top: 1px solid var(--hairline);
}
.row.attention {
  background: var(--attention);
}
.avatar {
  --size: 32px;
}
.who {
  display: grid;
  min-width: 0;
  line-height: 1.3;
}
.nm {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
}
.nm .n {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nm .tag {
  flex: none;
  font-size: 11px;
  font-weight: 400;
  color: var(--muted);
}
.nm .alert {
  flex: none;
  font-size: 17px;
  color: var(--attention-icon);
}
.signal {
  font-size: 11px;
}
.signal :deep(svg) {
  font-size: 13px;
}
.vals {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.t {
  font-size: 28px;
  line-height: 1;
  letter-spacing: -0.5px;
}
.t.out {
  color: var(--warn);
}
.t small,
.h small {
  font-size: 13px;
  color: var(--on-surface-variant);
  margin-left: 1px;
  letter-spacing: 0;
}
.h {
  font-size: 20px;
  line-height: 1;
  min-width: 2.8em;
  text-align: right;
}
.extra {
  grid-column: 2 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-size: 12px;
  color: var(--on-surface-variant);
}
.extra span {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
}
.extra b {
  font-size: 17px;
  font-weight: 400;
  color: var(--on-surface);
}
.extra svg {
  align-self: center;
  font-size: 16px;
}
.extra .warn-value {
  font-weight: 400;
}
.extra .warn-value b {
  color: inherit;
}
.row.stale .dim {
  opacity: 0.42;
  filter: grayscale(1);
}
</style>
