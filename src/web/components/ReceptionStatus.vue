<script setup lang="ts">
// 最終受信からの経過時間。押すと受信時刻と、途絶していればその旨をポップアップで出す
import { computed } from 'vue';
import { useNow } from '../composables/useNow';
import { formatAgo, formatDateLong, formatTime } from '../lib/format';
import { icons } from '../lib/icons';
import { freshness, STALE_SECONDS } from '../lib/status';
import PopoverButton from './PopoverButton.vue';

const props = defineProps<{ lastSeenAt: number; variant?: 'text' | 'icon' }>();

const now = useNow();
const age = computed(() => now.value - props.lastSeenAt);
const state = computed(() => freshness(age.value));
const stale = computed(() => age.value > STALE_SECONDS);

const ICONS = { ok: 'check-circle', warn: 'schedule', bad: 'cloud-off' } as const;
</script>

<template>
  <PopoverButton
    v-if="variant !== 'icon' || stale"
    :label="stale ? '受信が途絶えています' : '最終受信'"
    :class="['reception', { stale, 'icon-only': variant === 'icon' }]"
  >
    <template #trigger>
      <component :is="icons[ICONS[state]]" class="mark" :class="state" />
      <span v-if="variant !== 'icon'">{{ formatAgo(age) }}</span>
    </template>
    <template v-if="stale">
      <strong class="title">{{ formatAgo(age) }}から受信がありません</strong>
      表示中の値は {{ formatDateLong(lastSeenAt) }} {{ formatTime(lastSeenAt) }} に受け取ったものです。
    </template>
    <template v-else>最終受信 {{ formatDateLong(lastSeenAt) }} {{ formatTime(lastSeenAt, true) }}</template>
  </PopoverButton>
</template>

<style scoped>
.reception {
  font-size: 13px;
  color: var(--on-surface-variant);
  white-space: nowrap;
}
.reception.stale {
  color: var(--error);
  font-weight: 600;
}
.reception :deep(.popover-trigger) {
  gap: 4px;
}
.mark {
  font-size: 18px;
}
.mark.ok {
  color: var(--dot-ok);
}
.mark.warn {
  color: var(--dot-warn);
}
.mark.bad {
  color: var(--error);
}
.icon-only .mark {
  font-size: 20px;
}
.title {
  display: block;
  font-weight: 600;
  margin-bottom: 2px;
}
</style>
