<script setup lang="ts">
// 一覧の中の直近 24 時間のグラフ。親の要素いっぱいに描く
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { formatNumber, formatTime } from '../lib/format';
import { dayTicks, type Point, type SparkConfig, type TimeWindow } from '../lib/spark';

const props = defineProps<{
  spark: SparkConfig;
  ts: number[];
  window: TimeWindow;
  color: string;
  markers?: { max: Point; min: Point } | null;
  range?: { min: number | null; max: number | null } | null;
  // 下に重ねる文字の分だけ、線を上げる
  inset?: number;
}>();

// 左上に出す文字の高さ
const TOP = 24;
const GAP_SECONDS = 300;

const root = ref<HTMLElement | null>(null);
const width = ref(270);
const height = ref(88);
const hover = ref<number | null>(null);
let observer: ResizeObserver | undefined;

onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    width.value = Math.max(80, Math.round(entry.contentRect.width));
    height.value = Math.max(48, Math.round(entry.contentRect.height));
  });
  if (root.value) observer.observe(root.value);
});
onBeforeUnmount(() => observer?.disconnect());

const points = computed(() => {
  const out: Point[] = [];
  props.ts.forEach((t, i) => {
    const v = props.spark.values[i];
    if (v !== null && v !== undefined) out.push({ t, v });
  });
  return out;
});

const extent = computed(() => {
  const values = points.value.map((p) => p.v);
  return { lo: Math.min(...values), hi: Math.max(...values) };
});

// 基準の線と適正範囲も入るように広げる
const domain = computed(() => {
  const extra = [props.spark.threshold, props.range?.min, props.range?.max].filter((v) => v != null);
  let lo = Math.min(extent.value.lo, ...extra);
  let hi = Math.max(extent.value.hi, ...extra);
  if (hi - lo < 0.5) {
    lo -= 0.25;
    hi += 0.25;
  }
  return { lo, hi };
});

const bottom = computed(() => height.value - (props.inset ?? 7));
const x = (t: number) => ((t - props.window.from) / (props.window.to - props.window.from)) * width.value;
const y = (v: number) =>
  bottom.value - ((v - domain.value.lo) / (domain.value.hi - domain.value.lo)) * (bottom.value - TOP);

// 受信の間隔が空いたところで線を切る
const segments = computed(() => {
  const out: Point[][] = [];
  let current: Point[] = [];
  for (const p of points.value) {
    if (current.length && p.t - current[current.length - 1].t > GAP_SECONDS) {
      out.push(current);
      current = [];
    }
    current.push(p);
  }
  if (current.length) out.push(current);
  return out;
});

const lineOf = (s: Point[]) => s.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('L');
const linePath = computed(() => segments.value.map((s) => `M${lineOf(s)}`).join(''));
const areaPath = computed(() =>
  segments.value
    .map(
      (s) =>
        `M${x(s[0].t).toFixed(1)},${height.value}L${lineOf(s)}L${x(s[s.length - 1].t).toFixed(1)},${height.value}Z`,
    )
    .join(''),
);

const last = computed(() => points.value[points.value.length - 1] ?? null);
const trailingGap = computed(() =>
  last.value && props.window.to - last.value.t > GAP_SECONDS ? x(last.value.t) + 3 : null,
);
const ticks = computed(() => dayTicks(props.window));

const rangeBand = computed(() => {
  if (!props.range || (props.range.min == null && props.range.max == null)) return null;
  const top = props.range.max == null ? 0 : y(props.range.max);
  const end = props.range.min == null ? height.value : y(props.range.min);
  return { top, height: Math.max(0, end - top) };
});

const hovered = computed(() => (hover.value === null ? null : (points.value[hover.value] ?? null)));

function onPointerMove(e: PointerEvent) {
  const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
  const t = props.window.from + ((e.clientX - rect.left) / rect.width) * (props.window.to - props.window.from);
  let best = -1;
  let bestDistance = Infinity;
  points.value.forEach((p, i) => {
    const d = Math.abs(p.t - t);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  });
  hover.value = best >= 0 && bestDistance < 900 ? best : null;
}
</script>

<template>
  <div ref="root" class="spark">
    <svg
      :viewBox="`0 0 ${width} ${height}`"
      role="img"
      :aria-label="`${spark.title}の直近 24 時間の推移`"
      @pointermove="onPointerMove"
      @pointerleave="hover = null"
    >
      <rect v-if="rangeBand" x="0" :y="rangeBand.top" :width="width" :height="rangeBand.height" class="range" />
      <template v-if="spark.threshold != null">
        <rect x="0" y="0" :width="width" :height="Math.max(0, y(spark.threshold))" class="over" />
        <line x1="0" :x2="width" :y1="y(spark.threshold)" :y2="y(spark.threshold)" class="threshold" />
        <text class="threshold-label" :x="width / 2" :y="y(spark.threshold) + 13" text-anchor="middle">
          {{ spark.threshold }}
        </text>
      </template>
      <line
        v-for="tick in ticks"
        :key="tick.t"
        :x1="x(tick.t)"
        :x2="x(tick.t)"
        y1="0"
        :y2="height"
        class="tick"
        :class="{ midnight: tick.hour === 0 }"
      />
      <rect
        v-if="trailingGap !== null"
        :x="trailingGap"
        y="0"
        :width="Math.max(2, width - trailingGap)"
        :height="height"
        class="gap"
      />
      <path :d="areaPath" class="area" :style="{ fill: color }" />
      <path :d="linePath" class="line" :style="{ stroke: color }" />
      <template v-if="markers">
        <circle :cx="x(markers.max.t)" :cy="y(markers.max.v)" r="5" class="marker" :style="{ fill: color }" />
        <circle :cx="x(markers.min.t)" :cy="y(markers.min.v)" r="5" class="marker" :style="{ fill: color }" />
      </template>
      <circle v-if="last" :cx="x(last.t)" :cy="y(last.v)" r="6" class="marker" :style="{ fill: color }" />
      <g v-if="hovered">
        <line :x1="x(hovered.t)" :x2="x(hovered.t)" y1="0" :y2="height" class="cross" />
        <circle :cx="x(hovered.t)" :cy="y(hovered.v)" r="5" class="marker" :style="{ fill: color }" />
      </g>
    </svg>
    <p v-if="points.length" class="caption">
      {{ spark.title }}
      <b v-if="hovered"> {{ formatTime(hovered.t) }} {{ formatNumber(hovered.v, spark.digits) }}{{ spark.unit }} </b>
      <template v-else>
        {{ formatNumber(extent.lo, spark.digits) }}〜{{ formatNumber(extent.hi, spark.digits) }}{{ spark.unit }}
      </template>
    </p>
  </div>
</template>

<style scoped>
.spark {
  position: absolute;
  inset: 0;
}
svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  touch-action: pan-y;
}
.caption {
  position: absolute;
  top: 2px;
  left: 6px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--on-surface-variant);
  white-space: nowrap;
  pointer-events: none;
}
.caption b {
  font-weight: 600;
  color: var(--on-surface);
}
.tick {
  stroke: var(--hairline);
  stroke-width: 1;
}
.tick.midnight {
  stroke: var(--outline-variant);
}
.threshold {
  stroke: var(--warn);
  stroke-width: 1;
}
.threshold-label {
  fill: var(--warn);
  font-size: 12px;
}
.over {
  fill: var(--over);
}
.range {
  fill: var(--range-wash);
}
.gap {
  fill: var(--gap-wash);
}
.area {
  opacity: var(--wash-op);
}
.line {
  fill: none;
  stroke-width: 2.25;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.marker {
  stroke: var(--row, var(--surface));
  stroke-width: 2;
}
.cross {
  stroke: var(--outline);
  stroke-width: 1;
}
</style>
