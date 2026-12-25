export interface McpEnv {
  DB: D1Database;
  OAUTH_KV: KVNamespace;
  // 以下は Secret
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_CLIENT_ID: string;
  ACCESS_CLIENT_SECRET: string;
  OWNER_EMAIL: string;
}

// 接続の許可時に OAuth のトークンへ結び付け、呼び出しのたびに照合する
export interface McpProps {
  email: string;
}

// 設定漏れのときは誰も本人とみなさない
export function isOwner(env: McpEnv, email: unknown): boolean {
  const owner = env.OWNER_EMAIL?.trim().toLowerCase();
  return !!owner && typeof email === 'string' && email.trim().toLowerCase() === owner;
}
