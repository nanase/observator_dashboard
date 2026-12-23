<script setup lang="ts">
// 電池と電波
import { formatNumber } from '../lib/format';
import { batteryIcon, icons, signalIcon } from '../lib/icons';
import { BATTERY_LOW } from '../lib/status';

defineProps<{ battery: number | null; rssi: number | null; central: boolean }>();
</script>

<template>
  <span class="signal">
    <span
      v-if="battery !== null"
      class="it"
      :class="{ 'warn-value': battery < BATTERY_LOW }"
      :title="`電池 ${battery}%`"
    >
      <component :is="icons[batteryIcon(battery)]" /><span class="sr">電池 </span>{{ battery }}%
    </span>
    <span v-if="rssi !== null" class="it" :title="central ? 'Wi-Fi の電波' : 'BLE の電波'">
      <component :is="icons[signalIcon(rssi, central)]" /><span class="sr">電波 </span>{{ formatNumber(rssi, 0) }} dBm
    </span>
  </span>
</template>

<style scoped>
.signal {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--on-surface-variant);
  white-space: nowrap;
}
.it {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.signal svg {
  font-size: 1.33em;
}
</style>
