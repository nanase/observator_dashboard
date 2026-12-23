<script setup lang="ts">
import { computed } from 'vue';
import DeviceRow from '../components/DeviceRow.vue';
import TimeAxis from '../components/TimeAxis.vue';
import { CARD_METRICS, useCardMetric } from '../composables/useCardMetric';
import { useNow } from '../composables/useNow';
import { useObservations } from '../composables/useObservations';
import { deviceColors } from '../lib/colors';
import { startOfJstDay } from '../lib/format';
import { icons } from '../lib/icons';

const { latest, shownDevices, recentByDevice } = useObservations();
const now = useNow();
const cardMetric = useCardMetric();

const colors = computed(() => deviceColors(latest.value?.devices ?? []));

// グラフを毎秒描き直さないよう、右端は分の単位で動かす
const minute = computed(() => Math.ceil(now.value / 60) * 60);
const dayStart = computed(() => startOfJstDay(now.value));
const window24h = computed(() => ({
  from: minute.value - 86400,
  to: minute.value,
  dayStart: dayStart.value,
}));
</script>

<template>
  <div class="dashboard">
    <div class="toolbar">
      <RouterLink v-if="latest && latest.pendingCount > 0" to="/devices" class="pending">
        <component :is="icons['how-to-reg']" />承認待ちのデバイスが {{ latest.pendingCount }} 台あります
      </RouterLink>
      <div v-if="shownDevices.length" class="metric">
        <span class="metric-label">グラフ</span>
        <div class="segments" role="group" aria-label="グラフに出す指標">
          <button
            v-for="m in CARD_METRICS"
            :key="m.key"
            type="button"
            :aria-pressed="cardMetric === m.key"
            @click="cardMetric = m.key"
          >
            <component :is="icons[m.icon]" />{{ m.label }}
          </button>
        </div>
      </div>
    </div>

    <p v-if="latest && shownDevices.length === 0" class="empty">
      表示するデバイスがありません。<RouterLink to="/devices">デバイス</RouterLink>の画面で承認してください。
    </p>

    <template v-if="shownDevices.length">
      <div class="rooms">
        <!-- 行の側にも読み上げ用の項目名があるので、見出しは読み上げない -->
        <div class="heads" aria-hidden="true">
          <span><component :is="icons.room" />部屋</span>
          <span><component :is="icons.thermometer" />温度</span>
          <span><component :is="icons['swap-vert']" />最高・最低</span>
          <span><component :is="icons.humidity" />湿度</span>
          <TimeAxis v-bind="window24h" class="axis" />
          <div class="derived">
            <span><component :is="icons['dew-point']" />露点</span>
            <span><component :is="icons['water-drop']" />絶対湿度</span>
            <span><component :is="icons['mood-neutral']" />不快指数</span>
          </div>
          <span class="end"><component :is="icons.sensors" />受信</span>
        </div>
        <DeviceRow
          v-for="d in shownDevices"
          :key="d.id"
          :device="d"
          :recent="recentByDevice.get(d.id)"
          :color="colors.get(d.id) ?? 'var(--s1)'"
          :metric="cardMetric"
          :window="window24h"
        />
      </div>

      <div class="legend">
        <span><i class="ok"></i>3 分以内に受信</span>
        <span><i class="warn"></i>5 分以内</span>
        <span><i class="bad"></i>5 分以上（途絶）</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
}
.pending {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 8px 14px 8px 10px;
  border-radius: 10px;
  background: var(--warn-container);
  color: var(--on-warn-container);
  font-weight: 600;
  text-decoration: none;
}
.pending:hover {
  text-decoration: underline;
}
.pending svg {
  font-size: 20px;
}
.metric {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}
.metric-label {
  font-size: 13px;
  color: var(--on-surface-variant);
}
.segments {
  display: flex;
  padding: 3px;
  border-radius: 12px;
  background: var(--segment);
}
.segments button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 7px 13px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--on-surface-variant);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.segments button:hover {
  background: var(--state-hover);
}
.segments button[aria-pressed='true'] {
  background: var(--segment-current);
  color: var(--segment-current-fg);
  box-shadow: var(--segment-shadow);
}
.segments svg {
  font-size: 18px;
}
.empty {
  margin-top: 16px;
  color: var(--on-surface-variant);
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-top: 14px;
  font-size: 13px;
  color: var(--on-surface-variant);
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.legend i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.legend .ok {
  background: var(--dot-ok);
}
.legend .warn {
  background: var(--dot-warn);
}
.legend .bad {
  background: var(--dot-bad);
}

@media (min-width: 1100px) {
  .rooms {
    --cols: 158px 118px 96px 72px minmax(0, 1fr) 262px 128px;
    --col-gap: 14px;
    --derived-cols: 62px 80px 1fr;
    --temperature-size: 42px;
    margin-top: 10px;
  }
  .heads {
    display: grid;
    grid-template-columns: var(--cols);
    column-gap: var(--col-gap);
    align-items: end;
    padding-top: 6px;
    border-bottom: 2px solid var(--rule);
    font-size: 13px;
    font-weight: 600;
    color: var(--on-surface-variant);
  }
  .heads > span:not(.axis),
  .derived > span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding-bottom: 6px;
    white-space: nowrap;
  }
  .derived {
    display: grid;
    grid-template-columns: var(--derived-cols);
    gap: 6px;
  }
  .derived > span {
    gap: 2px;
  }
  .heads .end {
    justify-self: end;
  }
  .heads svg {
    font-size: 18px;
  }
}
/* グラフの幅を残すため、ほかの列を詰める */
@media (min-width: 1100px) and (max-width: 1219px) {
  .rooms {
    --cols: 150px 100px 94px 60px minmax(0, 1fr) 246px 124px;
    --col-gap: 11px;
    --derived-cols: 58px 78px 1fr;
    --temperature-size: 36px;
  }
}
@media (max-width: 1099px) {
  .toolbar {
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 10px;
  }
  .pending {
    padding: 6px 10px 6px 8px;
    font-size: 13px;
  }
  .heads {
    display: none;
  }
}
@media (min-width: 720px) and (max-width: 1099px) {
  .rooms {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 36px;
  }
  /* CO2 の段がある部屋は 2 部屋分の高さになる */
  .rooms > :deep(.tall) {
    grid-row: span 2;
  }
}
@media (max-width: 719px) {
  .metric {
    width: 100%;
  }
  .metric-label {
    display: none;
  }
  .segments {
    width: 100%;
  }
  .segments button {
    flex: 1;
    padding: 9px 4px;
  }
}
</style>
