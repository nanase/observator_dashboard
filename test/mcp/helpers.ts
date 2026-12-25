import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { vi } from 'vitest';
import type { McpEnv } from '../../src/mcp/env';
import worker from '../../src/mcp/index';

export const ORIGIN = 'https://mcp.example.com';
export const OWNER = 'owner@example.com';
export const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
export const MAC = '11:22:33:44:55:01';

const ISSUER = 'https://test.cloudflareaccess.com/cdn-cgi/access/sso/oidc/access-client';
const CLIENT_VERIFIER = 'v'.repeat(64);

export const mcpEnv: McpEnv = {
  ...(env as unknown as McpEnv),
  ACCESS_TEAM_DOMAIN: 'test.cloudflareaccess.com',
  ACCESS_CLIENT_ID: 'access-client',
  ACCESS_CLIENT_SECRET: 'access-secret',
  OWNER_EMAIL: OWNER,
};

const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }] };

function signIdToken(claims: JWTPayload, audience: string): Promise<string> {
  return new SignJWT({ sub: 'user-id', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);
}

// Access のトークンと公開鍵のエンドポイントだけを差し替える。ほかへの通信は失敗させる
export function mockAccess(claims: JWTPayload, audience = 'access-client') {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === `${ISSUER}/jwks`) return Response.json(jwks);
    if (url === `${ISSUER}/token` && init?.method === 'POST') {
      return Response.json({ access_token: 'unused', id_token: await signIdToken(claims, audience) });
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
}

export async function send(path: string, init: RequestInit = {}, workerEnv = mcpEnv): Promise<Response> {
  const ctx = createExecutionContext();
  const request = new Request(new URL(path, ORIGIN), { redirect: 'manual', ...init });
  const response = await worker.fetch(request as Parameters<typeof worker.fetch>[0], workerEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

export function register(redirectUris: string[]): Promise<Response> {
  return send('/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'Claude', redirect_uris: redirectUris, token_endpoint_auth_method: 'none' }),
  });
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

const base64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

export async function openConsent(): Promise<{ clientId: string; page: Response; handle: string; cookie: string }> {
  const { client_id: clientId } = (await (await register([CLAUDE_CALLBACK])).json()) as { client_id: string };
  const challenge = base64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(CLIENT_VERIFIER)));
  const page = await send(
    `/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: CLAUDE_CALLBACK,
      state: 'client-state',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: `${ORIGIN}/mcp`,
    })}`,
  );
  const handle = /name="handle" value="([^"]+)"/.exec(await page.clone().text())?.[1] ?? '';
  return { clientId, page, handle, cookie: cookiesOf(page) };
}

export function decide(handle: string, decision: string, cookie: string): Promise<Response> {
  return send('/authorize', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: new URLSearchParams({ handle, decision }),
  });
}

// 接続の確認から Access でのログインまでを済ませ、/callback の応答を返す
export async function login(): Promise<{ clientId: string; login: URL; callback: Response }> {
  const consent = await openConsent();
  const approved = await decide(consent.handle, 'approve', consent.cookie);
  const loginPage = new URL(approved.headers.get('Location')!);
  const callback = await send(`/callback?code=access-code&state=${loginPage.searchParams.get('state')}`, {
    headers: { Cookie: cookiesOf(approved) },
  });
  return { clientId: consent.clientId, login: loginPage, callback };
}

export async function connect(): Promise<string> {
  const { clientId, callback } = await login();
  const response = await send('/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      redirect_uri: CLAUDE_CALLBACK,
      code: new URL(callback.headers.get('Location')!).searchParams.get('code')!,
      code_verifier: CLIENT_VERIFIER,
      resource: `${ORIGIN}/mcp`,
    }),
  });
  return ((await response.json()) as { access_token: string }).access_token;
}

export function rpc(token: string | null, method: string, params: unknown = {}, workerEnv = mcpEnv): Promise<Response> {
  return send(
    '/mcp',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    },
    workerEnv,
  );
}

// 応答は JSON と SSE のどちらもありうる
export async function rpcResult<T>(response: Response): Promise<T> {
  const text = await response.text();
  const body = response.headers.get('Content-Type')?.startsWith('text/event-stream')
    ? /^data: (.+)$/m.exec(text)![1]
    : text;
  return (JSON.parse(body) as { result: T }).result;
}

export async function addDevice(
  device: { address?: string; name?: string | null; status?: string; hidden?: number; lastReading?: unknown } = {},
): Promise<number> {
  const id = await env.DB.prepare(
    `INSERT INTO devices (address, kind, status, name, hidden, last_reading, first_seen_at, updated_at)
     VALUES (?, 'W3400010', ?, ?, ?, ?, 0, 0) RETURNING id`,
  )
    .bind(
      device.address ?? MAC,
      device.status ?? 'active',
      device.name ?? null,
      device.hidden ?? 0,
      device.lastReading === undefined ? null : JSON.stringify(device.lastReading),
    )
    .first<number>('id');
  return id!;
}
