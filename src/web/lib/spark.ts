// ダッシュボードの 24 時間グラフに何を描くか
import type { Device } from '../../shared/api';
import { seaLevelPressure } from '../../shared/derived';
import { CO2_CAUTION } from './status';

export type CardMetric = 'temperature' | 'humidity' | 'pressure' | 'co2';

export interface RecentSeries {
  ts: number[];
  temperature: (number | null)[];
  humidity: (number | null)[];
  pressure: (number | null)[];
  co2: (number | null)[];
}

export interface Point {
  t: number;
  v: number;
}

export interface SparkConfig {
  metric: CardMetric;
  title: string;
  values: (number | null)[];
  unit: string;
  digits: number;
  threshold?: number;
}

// 今日（0 時から）の最高・最低と、その時刻
export function todayExtremes(recent: RecentSeries | undefined, dayStart: number): { max: Point; min: Point } | null {
  let max: Point | null = null;
  let min: Point | null = null;
  for (const [i, t] of (recent?.ts ?? []).entries()) {
    const v = recent?.temperature[i];
    if (t < dayStart || v == null) continue;
    if (!max || v > max.v) max = { t, v };
    if (!min || v < min.v) min = { t, v };
  }
  return max && min ? { max, min } : null;
}

// 測っていない指標なら null
function sparkFor(device: Device, recent: RecentSeries | undefined, metric: CardMetric): SparkConfig | null {
  const reading = device.lastReading;
  if (!recent || !reading) return null;
  switch (metric) {
    case 'temperature':
      return { metric, title: '温度', values: recent.temperature, unit: '℃', digits: 1 };
    case 'humidity':
      return reading.humidity == null ? null : { metric, title: '湿度', values: recent.humidity, unit: '%', digits: 0 };
    case 'pressure': {
      if (reading.pressure == null) return null;
      const altitude = device.altitudeM;
      if (altitude === null) return { metric, title: '現地気圧', values: recent.pressure, unit: ' hPa', digits: 1 };
      const values = recent.pressure.map((p, i) =>
        p == null ? null : seaLevelPressure(p, recent.temperature[i] ?? reading.temperature ?? 15, altitude),
      );
      return { metric, title: '海面気圧', values, unit: ' hPa', digits: 1 };
    }
    case 'co2':
      return reading.co2 == null
        ? null
        : { metric, title: 'CO2', values: recent.co2, unit: ' ppm', digits: 0, threshold: CO2_CAUTION };
  }
}

// CO2 を測るデバイスは CO2 の段を別に持つので、CO2 を選んだときの 1 段目は温度にする
export function sparksOf(
  device: Device,
  recent: RecentSeries | undefined,
  metric: CardMetric,
): { primary: SparkConfig | null; co2: SparkConfig | null } {
  const primary = metric === 'co2' ? null : sparkFor(device, recent, metric);
  return {
    primary: primary ?? sparkFor(device, recent, 'temperature'),
    co2: sparkFor(device, recent, 'co2'),
  };
}

export interface TimeWindow {
  from: number;
  to: number;
  dayStart: number;
}

// 6 時間ごとの目盛り。ratio は左端からの割合
export function dayTicks({ from, to, dayStart }: TimeWindow): { t: number; hour: number; ratio: number }[] {
  return [-24, -18, -12, -6, 0, 6, 12, 18]
    .map((h) => ({ t: dayStart + h * 3600, hour: (h + 24) % 24 }))
    .filter(({ t }) => t > from && t < to)
    .map((tick) => ({ ...tick, ratio: (tick.t - from) / (to - from) }));
}
