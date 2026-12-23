import { describe, expect, it } from 'vitest';
import type { Device, LastReading } from '../src/shared/api';
import { temperatureRangeLabel } from '../src/web/lib/range';
import { dayTicks, type RecentSeries, sparksOf, todayExtremes } from '../src/web/lib/spark';
import { attentionOf } from '../src/web/lib/status';

const NOW = 1_800_000_000;

function device(reading: Partial<LastReading> | null, patch: Partial<Device> = {}): Device {
  return {
    id: 1,
    address: '02:00:00:00:00:01',
    kind: 'W3400010',
    status: 'active',
    name: null,
    assetTag: null,
    icon: null,
    sortOrder: 0,
    hidden: false,
    altitudeM: null,
    temperatureMin: null,
    temperatureMax: null,
    firstSeenAt: NOW - 86400,
    lastSeenAt: NOW,
    lastReading: reading && { observedAt: NOW, ...reading },
    ...patch,
  };
}

describe('注意の判定', () => {
  const none = { co2: false, range: null, battery: false, any: false };

  it('CO2 は 1000 ppm を超えたら注意', () => {
    expect(attentionOf(device({ co2: 1000 }), NOW)).toEqual(none);
    expect(attentionOf(device({ co2: 1001 }), NOW)).toEqual({ ...none, co2: true, any: true });
  });

  it('温度は適正範囲の外に出たら注意', () => {
    const range = { temperatureMin: 0, temperatureMax: 6 };
    expect(attentionOf(device({ temperature: 6 }, range), NOW)).toEqual(none);
    expect(attentionOf(device({ temperature: 6.1 }, range), NOW)).toEqual({ ...none, range: 'above', any: true });
    expect(attentionOf(device({ temperature: -0.1 }, range), NOW)).toEqual({ ...none, range: 'below', any: true });
  });

  it('電池は 20% を下回ったら注意', () => {
    expect(attentionOf(device({ battery: 20 }), NOW)).toEqual(none);
    expect(attentionOf(device({ battery: 19 }), NOW)).toEqual({ ...none, battery: true, any: true });
  });

  // 行は目立たせないが、値ごとの「範囲外」などの事実は残す
  it('受信が途絶えたデバイスの行は注意にしない', () => {
    const d = device({ co2: 2000, battery: 5, temperature: 50 }, { temperatureMax: 6, lastSeenAt: NOW - 301 });
    expect(attentionOf(d, NOW)).toEqual({ co2: true, range: 'above', battery: true, any: false });
    expect(attentionOf({ ...d, lastSeenAt: NOW - 300 }, NOW).any).toBe(true);
  });

  it('まだ値がないデバイスでも落ちない', () => {
    expect(attentionOf(device(null, { temperatureMin: 0 }), NOW)).toEqual(none);
  });
});

describe('適正範囲の表示', () => {
  it.each([
    [0, 6, 'within', true, '適正 0.0〜6.0℃'],
    [0, 6, 'within', false, '適正温度 0.0〜6.0℃'],
    [0, 6, null, true, '適正 0.0〜6.0℃'],
    [0, 6, 'above', true, '適正 0.0〜6.0℃ より高い'],
    [0, 6, 'below', true, '適正 0.0〜6.0℃ より低い'],
    [null, 6, 'within', true, '適正 6.0℃ 以下'],
    [null, 6, 'above', true, '適正 6.0℃ より高い'],
    [18, null, 'below', false, '適正温度 18.0℃ より低い'],
    [null, null, null, true, null],
  ] as const)('%s〜%s %s', (min, max, state, onTemperature, expected) => {
    expect(temperatureRangeLabel(min, max, state, onTemperature)).toBe(expected);
  });
});

describe('24 時間のグラフに描く指標', () => {
  const recent: RecentSeries = {
    ts: [NOW - 60, NOW],
    temperature: [20, 21],
    humidity: [50, 51],
    pressure: [970, 971],
    co2: [600, 700],
  };
  const central = device({ temperature: 21, humidity: 51, pressure: 971, co2: 700 }, { kind: 'ESP32-Central' });
  const sensor = device({ temperature: 21, humidity: 51 });
  const titles = (d: Device, metric: Parameters<typeof sparksOf>[2]) => {
    const { primary, co2 } = sparksOf(d, recent, metric);
    return [primary?.title ?? null, co2?.title ?? null];
  };

  it('CO2 を測るデバイスは、CO2 の段に常に CO2 を描く', () => {
    expect(titles(central, 'temperature')).toEqual(['温度', 'CO2']);
    expect(titles(central, 'humidity')).toEqual(['湿度', 'CO2']);
    expect(titles(central, 'co2')).toEqual(['温度', 'CO2']);
  });

  it('測っていない指標は温度にする', () => {
    expect(titles(sensor, 'humidity')).toEqual(['湿度', null]);
    expect(titles(sensor, 'co2')).toEqual(['温度', null]);
    expect(titles(sensor, 'pressure')).toEqual(['温度', null]);
  });

  it('気圧は、標高があれば海面気圧に直す', () => {
    expect(sparksOf(central, recent, 'pressure').primary).toMatchObject({ title: '現地気圧', values: [970, 971] });
    const sea = sparksOf({ ...central, altitudeM: 380 }, recent, 'pressure').primary;
    expect(sea?.title).toBe('海面気圧');
    expect(sea?.values[1]).toBeGreaterThan(1010);
  });

  it('系列か最新値がなければ描かない', () => {
    expect(sparksOf(central, undefined, 'temperature')).toEqual({ primary: null, co2: null });
    expect(sparksOf(device(null), recent, 'temperature')).toEqual({ primary: null, co2: null });
  });
});

describe('今日の最高と最低', () => {
  const series = (ts: number[], temperature: (number | null)[]): RecentSeries => ({
    ts,
    temperature,
    humidity: [],
    pressure: [],
    co2: [],
  });

  it('0 時より前の値と欠測を除く', () => {
    expect(todayExtremes(series([90, 100, 110, 120, 130], [40, 20, null, 25, 18]), 100)).toEqual({
      max: { t: 120, v: 25 },
      min: { t: 130, v: 18 },
    });
  });

  it('今日の値がなければ null', () => {
    expect(todayExtremes(series([90], [40]), 100)).toBeNull();
    expect(todayExtremes(undefined, 100)).toBeNull();
  });
});

describe('時刻の目盛り', () => {
  const H = 3600;

  it('24 時間の窓に入る 0・6・12・18 時を、左からの割合で返す', () => {
    // 17:30 までの 24 時間
    const ticks = dayTicks({ from: -6.5 * H, to: 17.5 * H, dayStart: 0 });
    expect(ticks.map((t) => t.hour)).toEqual([18, 0, 6, 12]);
    expect(ticks[1].ratio).toBeCloseTo(0.2708, 4);
  });
});
