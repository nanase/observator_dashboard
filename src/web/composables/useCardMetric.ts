import { ref, watch } from 'vue';
import type { IconName } from '../lib/icons';
import type { CardMetric } from '../lib/spark';

// ダッシュボードの 24 時間グラフに出す指標。全部の部屋で共通にし、端末ごとに覚える
export const CARD_METRICS: { key: CardMetric; label: string; icon: IconName }[] = [
  { key: 'temperature', label: '温度', icon: 'thermometer' },
  { key: 'humidity', label: '湿度', icon: 'humidity' },
  { key: 'pressure', label: '気圧', icon: 'speed' },
  { key: 'co2', label: 'CO2', icon: 'co2' },
];

const STORAGE_KEY = 'observator.cardMetric';

function load(): CardMetric {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return CARD_METRICS.some((m) => m.key === value) ? (value as CardMetric) : 'temperature';
  } catch {
    return 'temperature';
  }
}

const metric = ref<CardMetric>(load());
watch(metric, (value) => {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // 保存できなくても、この画面を開いている間は切り替わる
  }
});

export function useCardMetric() {
  return metric;
}
