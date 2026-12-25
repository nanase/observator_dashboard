import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { METRIC_RANGES } from '../shared/metrics';
import { nowSeconds } from '../worker/time';
import { latestReadings, summarizeTemperature } from './readings';
import type { ReadOnlyDatabase } from './readonly';

const [TEMPERATURE_MIN, TEMPERATURE_MAX] = METRIC_RANGES.temperature;

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };

const dateTime = z.iso.datetime({ offset: true });
const toSeconds = (value: string) => Math.floor(Date.parse(value) / 1000);

const json = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });

export function createServer(db: ReadOnlyDatabase): McpServer {
  const server = new McpServer({ name: 'observator', version: '1.0.0' });

  server.registerTool(
    'get_latest_readings',
    {
      title: '最新の温湿度',
      description:
        '自宅の各デバイスの名前と最新の温度（℃）・湿度（%）を返す。' +
        'minutesAgo が大きいデバイスは受信が途絶えており、値は現在のものではない。',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async () => json({ devices: await latestReadings(db, nowSeconds()) }),
  );

  server.registerTool(
    'summarize_temperature',
    {
      title: '期間の温度の集計',
      description:
        '1 台のデバイスについて、期間内の最低・最高温度（℃）と、指定した温度を超えていた時間（分）を返す。' +
        '時間は測定できた分だけの合計で、欠測は missingMinutes に出る。欠測が多いときは、その旨を添えて伝えること。' +
        '1 年より前の期間は集計済みの値から求めるため、超えていた時間は atLeastMinutes 以上 atMostMinutes 以下の幅になり、' +
        '最低・最高の時刻はその値を含む 10 分間または 1 日の始まりになる。',
      inputSchema: z.object({
        deviceId: z.number().int().positive().describe('get_latest_readings が返す id'),
        from: dateTime.describe('期間の始まり。例: 2026-12-18T00:00:00+09:00'),
        to: dateTime.optional().describe('期間の終わり（この時刻は含まない）。省くと現在まで'),
        thresholds: z
          .array(z.number().min(TEMPERATURE_MIN).max(TEMPERATURE_MAX))
          .max(5)
          .default([7, 10])
          .describe('超えていた時間を求める温度（℃）'),
      }),
      annotations: READ_ONLY,
    },
    async ({ deviceId, from, to, thresholds }) => {
      const now = nowSeconds();
      const query = { deviceId, from: toSeconds(from), to: to === undefined ? now : toSeconds(to), thresholds };
      const summary = await summarizeTemperature(db, query, now);
      if (typeof summary === 'string') return { content: [{ type: 'text', text: summary }], isError: true };
      return json(summary);
    },
  );

  return server;
}
