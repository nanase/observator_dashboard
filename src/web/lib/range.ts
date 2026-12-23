import { formatNumber } from './format';
import type { RangeState } from './status';

export function formatTemperatureRange(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return `${formatNumber(min, 1)}〜${formatNumber(max, 1)}℃`;
  if (min !== null) return `${formatNumber(min, 1)}℃ 以上`;
  if (max !== null) return `${formatNumber(max, 1)}℃ 以下`;
  return null;
}

// グラフに重ねる適正範囲。温度以外のグラフでは、温度の範囲だと分かるように書く
export function temperatureRangeLabel(
  min: number | null,
  max: number | null,
  state: RangeState | null,
  onTemperature: boolean,
): string | null {
  const range = formatTemperatureRange(min, max);
  if (range === null) return null;
  const prefix = onTemperature ? '適正' : '適正温度';
  if (state !== 'above' && state !== 'below') return `${prefix} ${range}`;
  // 片方だけの範囲では「以上」「以下」を外し、「6.0℃ より高い」と続ける
  const limit = min !== null && max !== null ? range : `${formatNumber(min ?? max, 1)}℃`;
  return `${prefix} ${limit} より${state === 'above' ? '高い' : '低い'}`;
}
