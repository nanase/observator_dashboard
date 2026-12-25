import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CLAUDE_CALLBACK,
  connect,
  decide,
  login,
  mcpEnv,
  mockAccess,
  openConsent,
  ORIGIN,
  OWNER,
  register,
  rpc,
  send,
} from './helpers';

afterEach(() => vi.restoreAllMocks());

describe('未認証のアクセス', () => {
  it('トークンがなければ 401 と、メタデータの場所を返す', async () => {
    const response = await rpc(null, 'tools/list');
    expect(response.status).toBe(401);
    expect(response.headers.get('WWW-Authenticate')).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it('発行していないトークンは 401 を返す', async () => {
    expect((await rpc('user-id:grant:secret', 'tools/list')).status).toBe(401);
  });

  it.each(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'])(
    '%s で同じメタデータを返す',
    async (path) => {
      const response = await send(path);
      expect(await response.json()).toMatchObject({ resource: `${ORIGIN}/mcp`, authorization_servers: [ORIGIN] });
    },
  );
});

it('https でなければ https へ送る', async () => {
  const response = await send('http://mcp.example.com/mcp', { method: 'POST' });
  expect(response.status).toBe(308);
  expect(response.headers.get('Location')).toBe(`${ORIGIN}/mcp`);
});

describe('クライアントの登録', () => {
  it('Claude の戻り先だけを受け付ける', async () => {
    expect((await register([CLAUDE_CALLBACK])).status).toBe(201);
    expect((await register(['https://evil.example.com/callback'])).status).toBe(400);
    expect((await register([CLAUDE_CALLBACK, 'https://evil.example.com/callback'])).status).toBe(400);
  });
});

describe('接続の確認', () => {
  it('接続先のホスト名を示し、ほかのページへの埋め込みを禁じる', async () => {
    const { page } = await openConsent();
    expect(page.status).toBe(200);
    expect(page.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(await page.text()).toContain('<strong>claude.ai</strong>');
  });

  it('確認画面を開いたブラウザ以外からの許可は受け付けない', async () => {
    const { handle } = await openConsent();
    expect((await decide(handle, 'approve', '')).status).toBe(400);
  });

  it('拒否すると access_denied でクライアントに戻す', async () => {
    const { handle, cookie } = await openConsent();
    const location = new URL((await decide(handle, 'deny', cookie)).headers.get('Location')!);
    expect(location.href.startsWith(CLAUDE_CALLBACK)).toBe(true);
    expect(location.searchParams.get('error')).toBe('access_denied');
  });

  it('Secret が足りなければ 500 を返し、先に進ませない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await send('/authorize', {}, { ...mcpEnv, OWNER_EMAIL: '' })).status).toBe(500);
  });
});

describe('Access でのログイン', () => {
  it('Access のログイン画面へ PKCE 付きで送る', async () => {
    mockAccess({ email: OWNER });
    const { login: url } = await login();
    expect(url.origin + url.pathname).toBe(
      'https://test.cloudflareaccess.com/cdn-cgi/access/sso/oidc/access-client/authorization',
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'access-client',
      redirect_uri: `${ORIGIN}/callback`,
      code_challenge_method: 'S256',
    });
  });

  it('本人なら認可コードを発行する', async () => {
    mockAccess({ email: 'Owner@Example.com' });
    const { callback } = await login();
    const location = new URL(callback.headers.get('Location')!);
    expect(location.origin + location.pathname).toBe(CLAUDE_CALLBACK);
    expect(location.searchParams.get('code')).toBeTruthy();
    expect(location.searchParams.get('state')).toBe('client-state');
  });

  it.each([{ email: 'other@example.com' }, {}])('本人以外のログイン %j は 403 を返す', async (claims) => {
    mockAccess(claims);
    const { callback } = await login();
    expect(callback.status).toBe(403);
    expect(callback.headers.get('Location')).toBeNull();
  });

  it('別のアプリケーション向けの ID トークンは受け付けない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockAccess({ email: OWNER }, 'other-client');
    expect((await login()).callback.status).toBe(500);
  });

  it('知らない state の callback は受け付けない', async () => {
    expect((await send('/callback?code=x&state=y')).status).toBe(400);
  });
});

describe('接続後', () => {
  it('発行したトークンでツールを使える', async () => {
    mockAccess({ email: OWNER });
    expect((await rpc(await connect(), 'tools/list')).status).toBe(200);
  });

  it('OWNER_EMAIL を変えると、発行済みのトークンも使えなくなる', async () => {
    mockAccess({ email: OWNER });
    const token = await connect();
    expect((await rpc(token, 'tools/list', {}, { ...mcpEnv, OWNER_EMAIL: 'new@example.com' })).status).toBe(403);
    expect((await rpc(token, 'tools/list', {}, { ...mcpEnv, OWNER_EMAIL: '' })).status).toBe(403);
  });
});
