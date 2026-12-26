# 週次レポートのメール Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** メールアドレスで登録した人に、先週の練習のまとめを HTML メールで毎週届ける。

**Architecture:** 毎日の Vercel Cron が、その人の時間帯で終わった最新の週をまだ済ませていない人を探し、集計・文面作り・送信をする。設定は表 `typle_weekly_reports` の1行で持ち、ログインして開いた画面が言語と時間帯を届けたときにオンで作る。集計と文面は DB に触れない関数にする。

**Tech Stack:** Next.js 16.4（Route Handler）、Prisma 7、next-intl（`createTranslator`）、Resend の REST API、node:test、Playwright

**Spec:** `docs/superpowers/specs/2026-12-27-weekly-report-mail-design.md`（見た目は同じ場所の `…-sample.html`）

## Global Constraints

- 対象は ID が `email:` で始まり、`emailVerified` が true の人だけ。初期設定はオン。
- 週は月〜日。週の名前は月曜の日付 `YYYY-MM-DD`。
- レポートは1日50通まで。全メールの1日80通にも数える。同じ週を二重に送らない。
- `RESEND_API_KEY` と `TYPLE_MAIL_FROM` の両方がなければ、新しい API とページは 404。
- 依存を足さない。画像・Web フォント・開封の計測を使わない。
- 文言は6言語（ja・en・fr・ru・zh-CN・zh-TW）に同じキーで置く。コードのコメントは英語、文書は日本語。
- アドレス・練習の内容・配信停止の値をログやエラーに入れない。
- Next.js のコードを書く前に `node_modules/next/dist/docs/` の該当箇所を読む（AGENTS.md）。
- 作業は worktree `.claude/worktrees/weekly-report-mail` で行う。最初に `npm ci` し、`.env.local` をメインのチェックアウトから写す。Node.js はリポジトリの指定（26）に合わせる。
- DB と E2E のテスト、git の書き込みはサンドボックスの外で動かす。単体テスト1ファイルは `node --test tests/<名前>.test.cjs`。DB を使うものは `TYPLE_TEST_DATABASE_URL` を渡す（渡し方は `scripts/verify.cjs` と同じ）。
- 途中のコミットは内容だけを日本語で書く。版は PR の前に `git tag` と Releases で確かめて上げる。

## Review Focus

1. リスト名や単語に `<img onerror=…>`・`&`・改行が入っている → 文字のまま見え、HTML も件名も壊れない（Task 2）。
2. オフにした人が、別の端末で Typle を開く → オフのまま（Task 3）。
3. フォロー中の公式パックだけを練習した人 → 単語は保存データにないが、「間違いが多かった単語」に出る（Task 2・4）。
4. 1人の保存データが壊れていて読めない → その人だけ飛ばし、ほかの人には届く（Task 4）。
5. 夏時間の切り替えの週、年をまたぐ週 → 7日のまま、記録が正しい曜日に入る（Task 1）。

---

### Task 1: 週の区切りと集計

**Files:** Create `src/lib/weeklyReport.ts`; Test `tests/weeklyReport.test.cjs`

**Interfaces（Produces）:**

```ts
export function isTimeZone(value: unknown): value is string            // Intl が受け付ける名前、100文字まで
export function zonedDay(at: Date, timeZone: string): string           // その時間帯の YYYY-MM-DD
export function addDaysTo(day: string, days: number): string           // 暦の計算（UTC で行う）
export function lastEndedWeek(now: Date, timeZone: string): string     // 終わった最新の週の月曜
export type WeekTotals = { count: number, seconds: number, days: number, accuracy: number | null }
export type WeeklyReport = WeekTotals & {
  week: string, previous: WeekTotals | null, daySeconds: number[],     // 月〜日の7つ
  lists: { name: string, count: number }[], words: { text: string, count: number }[] }
export function weeklyReport(lists: SavedWordList[], week: string, timeZone: string): WeeklyReport | null
```

- [ ] **Step 1: 失敗するテストを書く**

```js
assert.equal(lastEndedWeek(new Date('2026-12-27T22:00:00Z'), 'Asia/Tokyo'), '2026-12-21')       // 月曜 7:00
assert.equal(lastEndedWeek(new Date('2026-12-27T22:00:00Z'), 'America/New_York'), '2026-12-14') // まだ日曜
assert.equal(lastEndedWeek(new Date('2026-12-28T22:00:00Z'), 'America/New_York'), '2026-12-21')
assert.equal(lastEndedWeek(new Date('2027-01-04T12:00:00Z'), 'UTC'), '2026-12-28')              // 年またぎ
assert.equal(addDaysTo('2026-12-28', 7), '2027-01-04')
```

ほかに、次をそれぞれ1つのテストにする。
  - `America/New_York` の 2026-03-02 の週で、`2026-03-09T03:30:00Z`（日曜 23:30、夏時間の初日）の記録が `daySeconds[6]` に入り、`2026-03-09T04:30:00Z` の記録は週に入らない。
  - 週に記録がなければ `null`。前の週に記録がなければ `previous` が `null`。
  - 思い出して打つ・手書きの記録は回数・時間・日数に数え、`accuracy` には入れない。通常の練習がなければ `accuracy` は `null`。
  - リストは回数の多い順に3つ、同数なら元の並び。
  - 単語はその週の `missed` の合計順に5つ。手書きの記録と、もうリストにない単語を除く。`text` は `display` の改行を空白1つにしたもの。違うリストの同じ `input` は分けて数える。
  - `isTimeZone('Asia/Tokyo')` は true、`'Mars/Base'`・`''`・`5` は false。
- [ ] **Step 2: 落ちることを確かめる**　`node --test tests/weeklyReport.test.cjs` → `Cannot find module`
- [ ] **Step 3: 実装する**　日付は `Intl.DateTimeFormat` の `formatToParts` で求め、記録は `zonedDay` の文字列で週と曜日に分ける（時刻の範囲を計算しない）。平均は `records.ts` の `accuracies`・`average`・`recordsOfMode` を使う。
- [ ] **Step 4: 通ることを確かめる**　同じコマンド → 全部 pass
- [ ] **Step 5: コミット**　`週次レポートの週の区切りと集計を加える`

### Task 2: メールの文面と送信

**Files:** Create `src/server/weeklyReportMail.ts`、`src/messages/<6言語>/weeklyReport.json`; Modify `src/server/mail.ts`、`tests/i18n.test.cjs`（`mail.json` と同じく、画面に出さないファイルとして除く）; Test `tests/weeklyReportMail.test.cjs`、`tests/mail.test.cjs`

**Interfaces:**
- Consumes: Task 1 の `WeeklyReport`
- Produces:

```ts
// mail.ts
export type Mail = { subject: string, text: string, html?: string, headers?: Record<string, string> }
export class MailRefused extends Error { status: number }   // Resend が 2xx 以外で答えた。message は今と同じ
// weeklyReportMail.ts
export function weeklyReportMail(report: WeeklyReport, locale: Locale, links: { home: string, stop: string, oneClick: string }): Mail
```

- [ ] **Step 1: 失敗するテストを書く**
  - `sendMail` は `html` と `headers` があれば Resend の本文に入れ、なければ今と同じ本文を送る。500 のときは `MailRefused` で `status === 500`。時間切れ・接続の失敗は `MailRefused` ではない。
  - 日本語の件名は `Typle: 先週の練習（12/21〜12/27）`。
  - 6言語とも、`html` と `text` の両方に回数・リスト名・単語・`links.home`・`links.stop` があり、訳のない `{` `}` が残らない。件名は言語ごとに違う。`<html lang>` は言語と同じ。
  - リスト名 `<img src=x onerror=alert(1)>&"` は、`html` に `&lt;img` として出て `<img` が1つもない。`text` には元のまま出る。
  - `previous` が `null` なら比較を出さない。`accuracy` が `null` なら正確率に「―」を出す。単語が空なら見出しも出さない。
  - 差は `+5`・`-5`・`±0` の形で、増減を良し悪しの色で分けない。
  - `headers` は `{ 'List-Unsubscribe': '<oneClick>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }`（`oneClick` は渡した URL）。
- [ ] **Step 2: 落ちることを確かめる**　`node --test tests/weeklyReportMail.test.cjs tests/mail.test.cjs`
- [ ] **Step 3: 実装する**　HTML は見本ファイルの構造・色・寸法をそのまま使う。すべての値を1つの `escapeHtml`（`& < > " '`）に通す。文は `createTranslator`、日付は `timeZone: 'UTC'` の `Intl.DateTimeFormat`、時間の単位は `format.json` の `units`・`time` と `durationParts`。棒は最大の日を 72px とし、練習した日は最低 4px。
- [ ] **Step 4: 通ることを確かめる**　上のコマンドと `node --test tests/i18n.test.cjs`
- [ ] **Step 5: コミット**　`週次レポートの HTML メールの文面を加える`

### Task 3: 表と、設定・配信停止の API

**Files:** Create `db/migrations/0045_weekly_reports/migration.sql`、`src/server/weeklyReportSettings.ts`、`src/app/api/account/weekly-report/route.ts`、`src/app/api/unsubscribe/route.ts`; Modify `prisma/schema.prisma`; Test `tests/weeklyReportSettings.test.cjs`

**表 `typle_weekly_reports`（Prisma は `WeeklyReportSetting`、`AuthUser` から1対1）:**

| 列 | 型 |
|---|---|
| `owner_id` | text、主キー、`typle_auth_users(id)` へ ON DELETE CASCADE ON UPDATE CASCADE |
| `enabled` | boolean NOT NULL DEFAULT true |
| `locale`・`time_zone` | text NOT NULL |
| `stop_token` | uuid NOT NULL UNIQUE DEFAULT gen_random_uuid() |
| `last_week` | text NOT NULL（済ませた最新の週の月曜） |
| `created_at` | timestamptz NOT NULL DEFAULT now() |

**Interfaces:**
- Consumes: `lastEndedWeek`・`isTimeZone`、`signedIn`・`sameOrigin`・`jsonContent`・`mailLocale`・`isEmailAccount`
- Produces:

```ts
export async function saveReportSetting(db: Db, owner: string, change: { enabled?: boolean, locale: Locale, timeZone: string }, now?: Date): Promise<{ enabled: boolean }>
export async function stopReports(db: Db, token: string): Promise<void>
export async function answerReportSetting(request: Request, open: () => Db, settings?: () => LoginSettings | null, read?: ReadSession): Promise<Response>
export async function answerUnsubscribe(request: Request, open: () => Db): Promise<Response>
```

**API の約束:**
- `GET /api/account/weekly-report` → `{ enabled }`。行がなければ `true`。
- `PUT` の本文は `{ timeZone, enabled? }`。言語は Cookie から読む。`enabled` なしは「開いた」知らせで、行がなければオンで作り、あれば言語と時間帯だけを直す。答えは `{ enabled }`。
- 行を作るときと、オフからオンに戻すときは、`last_week` を `lastEndedWeek(now, timeZone)` にする。オンのままなら変えない。
- 未ログイン 401、Origin 違い 403、`email:` 以外 403 `forbiddenRequest`、JSON でない・知らないキー・時間帯や型の間違いは 400。
- `POST /api/unsubscribe?token=<uuid>` は Origin もログインも求めない（メールアプリが直接呼ぶ）。オフにして、本文のない 200。知らない値でも 200、UUID の形でなければ 400。
- `GET /api/unsubscribe?token=<uuid>` は何も変えず、`/unsubscribe#token=<uuid>` へ 303。

- [ ] **Step 1: 失敗するテストを書く**　上の約束を1行ずつテストにする。とくに、オフのあと `enabled` なしの PUT をしても `{ enabled: false }` のまま、GET の unsubscribe では行が変わらない、同時の最初の PUT 2つがどちらも成功して行は1つ、ユーザーを消すと行も消える。
- [ ] **Step 2: 落ちることを確かめる**　`node --test tests/weeklyReportSettings.test.cjs`
- [ ] **Step 3: 移行と実装を書く**　行の作成は `INSERT … ON CONFLICT` 1文で行う。Route Handler は `src/app/api/demo/reset/route.ts` と同じ形で、使わない方法には 405。
- [ ] **Step 4: 通ることを確かめる**　`npm run db:migrate`、上のテスト、`node --test tests/migrate.test.cjs`
- [ ] **Step 5: コミット**　`週次レポートの設定と配信停止の API を加える`

### Task 4: 毎日の送信

**Files:** Create `src/server/weeklyReportRun.ts`、`src/server/cron.ts`、`src/app/api/weekly-report/send/route.ts`; Modify `src/server/demoReset.ts`（`cronAuthorized` を `cron.ts` へ移す）、`src/server/limits.ts`、`vercel.json`; Test `tests/weeklyReportRun.test.cjs`、`tests/authLimits.test.cjs`

**Interfaces:**
- Consumes: Task 1〜3 のすべて、`readWorkspace`、`followed`・`decodeDocument`、`countHit`・`undoHit`
- Produces:

```ts
LIMITS.weeklyDaily(scope: string, day: string): Limit   // key `mail:weekly:[scope:]<day>`、max 50、24時間
export type RunResult = { sent: number, empty: number, failed: number, left: boolean }  // left: 上限か時間切れで残した
export async function sendWeeklyReports(options: { db: Db, origin: string, send?: typeof sendMail, now?: Date, budgetMs?: number }): Promise<RunResult>
export async function answerWeeklyReports(request: Request, run: () => Promise<RunResult>, env?): Promise<Response>
```

**1人分の順序:**
1. `enabled`・`emailVerified`・ID が `email:` の行を `last_week`、`created_at` の順に読み、`week = lastEndedWeek(now, time_zone)` が `last_week` より新しい人だけを扱う。
2. ワークスペースを読み、`followed(decodeDocument(…))` のリストを `weeklyReport` に渡す。`null` なら `last_week` を進めて `empty`。
3. `weeklyDaily`、`mailDaily` の順に数える。どちらかが上限なら、数えた分を戻して実行を終え、`left: true`。
4. `updateMany({ where: { ownerId, enabled: true, lastWeek: 前の値 }, data: { lastWeek: week } })`。0件なら（ほかの実行が取った、止められた）数えた分を戻して次の人へ。
5. 送る。`MailRefused` なら `last_week` を前の値に戻して `failed`。429 なら実行も終える（`left: true`）。それ以外の失敗は、届いたか分からないので戻さず `failed`。

- [ ] **Step 1: 失敗するテストを書く**　`send` は偽物を渡し、`TYPLE_MAIL_CAP_SCOPE` をテストごとに変える。ほかのテストの行に当たらないよう、結果は自分のアドレスへの送信だけで確かめる。
  - 先週練習した人に1通届き、もう一度実行しても増えない。同時に2回実行しても1通。
  - 練習のない人には届かず、`last_week` が進む。
  - オフの人・未確認の人・`github:` の人には届かない。
  - 51人目は残り（`left: true`）、翌日の実行で届く。`mailDaily` が先に埋まっているときも同じで、`weeklyDaily` の数は増えない。
  - `MailRefused(500)` の人は翌日もう一度送る。`TimeoutError` の人には送り直さない。どちらでも次の人には届く。
  - 保存データが読めない人は `failed` になり、次の人には届く。
  - フォロー中の公式パックの単語が「間違いが多かった単語」に出る。
  - ログ（`console.error` を差し替えて読む）に、アドレス・リスト名・`stop_token` が出ない。
  - API：秘密の値がない・違うと 401、メールの設定がなければ 404、正しければ 200 と `RunResult`。
- [ ] **Step 2: 落ちることを確かめる**　`node --test tests/weeklyReportRun.test.cjs`
- [ ] **Step 3: 実装する**　1人ずつ順に送る（Resend は1秒10件まで）。`budgetMs` の既定は 240,000 で、過ぎたら新しい人を始めない。Route Handler に `export const maxDuration = 300`。`vercel.json` の `crons` に `{ "path": "/api/weekly-report/send", "schedule": "0 22 * * *" }` を足す。
- [ ] **Step 4: 通ることを確かめる**　上のテストと `node --test tests/demoReset.test.cjs tests/authLimits.test.cjs`
- [ ] **Step 5: コミット**　`週次レポートを毎日の定期実行で送る`

### Task 5: 画面

**Files:** Create `src/lib/weeklyReportClient.ts`、`src/components/WeeklyReportVisit.tsx`、`src/components/Settings/WeeklyReportSettings.tsx`、`src/app/unsubscribe/page.tsx`・`unsubscribe-form.tsx`; Modify `src/app/layout.tsx`、`src/app/settings/page.tsx`、`src/app/signup/page.tsx`、`src/messages/<6言語>/{settings,auth,about}.json`; Test `tests/e2e/weekly-report.spec.ts`

**Interfaces（Produces）:**

```ts
export async function readWeeklyReport(): Promise<boolean>
export async function saveWeeklyReport(enabled?: boolean): Promise<boolean>   // 時間帯は Intl から入れる
export async function stopWeeklyReport(token: string): Promise<'stopped' | 'badLink'>
```

**動き:**
- `WeeklyReportVisit` は `AuthProvider` の中に置き、何も描かない。`email:` の人について、アカウント・言語・時間帯の組が前に届けたもの（`sessionStorage`）と違うときだけ `saveWeeklyReport()` を呼ぶ。失敗は無視し、次に開いたときにもう一度試す。
- 設定の「週次レポート」は `email:` の人にだけ出し、`LanguageSettings` の下に置く。チェックボックス1つで、押すとすぐ保存する。保存中は押せず、失敗したら元に戻して理由を出す。
- `/unsubscribe` は `noindex`。`#token` を読み、「配信を止める」ボタンを出す。止めたら「配信を止めました。設定からいつでも再開できます。」、値がないか形が違えば「リンクが正しくありません。」。メールの設定がなければ 404。

**日本語の文言（ほかの言語は同じ意味で訳す）:**
- 設定：見出し「週次レポート」、説明「先週の練習のまとめを、毎週メールでお届けします。練習がなかった週は送りません。」、ラベル「週次レポートを受け取る」
- 登録の画面：「登録すると、練習のまとめが毎週メールで届きます。設定でいつでも止められます。」
- 「メールアドレスの扱い」：「メールアドレスで登録すると、アドレスを登録の確認・パスワードの再設定・ログインと、週次レポートの送信に使います。週次レポートは設定で止められます。」に、今の Resend と GitHub の文を続ける。

- [ ] **Step 1: 失敗する E2E を書く**　登録とメールのリンクは `email-login.spec.ts` と同じやり方で行う。
  - 登録してログインすると、DB の行が `enabled = true`、時間帯がブラウザーと同じになる。設定のチェックは入っている。
  - 外して読み直しても外れたまま。別のコンテキストでログインしても外れたまま。
  - `/unsubscribe#token=…` は開いただけでは止まらず、ボタンで止まる。
  - 開発用のログイン（`github:0`）では、設定に「週次レポート」が出ず、`/api/account/weekly-report` への要求もない。
- [ ] **Step 2: 落ちることを確かめる**　`npm run build && npx playwright test weekly-report`
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通ることを確かめる**　上のコマンド、`node --test tests/i18n.test.cjs tests/clientMessages.test.cjs`、`npm run lint`
- [ ] **Step 5: スナップショットを更新する**　登録と「Typleについて」の画面の差だけであることを画像で見てから、`docs/snapshots.md` の手順で更新する。
- [ ] **Step 6: コミット**　`週次レポートの設定と配信停止の画面を加える`

### Task 6: 文書と最後の確認

**Files:** Modify `docs/features.md`、`docs/architecture.md`、`docs/production.md`、`docs/app-api.md`、`api-docs/`（アカウントの API を載せている場合）、`.env.example`（`CRON_SECRET` の説明）、`package.json`・`package-lock.json`

- [ ] **Step 1: 文書を直す**　機能・表・API・送る数・定期実行の時刻を書く。AWS では同じ API を 22:00 UTC に呼ぶ必要があることも書く。
- [ ] **Step 2: 版を上げる**　`git tag` と Releases を見て、使われていない次のマイナーにする（`npm version <版> --no-git-tag-version`）。
- [ ] **Step 3: `npm run verify` を全部通す**　3101 番が空いていることを確かめ、サンドボックスの外で動かす。
- [ ] **Step 4: 実際のメールで見る**　所有者に宛先と内容を示して確認を取ってから、見本のデータで1通送り、Gmail とスマートフォンで表示と「配信停止」を見てもらう。
- [ ] **Step 5: コミット**　`週次レポートの文書とバージョンを直す`

push・PR・マージは、所有者の確認を取ってから行う。マージすると本番に公開され、最初のレポートは次の月曜から届き始める。
