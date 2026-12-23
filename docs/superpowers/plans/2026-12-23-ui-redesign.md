# UI リデザイン Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 機能を変えずに 4 画面の見た目と操作を作り直し、ダッシュボードを 1 部屋 1 行の一覧にする。

**Architecture:** 判定と計算を `src/web/lib` の純粋な関数へ出してテストし、画面はその結果を描く。開閉する部品（メニュー、知らせ）は共通の composable に載せる。色は `styles.css` の CSS 変数で切り替える。

**Tech Stack:** Vue 3、TypeScript、Vite 8、unplugin-icons（Material Symbols）、Vitest

**Spec:** [2026-12-23-ui-redesign-design.md](../specs/2026-12-23-ui-redesign-design.md)

## Global Constraints

- API・DB・Worker・ファームウェアは変えない。依存パッケージを足さない
- 色の値は設計書の表に従い、表にない値は見本の CSS に合わせる。見本はリポジトリに入れない
- 1100px 以上は PC の並び。720〜1099px はスマホの並びで部屋を 2 列にする。中身は最大 1240px
- 保存先（`observator.cardMetric`、`observator.theme`、`observator.charts`）と、その形を変えない
- 画面の文言は今のものを使う。足すのは設計書にある文言だけにする
- コミットは所有者に頼まれてから行う

## Review Focus

1. 長いデバイス名（64 文字）や名前のない MAC アドレス表示で、行・グラフの線の端・メニューが横にはみ出さない
2. 適正範囲が片方だけのデバイスが範囲を外れたとき、「6.0℃ 以下 より高い」のような読めない文にならない
3. 承認した直後で値がまだないデバイスは「―」を表示し、画面全体は落ちない
4. 設定欄を入力の途中で Esc や背景で閉じても、入力した値が保存される
5. 設定欄の中でアイコンのメニューを開いて Esc を押すと、メニューだけが閉じる

2 と 3 は Task 1 のテスト、1・4・5 は Task 6 のブラウザでの確認に入れる。

## ファイル構成

| ファイル                                           | 役割                                                       |
| -------------------------------------------------- | ---------------------------------------------------------- |
| `src/web/lib/status.ts`（変更）                    | 注意の判定 `attentionOf` を足す                            |
| `src/web/lib/range.ts`（変更）                     | 適正範囲の文 `temperatureRangeLabel` を足す                |
| `src/web/lib/spark.ts`（新規）                     | 24 時間のグラフに何を描くか、今日の最高・最低              |
| `src/web/lib/icons.ts`（変更）                     | 塗りつぶしのアイコン、指標のアイコン、不快指数の顔         |
| `src/web/composables/usePopup.ts`（新規）          | 外側・Esc・フォーカスの移動で閉じる。画面の外へ出さない    |
| `src/web/components/MenuButton.vue`（新規）        | 押すと開くメニュー                                         |
| `src/web/components/DeviceAvatar.vue`（新規）      | デバイスの色のついた丸いアイコン                           |
| `src/web/components/DeviceSignal.vue`（新規）      | 電池と電波                                                 |
| `src/web/components/TimeAxis.vue`（新規）          | 24 時間の時刻の目盛り                                      |
| `src/web/components/DeviceRow.vue`（新規）         | ダッシュボードの 1 部屋。`DeviceCard.vue` を置き換えて消す |
| `src/web/components/DeviceSettings.vue`（新規）    | デバイスの設定欄（`<dialog>`）                             |
| `SparkLine.vue`、`SeriesChart.vue`、4 つの画面など | 見た目の作り替え                                           |

---

### Task 1: 判定と計算

**Files:** Create `src/web/lib/spark.ts`、`test/web-lib.test.ts` / Modify `src/web/lib/status.ts`、`src/web/lib/range.ts`、`src/web/composables/useCardMetric.ts`

**Interfaces（Produces）:**

```ts
// status.ts
export interface Attention {
  co2: boolean;
  range: 'below' | 'above' | null;
  battery: boolean;
  any: boolean;
}
export function attentionOf(device: Device, now: number): Attention;
// range.ts
export function temperatureRangeLabel(
  min: number | null,
  max: number | null,
  state: RangeState | null,
  onTemperature: boolean,
): string | null;
// spark.ts
export type CardMetric = 'temperature' | 'humidity' | 'pressure' | 'co2';
export interface RecentSeries {
  ts: number[];
  temperature: (number | null)[];
  humidity: (number | null)[];
  pressure: (number | null)[];
  co2: (number | null)[];
}
export interface SparkConfig {
  metric: CardMetric;
  title: string;
  values: (number | null)[];
  unit: string;
  digits: number;
  threshold?: number;
}
export function todayExtremes(recent: RecentSeries | undefined, dayStart: number): { max: Point; min: Point } | null; // Point = { t: number; v: number }
export function sparksOf(
  device: Device,
  recent: RecentSeries | undefined,
  metric: CardMetric,
): { primary: SparkConfig | null; co2: SparkConfig | null };
```

- [ ] **Step 1: 失敗するテストを書く**（`test/web-lib.test.ts`）
  - `attentionOf`: CO2 1000 → `co2: false`、1001 → `true`。範囲 0〜6 で 6.1 → `'above'`、−0.1 → `'below'`、6.0 → `null`。電池 19 → `true`、20 → `false`。最終受信から 301 秒なら、どれも `false`。`lastReading: null` でも落ちず `any: false`
  - `temperatureRangeLabel`: `(0, 6, 'within', true)` → `適正 0.0〜6.0℃`、`(0, 6, 'within', false)` → `適正温度 0.0〜6.0℃`、`(0, 6, 'above', true)` → `適正 0.0〜6.0℃ より高い`、`(null, 6, 'above', true)` → `適正 6.0℃ より高い`、`(18, null, 'below', false)` → `適正温度 18.0℃ より低い`、`(null, 6, 'within', true)` → `適正 6.0℃ 以下`、`(null, null, null, true)` → `null`
  - `sparksOf`: CO2 を測るデバイスは `temperature` で 1 段目が温度・CO2 の段が CO2。`co2` で 1 段目が温度・CO2 の段が CO2。測らないデバイスは `co2` でも 1 段目が温度、CO2 の段は `null`。標高なしの `pressure` は「現地気圧」、ありは「海面気圧」。`recent` がなければ両方 `null`
  - `todayExtremes`: 0 時より前の値を除き、欠測を飛ばす。今日の値がなければ `null`
- [ ] **Step 2:** `mise x -- bunx vitest run test/web-lib.test.ts` が失敗する
- [ ] **Step 3:** 実装する。`CardMetric` と `RecentSeries` は `spark.ts` へ移し、元の場所からは import する
- [ ] **Step 4:** 同じコマンドが成功する

### Task 2: 共通の見た目と部品

**Files:** Modify `styles.css`、`index.html`、`public/manifest.webmanifest`、`lib/icons.ts`、`App.vue`、`PopoverButton.vue`、`ReceptionStatus.vue` / Create `usePopup.ts`、`MenuButton.vue`、`DeviceAvatar.vue`、`DeviceSignal.vue`

**Interfaces（Produces）:**

- `usePopup(root: Ref<HTMLElement | null>, panel: Ref<HTMLElement | null>): { open: Ref<boolean>; close(refocus?: boolean): void }`
- `MenuButton` props `{ label: string; triggerClass?: string; align?: 'start' | 'end' }`、slot `trigger` と `default="{ close }"`。中の `button`・`input` を上下キーと Home・End で移れる
- `DeviceAvatar` props `{ device: Pick<Device, 'icon' | 'kind'>; color?: string }`。大きさは親の `font-size` で決める
- `DeviceSignal` props `{ battery: number | null; rssi: number | null; central: boolean }`
- `ReceptionStatus` の印は、3 分以内が緑のチェック、5 分以内が黄色の時計、途絶が赤い雲に斜線

- [ ] **Step 1:** 色・ボタン・入力欄を設計書の値に変え、アイコンを塗りつぶしに変える
- [ ] **Step 2:** 上部メニューを作る。項目は今のものをすべて残す
- [ ] **Step 3:** `mise x -- bun run typecheck` が通る

### Task 3: ダッシュボード

**Files:** Create `DeviceRow.vue`、`TimeAxis.vue` / Modify `SparkLine.vue`、`DashboardView.vue` / Delete `DeviceCard.vue`

**Interfaces（Consumes）:** Task 1 の `sparksOf`・`todayExtremes`・`attentionOf`・`temperatureRangeLabel`、Task 2 の部品

- `TimeAxis` props `{ from: number; to: number; dayStart: number }`。右端の「いま」に重なる目盛りは出さない
- 列の幅は親の `--cols` を見出しと行で共有する

- [ ] **Step 1:** `SparkLine` を、親の高さに合わせて描く形に変える。左上に指標名と値の範囲、なぞったら時刻と値
- [ ] **Step 2:** `DeviceRow` と一覧の見出し、指標の切り替え、承認待ち、凡例を作る
- [ ] **Step 3:** 型検査を通し、幅 390・768・1100・1240px で見本と見比べる

### Task 4: グラフ画面

**Files:** Modify `ChartsView.vue`、`SeriesChart.vue`

- `ChartSeries` に `icon: Component` を足す。線の端の名前は HTML で重ね、長ければ省略記号にする
- 条件の取得・保存・計算の処理は変えない

- [ ] **Step 1:** 指標・期間・デバイスを `MenuButton` に置き換える
- [ ] **Step 2:** グラフの高さを 500px / 380px にし、線の端に名前とアイコンを出す
- [ ] **Step 3:** 型検査を通し、見本と見比べる

### Task 5: デバイス画面とミニマル表示

**Files:** Create `DeviceSettings.vue` / Modify `DevicesView.vue`、`MiniView.vue`

- `DeviceSettings` props `{ device: Device; color: string; saved: boolean; error: string | null; update: (patch: DevicePatch) => Promise<boolean>; updateText; updateNumber }`、emit `close`
- 閉じる前に、フォーカスのある入力欄を `blur()` して `DraftInput` の保存を走らせる

- [ ] **Step 1:** 一覧、承認待ち、畳んだ「無視しているデバイス」を作る
- [ ] **Step 2:** 設定欄を `<dialog>` で作る
- [ ] **Step 3:** ミニマル表示の色とアイコンを合わせる。大きさは変えない
- [ ] **Step 4:** 型検査を通し、見本と見比べる

### Task 6: 確認と文書

- [ ] **Step 1:** 設計書の「確認」と、この計画の Review Focus の 1・4・5 をブラウザで確かめる
- [ ] **Step 2:** `DESIGN.md` の「フロントエンド」を直す
- [ ] **Step 3:** `typecheck`・`test`・`build` と、変更したファイルの `prettier --check` を通す
