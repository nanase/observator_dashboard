import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatJst, summarizeTemperature, type TemperatureSummary } from '../../src/mcp/readings';
import { readOnly } from '../../src/mcp/readonly';
import { DAY, floorTo, HOUR, MINUTE } from '../../src/worker/time';
import { addDevice, connect, MAC, mockAccess, OWNER, rpc, rpcResult } from './helpers';

// 10 分の境界にそろえる
const NOW = 1_800_000_000;
const TABLES = ['devices', 'readings_1m', 'readings_10m', 'readings_1d', 'rollup_queue'];

beforeEach(async () => {
  await env.DB.batch(TABLES.map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});
afterEach(() => vi.restoreAllMocks());

async function add1m(deviceId: number, start: number, temperatures: (number | null)[]): Promise<void> {
  await env.DB.batch(
    temperatures.map((temperature, i) =>
      env.DB.prepare('INSERT INTO readings_1m (device_id, ts, temperature) VALUES (?, ?, ?)').bind(
        deviceId,
        start + i * MINUTE,
        temperature,
      ),
    ),
  );
}

async function addAggregated(
  table: 'readings_10m' | 'readings_1d',
  deviceId: number,
  rows: [ts: number, n: number, min: number | null, max: number | null][],
): Promise<void> {
  await env.DB.batch(
    rows.map((row) =>
      env.DB.prepare(
        `INSERT INTO ${table} (device_id, ts, n, temperature_min, temperature_max) VALUES (?, ?, ?, ?, ?)`,
      ).bind(deviceId, ...row),
    ),
  );
}

async function summarize(
  query: { deviceId: number; from: number; to: number; thresholds?: number[] },
  now = NOW,
): Promise<TemperatureSummary> {
  const summary = await summarizeTemperature(readOnly(env.DB), { thresholds: [7, 10], ...query }, now);
  if (typeof summary === 'string') throw new Error(summary);
  return summary;
}

describe('1 分粒度の集計', () => {
  it('最低・最高とその時刻、閾値を超えた時間を返す', async () => {
    const deviceId = await addDevice({ name: '書斎' });
    const from = NOW - HOUR;
    await add1m(deviceId, from, [6, 7, 7.1, 10, 10.1, 6]);

    expect(await summarize({ deviceId, from, to: from + 6 * MINUTE })).toEqual({
      device: { id: deviceId, name: '書斎' },
      from: formatJst(from),
      to: formatJst(from + 6 * MINUTE),
      resolution: '1m',
      measuredMinutes: 6,
      missingMinutes: 0,
      firstMeasuredAt: formatJst(from),
      lastMeasuredAt: formatJst(from + 5 * MINUTE),
      lowest: { temperature: 6, at: formatJst(from) },
      highest: { temperature: 10.1, at: formatJst(from + 4 * MINUTE) },
      // ちょうど閾値の値は「超えた」に含めない
      above: [
        { threshold: 7, atLeastMinutes: 3, atMostMinutes: 3 },
        { threshold: 10, atLeastMinutes: 1, atMostMinutes: 1 },
      ],
    });
  });

  it('行の欠けと NULL を欠測として数え、前後の値で補わない', async () => {
    const deviceId = await addDevice();
    const from = NOW - HOUR;
    await add1m(deviceId, from, [8, null, 8]);
    await add1m(deviceId, from + 30 * MINUTE, [8]);

    expect(await summarize({ deviceId, from, to: NOW })).toMatchObject({
      measuredMinutes: 3,
      missingMinutes: 57,
      lastMeasuredAt: formatJst(from + 30 * MINUTE),
      above: [{ atLeastMinutes: 3, atMostMinutes: 3 }, { atLeastMinutes: 0 }],
    });
  });

  it('期間の終わりは含まず、ほかのデバイスの値を混ぜない', async () => {
    const deviceId = await addDevice();
    const other = await addDevice({ address: '11:22:33:44:55:02' });
    const from = NOW - HOUR;
    await add1m(deviceId, from, [5, 20]);
    await add1m(other, from, [30]);

    expect(await summarize({ deviceId, from, to: from + MINUTE })).toMatchObject({
      measuredMinutes: 1,
      highest: { temperature: 5 },
    });
  });

  it('画面用の点数の上限を超える期間も、最後まで集計する', async () => {
    const deviceId = await addDevice();
    const from = NOW - 6000 * MINUTE;
    await env.DB.prepare(
      `WITH RECURSIVE m(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM m WHERE i < 5999)
       INSERT INTO readings_1m (device_id, ts, temperature) SELECT ?, ? + i * 60, 8 FROM m`,
    )
      .bind(deviceId, from)
      .run();

    expect(await summarize({ deviceId, from, to: NOW })).toMatchObject({
      resolution: '1m',
      measuredMinutes: 6000,
      above: [{ atLeastMinutes: 6000 }, { atLeastMinutes: 0 }],
    });
  });

  it('未来にかかる期間は現在で打ち切る', async () => {
    const deviceId = await addDevice();
    await add1m(deviceId, NOW - 2 * MINUTE, [8, 8]);

    expect(await summarize({ deviceId, from: NOW - 2 * MINUTE, to: NOW + DAY })).toMatchObject({
      to: formatJst(NOW),
      measuredMinutes: 2,
      missingMinutes: 0,
    });
  });

  it('記録がなければ、値を作らずすべて欠測とする', async () => {
    const deviceId = await addDevice();
    expect(await summarize({ deviceId, from: NOW - HOUR, to: NOW })).toMatchObject({
      measuredMinutes: 0,
      missingMinutes: 60,
      firstMeasuredAt: null,
      lowest: null,
      highest: null,
      above: [
        { atLeastMinutes: 0, atMostMinutes: 0 },
        { atLeastMinutes: 0, atMostMinutes: 0 },
      ],
    });
  });
});

describe('集計済みの粒度', () => {
  it('10 分粒度では、閾値をまたぐバケットの時間を下限と上限で返す', async () => {
    const deviceId = await addDevice();
    const from = NOW - 400 * DAY;
    await addAggregated('readings_10m', deviceId, [
      [from, 10, 8, 9], // 7 ℃ をずっと超えている
      [from + 600, 10, 5, 8], // 7 ℃ をまたぐ
      [from + 1200, 6, 3, 7], // 超えていない。4 分は欠測
      [from + 1800, 10, null, null], // 温度の値がない
    ]);

    expect(await summarize({ deviceId, from: from + 30, to: from + 2399, thresholds: [7] })).toMatchObject({
      resolution: '10m',
      // バケットの境界まで広げる
      from: formatJst(from),
      to: formatJst(from + 2400),
      measuredMinutes: 26,
      missingMinutes: 14,
      lowest: { temperature: 3, at: formatJst(from + 1200) },
      highest: { temperature: 9, at: formatJst(from) },
      above: [{ threshold: 7, atLeastMinutes: 11, atMostMinutes: 19 }],
    });
  });

  it('1 日粒度では JST の日の境界にそろえる', async () => {
    const deviceId = await addDevice();
    // 2022-01-02 00:00 JST
    const day = Date.UTC(2022, 0, 1, 15) / 1000;
    await addAggregated('readings_1d', deviceId, [
      [day, 1440, -3, 2],
      [day + DAY, 1000, 8, 12],
    ]);

    expect(await summarize({ deviceId, from: day + HOUR, to: day + DAY + HOUR })).toMatchObject({
      resolution: '1d',
      from: '2022-01-02T00:00:00+09:00',
      to: '2022-01-04T00:00:00+09:00',
      measuredMinutes: 2440,
      missingMinutes: 440,
      above: [
        { threshold: 7, atLeastMinutes: 1000, atMostMinutes: 1000 },
        { threshold: 10, atLeastMinutes: 1, atMostMinutes: 999 },
      ],
    });
  });
});

describe('readOnly', () => {
  it.each([
    'DELETE FROM devices',
    `UPDATE devices SET name = 'x'`,
    'INSERT INTO rollup_queue VALUES (1, 1, 1)',
    'WITH x AS (SELECT 1) DELETE FROM devices',
    'SELECT 1; DELETE FROM devices',
    'PRAGMA user_version = 1',
  ])('%s を拒む', (query) => {
    expect(() => readOnly(env.DB).prepare(query)).toThrow('SELECT');
  });
});

describe('ツール', () => {
  let token: string;
  let deviceId: number;
  const now = () => Math.floor(Date.now() / 1000);

  beforeEach(async () => {
    mockAccess({ email: OWNER });
    token = await connect();
    deviceId = await addDevice({
      name: '書斎',
      lastReading: { observedAt: now() - 5 * MINUTE, temperature: 4.2, humidity: 61, battery: 90, rssi: -70 },
    });
    await addDevice({ address: '11:22:33:44:55:02', name: '承認待ち', status: 'pending' });
    await addDevice({ address: '11:22:33:44:55:03', name: '非表示', hidden: 1 });
    await add1m(deviceId, floorTo(now(), MINUTE) - 3 * MINUTE, [8, 4, 11]);
  });

  async function call(name: string, args: unknown = {}): Promise<{ text: string; isError: boolean }> {
    const response = await rpc(token, 'tools/call', { name, arguments: args });
    const result = await rpcResult<{ content: { text: string }[]; isError?: boolean }>(response);
    return { text: result.content[0].text, isError: result.isError ?? false };
  }

  it('セッションを持たずに initialize に応じる', async () => {
    const response = await rpc(token, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(response.headers.get('Mcp-Session-Id')).toBeNull();
    expect(await rpcResult(response)).toMatchObject({ serverInfo: { name: 'observator' } });
  });

  it('読み取り専用の 2 つだけを公開する', async () => {
    const { tools } = await rpcResult<{ tools: { name: string; annotations: unknown }[] }>(
      await rpc(token, 'tools/list'),
    );
    expect(tools.map((tool) => tool.name)).toEqual(['get_latest_readings', 'summarize_temperature']);
    for (const tool of tools) expect(tool.annotations).toMatchObject({ readOnlyHint: true });
  });

  it('最新値は、画面に出しているデバイスだけを返す', async () => {
    const { devices } = JSON.parse((await call('get_latest_readings')).text) as { devices: unknown[] };
    expect(devices).toEqual([
      expect.objectContaining({ id: deviceId, name: '書斎', temperature: 4.2, humidity: 61, minutesAgo: 5 }),
    ]);
  });

  it('期間の終わりと閾値を省ける', async () => {
    const from = formatJst(floorTo(now(), MINUTE) - 3 * MINUTE);
    const summary = JSON.parse((await call('summarize_temperature', { deviceId, from })).text) as TemperatureSummary;
    expect(summary).toMatchObject({ lowest: { temperature: 4 }, highest: { temperature: 11 } });
    expect(summary.above.map(({ threshold, atLeastMinutes }) => [threshold, atLeastMinutes])).toEqual([
      [7, 2],
      [10, 1],
    ]);
  });

  it.each([
    ['存在しないデバイス', { deviceId: 9999, from: '2026-01-01T00:00:00+09:00' }],
    ['時差のない日時', { from: '2026-01-01T00:00:00' }],
    ['逆順の期間', { from: '2026-01-02T00:00:00+09:00', to: '2026-01-01T00:00:00+09:00' }],
    ['未来の期間', { from: '2100-01-01T00:00:00+09:00', to: '2100-01-02T00:00:00+09:00' }],
  ])('%s はエラーを返す', async (_, args) => {
    expect((await call('summarize_temperature', { deviceId, ...args })).isError).toBe(true);
  });

  it('MAC アドレスを返さず、データベースも変えない', async () => {
    const dump = async () =>
      JSON.stringify(
        (await env.DB.batch(TABLES.map((t) => env.DB.prepare(`SELECT * FROM ${t}`)))).map((r) => r.results),
      );
    const before = await dump();

    const from = formatJst(now() - HOUR);
    const outputs = [await call('get_latest_readings'), await call('summarize_temperature', { deviceId, from })];
    for (const { text, isError } of outputs) {
      expect(isError).toBe(false);
      expect(text.toLowerCase()).not.toContain(MAC);
      expect(text).not.toMatch(/([0-9a-f]{2}:){5}[0-9a-f]{2}/i);
    }

    expect(before).toContain(MAC);
    expect(await dump()).toBe(before);
  });
});
