# Observator

自宅の温湿度・気圧・CO2 の観測値を蓄積し、外出先からも閲覧できるようにするダッシュボードである。ESP32 セントラルが送る観測値を Cloudflare Workers で受け取り、D1 に保存する。

構成と設計判断は [DESIGN.md](DESIGN.md) にまとめてある。

## 開発

[mise](https://mise.jdx.dev/) で Node と Bun のバージョンをそろえる。コマンドは `mise x -- bun run build` のように mise 経由で実行する。

- `mise.toml` の `activate_aggressive` により、PATH にシステムの Node が先にあっても mise で固定した版が使われる

```sh
mise install
bun install
cp .dev.vars.example .dev.vars
bun run db:migrate:local
bun run dev
```

- 開発サーバは `http://localhost:15173/` で動く
- 例示データを入れるときは `node scripts/seed-local.mjs > .wrangler/seed.sql` のあと `bunx wrangler d1 execute DB --local --file .wrangler/seed.sql` を実行する
- `.dev.vars` の `DEV_AUTH_EMAIL` を設定すると、localhost からのアクセスに限り Access の検証を省く

| コマンド                    | 内容                                            |
| --------------------------- | ----------------------------------------------- |
| `bun run test`              | Workers ランタイム上でテストを実行する          |
| `bun run typecheck`         | 型を検査する                                    |
| `bun run cf-typegen`        | `wrangler.jsonc` を変えたあとに型定義を作り直す |
| `bun run deploy`            | ビルドしてデプロイする                          |
| `bun run deploy:mcp`        | MCP の Worker をデプロイする                    |
| `bun run db:migrate:remote` | 本番の D1 にマイグレーションを適用する          |

## 初回デプロイ

Access を設定してからデプロイする。順序を逆にすると、保護されていない状態で公開される時間ができる。ただし Worker は Access の設定値がないと全 API を 500 で拒否するので、値が漏れることはない。

### 1. Access アプリケーションを作る

ブラウザからは Google アカウントでログインする。Google アカウントにパスキーを登録しておけば、パスコードを打たずに入れる。

まず [Google Cloud コンソール](https://console.cloud.google.com/)で OAuth クライアントを作る。`<team>` は Zero Trust の Settings にあるチーム名である。

1. 新しいプロジェクトを作る
2. APIs & Services → Credentials → Configure Consent Screen で同意画面を作る
   - Audience は External にする
   - 公開ステータスはテストのままにし、Audience の Test users に自分の Google アカウントを足す
   - 本番に切り替えるには、ホームページとプライバシーポリシーの URL が要る
3. Create OAuth client で、種類が Web application のクライアントを作る
   - Authorized JavaScript origins は `https://<team>.cloudflareaccess.com`
   - Authorized redirect URIs は `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`
4. Client ID と Client secret を控える
   - Client secret は作成時にしか表示されないことがある

続いて Cloudflare Zero Trust のダッシュボードで操作する。

1. Integrations → Identity providers で Google を追加する
   - App ID と Client Secret に、Google Cloud で控えた値を入れる
   - 一覧の Test でログインできることを確かめる
2. Access → Service credentials → Service Tokens で、ESP32 用のサービストークンを作る
   - Client ID と Client Secret を控える
   - 有効期限を切らすと ESP32 が送信できなくなるので、期限を把握しておく
3. Access → Applications で Self-hosted のアプリケーションを追加する
   - ドメインは `observator.nanase.cc`
   - ログイン方法は Google だけを選び、Apply instant authentication を有効にする
   - セッションの有効期間は 1 か月程度にする
   - Access settings のグローバルセッションの有効期間も同じにする
4. アプリケーションにポリシーを 2 つ付ける
   - Allow: Include に Google アカウントのメールアドレスを、`+` の別名を付けずに入れる
   - Service Auth: Include に手順 2 のサービストークン
5. アプリケーションの AUD タグを控える

### 2. デプロイする

```sh
bunx wrangler login
bun run deploy
bun run db:migrate:remote
```

- 初回のデプロイで D1 データベース `observator` が自動で作られる
- カスタムドメインの DNS レコードも自動で作られる

### 3. Secret を設定する

```sh
bunx wrangler secret put ACCESS_TEAM_DOMAIN   # <team>.cloudflareaccess.com
bunx wrangler secret put ACCESS_AUD           # 手順 1 の AUD タグ
bunx wrangler secret put INGEST_CLIENT_ID     # 手順 1 の Client ID
```

### 4. 受信を確かめる

サービストークンで観測値を 1 件送り、`accepted` が 1 になることを確かめる。

```sh
now=$(date +%s)
curl -X POST https://observator.nanase.cc/api/ingest \
  -H "CF-Access-Client-Id: <Client ID>" \
  -H "CF-Access-Client-Secret: <Client Secret>" \
  -H "Content-Type: application/json" \
  -d "{\"central\":\"00:00:00:00:00:01\",\"sentAt\":$now,\"readings\":[{\"address\":\"00:00:00:00:00:01\",\"kind\":\"ESP32-Central\",\"observedAt\":$now,\"temperature\":25}]}"
```

- 確認に使ったアドレスはデバイス一覧に残る
  - 実機のセントラルが送り始めたら、画面から無視に切り替える

## Claude から観測値を読む

Claude のカスタムコネクタ向けに、観測値を読むだけの MCP サーバーを別の Worker として置く。使えるツールと設計は [DESIGN.md](DESIGN.md#claude-からの参照) にまとめてある。本体のデプロイを済ませてから進める。

### 1. ホスト名を決める

`wrangler.mcp.jsonc` の `routes` にあるホスト名を使う。変えるときはここだけを書き換え、以下の `observator-mcp.nanase.cc` を読み替える。

- このホスト名には、Access の Self-hosted アプリケーションを被せない
  - Claude のサーバーがログイン画面で止まり、接続できなくなる

### 2. Access にログイン用のアプリケーションを作る

1. Access → Applications で SaaS application を追加し、認証方式に OIDC を選ぶ
   - Redirect URL は `https://observator-mcp.nanase.cc/callback`
   - Scopes は `openid` と `email`
   - ログイン方法は Google だけを選び、Apply instant authentication を有効にする
2. ポリシーは Allow を 1 つ付け、Include に自分のメールアドレスを入れる
3. Client ID と Client secret を控える
   - Client secret は作成時にしか表示されない

### 3. デプロイして Secret を設定する

```sh
bun run deploy:mcp
bunx wrangler secret put ACCESS_TEAM_DOMAIN --config wrangler.mcp.jsonc     # <team>.cloudflareaccess.com
bunx wrangler secret put ACCESS_CLIENT_ID --config wrangler.mcp.jsonc       # 手順 2 の Client ID
bunx wrangler secret put ACCESS_CLIENT_SECRET --config wrangler.mcp.jsonc   # 手順 2 の Client secret
bunx wrangler secret put OWNER_EMAIL --config wrangler.mcp.jsonc            # 手順 2 で許可したメールアドレス
```

- 初回のデプロイで KV が自動で作られ、`id` が `wrangler.mcp.jsonc` に書き込まれる。この差分はコミットする
- Secret がそろうまでは、誰も接続できない

次のコマンドが 401 を返せば、入口は動いている。

```sh
curl -i -X POST https://observator-mcp.nanase.cc/mcp
```

### 4. Claude につなぐ

1. Claude の Customize → Connectors で Add custom connector を選ぶ
   - URL は `https://observator-mcp.nanase.cc/mcp`
   - Authentication を選ぶ欄があれば Sign in now、OAuth client を選ぶ欄があれば Register automatically にする
2. Connect を押し、確認画面の接続先が `claude.ai` であることを見て許可する
3. Google アカウントでログインする

- 接続に失敗したときは `bunx wrangler tail --config wrangler.mcp.jsonc` を開いたまま、もう一度つなぐ
  - 要求が 1 件も届かないなら、Cloudflare のボット対策が Claude のサーバー（`160.79.104.0/21`）を止めていないか確かめる
- 使うのをやめるときは、Claude のコネクタを削除し、`bunx wrangler delete --config wrangler.mcp.jsonc` で Worker を消す
