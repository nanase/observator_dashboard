import { createRemoteJWKSet, jwtVerify } from 'jose';
import { normalizeTeamDomain } from '../worker/auth';
import type { McpEnv } from './env';

// Access for SaaS の OIDC。エンドポイントはチーム名と Client ID から決まる
function issuer(env: McpEnv): string {
  return `https://${normalizeTeamDomain(env.ACCESS_TEAM_DOMAIN)}/cdn-cgi/access/sso/oidc/${env.ACCESS_CLIENT_ID}`;
}

export function isConfigured(env: McpEnv): boolean {
  return !!(env.ACCESS_TEAM_DOMAIN && env.ACCESS_CLIENT_ID && env.ACCESS_CLIENT_SECRET && env.OWNER_EMAIL);
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function loginUrl(env: McpEnv, params: { redirectUri: string; state: string; challenge: string }): string {
  return `${issuer(env)}/authorization?${new URLSearchParams({
    response_type: 'code',
    client_id: env.ACCESS_CLIENT_ID,
    redirect_uri: params.redirectUri,
    scope: 'openid email',
    state: params.state,
    code_challenge: params.challenge,
    code_challenge_method: 'S256',
  })}`;
}

// 認可コードを ID トークンに換え、署名を検証してログインした人の情報を返す
export async function exchangeCode(
  env: McpEnv,
  params: { redirectUri: string; code: string; verifier: string },
): Promise<{ subject: string; email: unknown }> {
  const response = await fetch(`${issuer(env)}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: env.ACCESS_CLIENT_ID,
      client_secret: env.ACCESS_CLIENT_SECRET,
      redirect_uri: params.redirectUri,
      code: params.code,
      code_verifier: params.verifier,
    }),
  });
  if (!response.ok) throw new Error(`Access token endpoint returned ${response.status}`);

  const { id_token: idToken } = (await response.json()) as { id_token?: string };
  if (!idToken) throw new Error('Access token response has no id_token');

  // 接続の許可は稀なので、鍵は毎回取りに行く
  const jwks = createRemoteJWKSet(new URL(`${issuer(env)}/jwks`));
  const { payload } = await jwtVerify(idToken, jwks, { issuer: issuer(env), audience: env.ACCESS_CLIENT_ID });
  if (!payload.sub) throw new Error('Access id_token has no sub');
  return { subject: payload.sub, email: payload.email };
}
