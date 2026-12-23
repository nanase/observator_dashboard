<script setup lang="ts">
// 24 時間のグラフに添える時刻の目盛り。一覧の見出しと、スマホの各グラフの下に出す
import { computed } from 'vue';
import { dayTicks } from '../lib/spark';

const props = defineProps<{ from: number; to: number; dayStart: number }>();

// 右端の「いま」に重なる目盛りは出さない
const ticks = computed(() => dayTicks(props).filter((tick) => tick.ratio < 0.86));
</script>

<template>
  <span class="axis" aria-hidden="true">
    <span v-for="tick in ticks" :key="tick.t" :style="{ left: `${tick.ratio * 100}%` }">{{ tick.hour }}時</span>
    <span class="now">いま</span>
  </span>
</template>

<style scoped>
.axis {
  position: relative;
  display: block;
  height: 18px;
  font-size: 12px;
  font-weight: 400;
  color: var(--muted);
  white-space: nowrap;
}
.axis span {
  position: absolute;
  translate: -50% 0;
}
.axis .now {
  right: 0;
  translate: none;
}
</style>
