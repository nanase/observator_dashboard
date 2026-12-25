import type { LastReading, Resolution } from '../shared/api';
import { RETENTION_1M, RETENTION_10M } from '../worker/rollup';
import { DAY, floorTo, floorToJstDay, MINUTE } from '../worker/time';
import type { ReadOnlyDatabase } from './readonly';

// 画面と同じく、承認済みで非表示にしていないデバイスだけを対象にする
const VISIBLE_DEVICE = `status = 'active' AND hidden = 0`;

export interface LatestReading {
  id: number;
  name: string | null;
  temperature: number | null;
  humidity: number | null;
  observedAt: string | null;
  minutesAgo: number | null;
}

export interface TemperatureSummary {
  device: { id: number; name: string | null };
  from: string;
  to: string;
  resolution: Resolution;
  measuredMinutes: number;
  missingMinutes: number;
  firstMeasuredAt: string | null;
  lastMeasuredAt: string | null;
  lowest: { temperature: number; at: string } | null;
  highest: { temperature: number; at: string } | null;
  above: { threshold: number; atLeastMinutes: number; atMostMinutes: number }[];
}

export function formatJst(ts: number): string {
  return `${new Date((ts + 9 * 3600) * 1000).toISOString().slice(0, 19)}+09:00`;
}

const formatNullable = (ts: number | null) => (ts === null ? null : formatJst(ts));

export async function latestReadings(db: ReadOnlyDatabase, now: number): Promise<LatestReading[]> {
  // MAC アドレスは取り出さない
  const { results } = await db
    .prepare(`SELECT id, name, last_reading FROM devices WHERE ${VISIBLE_DEVICE} ORDER BY sort_order, id`)
    .all<{ id: number; name: string | null; last_reading: string | null }>();

  return results.map(({ id, name, last_reading }) => {
    const reading = last_reading === null ? null : (JSON.parse(last_reading) as LastReading);
    return {
      id,
      name,
      temperature: reading?.temperature ?? null,
      humidity: reading?.humidity ?? null,
      observedAt: reading === null ? null : formatJst(reading.observedAt),
      minutesAgo: reading === null ? null : Math.max(0, Math.floor((now - reading.observedAt) / MINUTE)),
    };
  });
}

interface Source {
  resolution: Resolution;
  floor: (ts: number) => number;
  step: number;
  rows: string;
}

const AGGREGATED = 'ts, n AS minutes, temperature_min AS lo, temperature_max AS hi';

// 期間の始まりが保持期間に収まる、最も細かい粒度を使う。
// 集計は D1 側で済ませるので、画面用の querySeries と違って点数の上限を設けない
function chooseSource(from: number, now: number): Source {
  if (from >= now - RETENTION_1M) {
    return {
      resolution: '1m',
      floor: (ts) => floorTo(ts, MINUTE),
      step: MINUTE,
      rows: 'ts, 1 AS minutes, temperature AS lo, temperature AS hi FROM readings_1m',
    };
  }
  if (from >= now - RETENTION_10M) {
    return {
      resolution: '10m',
      floor: (ts) => floorTo(ts, 10 * MINUTE),
      step: 10 * MINUTE,
      rows: `${AGGREGATED} FROM readings_10m`,
    };
  }
  return { resolution: '1d', floor: floorToJstDay, step: DAY, rows: `${AGGREGATED} FROM readings_1d` };
}

export async function summarizeTemperature(
  db: ReadOnlyDatabase,
  query: { deviceId: number; from: number; to: number; thresholds: number[] },
  now: number,
): Promise<TemperatureSummary | string> {
  if (query.from >= query.to) return 'from は to より前にしてください';

  const source = chooseSource(query.from, now);
  // 集計済みの粒度ではバケットを分割できないので、期間をバケットの境界まで広げる
  const from = source.floor(query.from);
  const to = Math.min(source.floor(query.to + source.step - 1), floorTo(now, MINUTE));
  if (from >= to) return '期間に、測定の終わった時間が含まれていません';

  const device = await db
    .prepare(`SELECT id, name FROM devices WHERE id = ? AND ${VISIBLE_DEVICE}`)
    .bind(query.deviceId)
    .first<{ id: number; name: string | null }>();
  if (device === null) return 'その ID のデバイスはありません';

  // lo か hi が NULL の行は温度の欠測として除く。行のない時間も欠測であり、前後の値で補わない
  const rows = `(SELECT ${source.rows} WHERE device_id = ?1 AND ts >= ?2 AND ts < ?3) WHERE lo IS NOT NULL`;
  // 閾値をまたぐバケットでは、超えた分も超えなかった分も 1 分以上あることしか分からない。
  // そのため超えた時間は下限と上限で求める。1 分粒度ではまたぐことがなく、両者は一致する
  const above = query.thresholds.flatMap((_, i) => {
    const threshold = `?${i + 4}`;
    return [
      `SUM(CASE WHEN lo > ${threshold} THEN minutes WHEN hi > ${threshold} THEN 1 ELSE 0 END) AS least_${i}`,
      `SUM(CASE WHEN lo > ${threshold} THEN minutes WHEN hi > ${threshold} THEN minutes - 1 ELSE 0 END) AS most_${i}`,
    ];
  });

  const [totals, lowest, highest] = await db.batch<Record<string, number | null>>([
    db
      .prepare(
        `SELECT ${['SUM(minutes) AS measured', 'MIN(ts) AS first_ts', 'MAX(ts) AS last_ts', ...above].join(', ')}
         FROM ${rows}`,
      )
      .bind(device.id, from, to, ...query.thresholds),
    db.prepare(`SELECT ts, lo AS value FROM ${rows} ORDER BY lo, ts LIMIT 1`).bind(device.id, from, to),
    db.prepare(`SELECT ts, hi AS value FROM ${rows} ORDER BY hi DESC, ts LIMIT 1`).bind(device.id, from, to),
  ]);

  const total = totals.results[0];
  const measured = total.measured ?? 0;
  const extreme = (row: Record<string, number | null> | undefined) =>
    row === undefined ? null : { temperature: row.value!, at: formatJst(row.ts!) };

  return {
    device,
    from: formatJst(from),
    to: formatJst(to),
    resolution: source.resolution,
    measuredMinutes: measured,
    missingMinutes: Math.max(0, (to - from) / MINUTE - measured),
    firstMeasuredAt: formatNullable(total.first_ts),
    lastMeasuredAt: formatNullable(total.last_ts),
    lowest: extreme(lowest.results[0]),
    highest: extreme(highest.results[0]),
    above: query.thresholds.map((threshold, i) => ({
      threshold,
      atLeastMinutes: total[`least_${i}`] ?? 0,
      atMostMinutes: total[`most_${i}`] ?? 0,
    })),
  };
}
