import { AuthorizationError, type ConsentDescription, type OAuthHelpers } from '@cloudflare/workers-oauth-provider';
import { Hono } from 'hono';
import { html } from 'hono/html';
import { exchangeCode, isConfigured, loginUrl, pkceChallenge } from './access';
import { isOwner, type McpEnv, type McpProps } from './env';

type AuthorizeEnv = { Bindings: McpEnv & { OAUTH_PROVIDER: OAuthHelpers } };

const page = (title: string, body: unknown) =>
  html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title}</title>
        <style>
          :root {
            color-scheme: light dark;
          }
          body {
            max-width: 32rem;
            margin: 3rem auto;
            padding: 0 1rem;
            font-family: system-ui, sans-serif;
            line-height: 1.7;
          }
          button {
            padding: 0.5rem 1.25rem;
            font: inherit;
          }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
        ${body}
      </body>
    </html>`;

const message = (title: string, text: string) => page(title, html`<p>${text}</p>`);

// クライアントの名前は自己申告なので、トークンの送り先のホスト名も並べて見せる
const consentPage = (client: ConsentDescription, handle: string) =>
  page(
    'Observator への接続',
    html`<p>「${client.clientName}」が、温湿度の観測値の読み取りを求めています。</p>
      <p>接続先: <strong>${client.redirectHost}</strong></p>
      <p>許可すると、本人確認のためのログインに進みます。</p>
      <form method="post">
        <input type="hidden" name="handle" value="${handle}" />
        <button name="decision" value="approve">許可する</button>
        <button name="decision" value="deny">拒否する</button>
      </form>`,
  );

const callbackUrl = (requestUrl: string) => new URL('/callback', requestUrl).href;

function redirect(location: string, headers: Headers): Response {
  headers.set('Location', location);
  return new Response(null, { status: 302, headers });
}

// OAuth ライブラリが扱わない経路を受け持つ。
// 接続の確認 → Access でログイン → メールアドレスの照合 → 認可コードの発行、の順に進む
export const authorizeApp = new Hono<AuthorizeEnv>();

authorizeApp.use('*', async (c, next) => {
  if (isConfigured(c.env)) return next();
  console.error('Access login is not configured');
  return c.html(message('設定が足りません', 'Worker の Secret を確認してください。'), 500);
});

authorizeApp.get('/authorize', async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const request = await oauth.parseAuthRequest(c.req.raw);
  const client = await oauth.describeConsent(request);
  const { handle, headers } = await oauth.beginConsent(request);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(String(await consentPage(client, handle)), { headers });
});

authorizeApp.post('/authorize', async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const form = await c.req.formData();
  const handle = String(form.get('handle'));
  if (form.get('decision') !== 'approve') {
    const { headers } = await oauth.denyConsent(c.req.raw, handle);
    return new Response(null, { status: 302, headers });
  }

  const approved = await oauth.approveConsent(c.req.raw, handle);
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const { state, headers } = await oauth.beginUpstream(approved.request, {
    data: { verifier },
    headers: approved.headers,
  });
  const challenge = await pkceChallenge(verifier);
  return redirect(loginUrl(c.env, { redirectUri: callbackUrl(c.req.url), state, challenge }), headers);
});

authorizeApp.get('/callback', async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const { request, data, headers } = await oauth.finishUpstream<{ verifier: string }>(c.req.raw);
  const code = c.req.query('code');
  if (!code) {
    console.warn('Access login failed', c.req.query('error'));
    return c.html(message('ログインできませんでした', 'Claude の設定画面から、もう一度接続してください。'), 403);
  }

  const user = await exchangeCode(c.env, { redirectUri: callbackUrl(c.req.url), code, verifier: data.verifier });
  // Access のポリシーに加えて、ここでも本人だけに絞る
  if (!isOwner(c.env, user.email)) {
    return c.html(message('接続できません', 'このアカウントには接続を許可していません。'), 403);
  }

  const { redirectTo } = await oauth.completeAuthorization({
    request,
    userId: user.subject,
    metadata: {},
    scope: request.scope,
    props: { email: user.email } as McpProps,
  });
  return redirect(redirectTo, headers);
});

authorizeApp.notFound((c) => c.json({ error: 'not found' }, 404));
authorizeApp.onError((error, c) => {
  if (error instanceof AuthorizationError) {
    // redirectTo は、クライアントと戻り先を検証できたときだけ入る
    if (error.redirectTo) return c.redirect(error.redirectTo);
    return c.html(message('接続できません', '要求が正しくないか、期限が切れています。もう一度接続してください。'), 400);
  }
  console.error(error);
  return c.html(message('エラーが発生しました', '時間をおいて、もう一度接続してください。'), 500);
});
