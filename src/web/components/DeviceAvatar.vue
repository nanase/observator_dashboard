<script setup lang="ts">
// デバイスの色を薄く敷いた丸いアイコン。大きさは --size で決める
import { computed } from 'vue';
import type { Device } from '../../shared/api';
import { deviceIcon } from '../lib/icons';
import { isCentral } from '../lib/status';

const props = defineProps<{ device: Pick<Device, 'icon' | 'kind'>; color?: string }>();

const icon = computed(() => deviceIcon(props.device.icon, isCentral(props.device.kind)));
</script>

<template>
  <span class="avatar" :style="{ '--c': color ?? 'var(--muted)' }"><component :is="icon" /></span>
</template>

<style scoped>
.avatar {
  width: var(--size, 40px);
  height: var(--size, 40px);
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex: none;
  font-size: calc(var(--size, 40px) * 0.6);
  background: color-mix(in srgb, var(--c) var(--avatar-bg-mix), var(--avatar-bg-base));
  color: color-mix(in srgb, var(--c) var(--avatar-fg-mix), var(--avatar-fg-base));
}
</style>
