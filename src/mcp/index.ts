import { OAuthProvider, type OAuthResourceContext } from '@cloudflare/workers-oauth-provider';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { DAY } from '../worker/time';
import { authorizeApp } from './authorize';
import { isOwner, type McpEnv, type McpProps } from './env';
import { readOnly } from './readonly';
import { createServer } from './server';

const MCP_PATH = '/mcp';
const RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource';

// トークンの送り先を Claude（Web・デスクトップ・モバイル）に限る
const ALLOWED_REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback';

const apiHandler = {
  async fetch(request: Request, env: McpEnv, ctx: ExecutionContext): Promise<Response> {
    // トークンの検証は済んでいる。発行後に OWNER_EMAIL を変えたときにも締め出せるよう、毎回照合する
    const { props } = ctx as unknown as OAuthResourceContext<McpProps>;
    if (!isOwner(env, props?.email)) return Response.json({ error: 'forbidden' }, { status: 403 });

    return createMcpHandler(() => createServer(readOnly(env.DB))).fetch(request);
  },
};

function createProvider(origin: string): OAuthProvider<McpEnv> {
  return new OAuthProvider<McpEnv>({
    apiRoute: MCP_PATH,
    apiHandler,
    defaultHandler: { fetch: (request, env, ctx) => authorizeApp.fetch(request, env as never, ctx) },
    authorizeEndpoint: '/authorize',
    tokenEndpoint: '/token',
    clientRegistrationEndpoint: '/register',
    resourceMetadata: { resource: `${origin}${MCP_PATH}`, authorization_servers: [origin] },
    // 使っている間は接続を保ち、30 日使わなければ切る
    refreshTokenIdleTTL: 30 * DAY,
    clientRegistrationCallback: ({ clientMetadata }) => {
      const uris = clientMetadata.redirect_uris;
      if (Array.isArray(uris) && uris.length === 1 && uris[0] === ALLOWED_REDIRECT_URI) return;
      return { code: 'invalid_redirect_uri', description: 'redirect_uris is not allowed', status: 400 };
    },
    onError: ({ code, internal }) => console.warn('oauth error', code, internal.category, internal.reason),
  });
}

const providers = new Map<string, OAuthProvider<McpEnv>>();

export default {
  fetch(request, env, ctx) {
    // 公開するホスト名は wrangler.mcp.jsonc の routes だけで決まるので、要求の URL から求める
    const url = new URL(request.url);
    if (url.protocol !== 'https:') {
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }

    let provider = providers.get(url.origin);
    if (!provider) {
      provider = createProvider(url.origin);
      providers.set(url.origin, provider);
    }

    // claude.ai は、パスを含まない位置のメタデータも見に来ることがある
    if (url.pathname === RESOURCE_METADATA_PATH) {
      request = new Request(`${url.origin}${RESOURCE_METADATA_PATH}${MCP_PATH}`, request);
    }
    return provider.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<McpEnv>;
