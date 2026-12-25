import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('migrations');

  // Worker ごとに設定ファイルが違うので、プロジェクトを分ける
  const project = (name: string, configPath: string, include: string[]) => ({
    plugins: [
      cloudflareTest({
        wrangler: { configPath },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
      }),
    ],
    test: { name, include, setupFiles: ['test/setup.ts'] },
  });

  return {
    test: {
      projects: [
        project('app', './wrangler.jsonc', ['test/*.test.ts']),
        project('mcp', './wrangler.mcp.jsonc', ['test/mcp/*.test.ts']),
      ],
    },
  };
});
