# メールアドレスとパスワードのログイン Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** メールアドレスとパスワードで、誰でも Typle に登録・ログインし、パスワードを再設定できるようにする。

**Architecture:** Better Auth の `emailAndPassword` と `emailVerification` を有効にし、許可リスト（`authPaths`）で要る経路だけを開ける。アドレスの検査・回数制限・未確認ユーザーの作り直しは、1つの自前のプラグイン（`src/server/emailLogin.ts`）の before / after フックにまとめる。メールは `src/server/mail.ts` が fetch で Resend に送る。

**Tech Stack:** Next.js 16.4、Better Auth 1.7.28、Prisma 7（`typle_auth_*`・`typle_auth_limits`）、next-intl、node:test、Playwright

**Spec:** `docs/superpowers/specs/2026-12-23-email-password-login-design.md`

## Global Constraints

- 依存もマイグレーションも足さない。
- パスワードは10〜128文字。確認リンク24時間、再設定リンク30分・1回だけ。
- アカウント ID は `email:<小文字の UUID>`。`.invalid` で終わるアドレスは断る。
- `RESEND_API_KEY` と `TYPLE_MAIL_FROM` の両方があるときだけ有効。ないときの新しい経路は 404。
- 文言は6言語（ja・en・fr・ru・zh-CN・zh-TW）に同じキーで置く。コードのコメントは英語、文書は日本語。
- パスワード・トークン・メール本文をログやエラーに入れない。
- Next.js のコードを書く前に `node_modules/next/dist/docs/` の該当箇所を読む（AGENTS.md）。
- 途中のコミットは内容だけ。PR のタイトルに `(v2.76.0)`。番号は PR の前に `git tag` と Releases で確かめ直す。

## Review Focus

1. `github:1@users.invalid` での登録・再設定 → 400。GitHub のユーザーにパスワードが付かない（Task 3）。
2. 他人が先に登録し、本人があとから登録 → 前のリンクと前のパスワードは使えない（Task 3）。
3. 大文字や前後の空白が入ったアドレス → 同じアカウントとして扱う（Task 3・4）。
4. 確認リンクを2回開く、メールの検査が先に開く → エラーにせず、ログインを案内する（Task 5）。
5. GitHub の2回目以降のログイン → 今までどおり仮のアドレスと確認済みの印が変わらない（Task 3、既存のテスト）。

---

### Task 1: 回数の制限

**Files:** Create `src/server/limits.ts`; Test `tests/authLimits.test.cjs`

v2.58 の実装（`git show 6f54220^:src/server/limits.ts` と `tests/authLimits.test.cjs`）を戻し、DB を `pg` の Pool から Prisma Client の `$queryRaw`・`$executeRaw` に替える。

**Interfaces（Produces）:**
- `LIMITS: { loginFailEmail(email), loginFailIp(ip), signupIp(ip), mailTarget(email), mailIp(ip), mailDaily(scope, day) }`（それぞれ `Limit` を返す。値は設計書の表）
- `clientIp(request: Request): string`、`isBlocked(db, key, now?)`、`countHit(db, limit, now?): Promise<{ blocked, counted }>`、`undoHit(db, key, now?)`、`clearHits(db, key)`、`pruneLimits(db, now?)`

- [ ] 旧テストを戻し、`loginFailId` を `loginFailEmail` に直す。加えて「同時に10回 `countHit(mailTarget)` → `counted` が true なのはちょうど3回」を確かめる。
- [ ] `TYPLE_TEST_DATABASE_URL=… node --test tests/authLimits.test.cjs` → モジュールがなく FAIL
- [ ] 実装 → PASS。コミット

### Task 2: メール

**Files:** Create `src/server/mail.ts`, `src/lib/emailLogin.ts`, `src/messages/<6言語>/mail.json`, `tests/mail.test.cjs`; Modify `tests/i18n.test.cjs`（`mail.json` は画面用の `Messages` に入れない）

**Interfaces（Produces）:**
- `emailLoginConfigured(env = process.env): boolean`（`src/lib/emailLogin.ts`）
- `verifyMail(locale, link)`・`resetMail(locale, link)`・`registeredMail(locale, link)`: `{ subject, text }`
- `sendMail(to: string, mail: { subject, text }): Promise<void>`。タイムアウト10秒。2xx でなければ状態コードだけを持つエラーを投げる。
- `mailLocale(request?: Request): Locale`：Cookie `NEXT_LOCALE`、なければ `ja`

- [ ] テスト：どちらかの環境変数が空なら `emailLoginConfigured` は false。6言語の本文すべてに link が1回入る。Resend が 500 を返したときのエラーに宛先・本文・link が入らない。`NEXT_LOCALE=fr` でフランス語、未知の値で日本語。
- [ ] FAIL を確かめる → 実装 → PASS。コミット

### Task 3: サーバーのログイン

**Files:** Create `src/server/emailLogin.ts`, `tests/emailLogin.test.cjs`; Modify `src/server/betterAuth.ts`, `src/server/authPaths.ts`, `src/server/authUser.ts`, `tests/betterAuthProviders.test.cjs`

**Interfaces:**
- Consumes: Task 1・2
- Produces: `emailLogin(options: { enabled: () => boolean, db: () => PrismaClient }): BetterAuthPlugin`、`newEmailAccountId(): string`、`realEmail(text: string): string | null`（空白を除き小文字にする。形が違うか `.invalid` なら null）
- HTTP（有効なときだけ）：`POST /sign-up/email`、`POST /sign-in/email`、`POST /send-verification-email`、`GET /verify-email`、`POST /request-password-reset`、`POST /reset-password`

設定の値：`requireEmailVerification: true`、`minPasswordLength: 10`、`maxPasswordLength: 128`、`resetPasswordTokenExpiresIn: 1800`、`revokeSessionsOnPasswordReset: true`、`emailVerification.expiresIn: 86400`、`autoSignInAfterVerification: true`、`advanced.backgroundTasks.handler` は `after`（リクエストの外では promise をそのまま待たせる）。

決まり：
- before フックは、アドレスを `realEmail` にそろえる（null なら 400）→ IP の制限（429）→ アドレスの制限（成功と同じ答えで終える）の順。登録は続けて、同じアドレスの未確認の `email:` ユーザーを消す。
- `databaseHooks.user.create.before` は `context.path === '/sign-up/email'` のときだけ `email:<UUID>` と本物のアドレスにし、`emailVerified: false`・`image` なし・名前は `@` より前。ほかは今のまま。
- `databaseHooks.user.update.before` は `context.path === '/verify-email'` のときだけ `emailVerified` を通す。再設定のあとの確認済みの印は `onPasswordReset` で Prisma から直接書く。
- 再設定のリンクは `${origin}/reset-password#token=<token>`。
- Better Auth 標準のメモリーの制限（10秒に3回）は、共有の IP の人を止めないよう、新しい経路では60秒に30回にする。

- [ ] テストを書く（`runAuth` と、fetch で差し替えた Resend を使う）：
  - 登録 → 200、メール1通。確認前のログイン → 403 `EMAIL_NOT_VERIFIED`。リンク → 302 と、`email:<UUID>` のセッション。ログアウトのあとパスワードでログイン → 200
  - 確認済みのアドレスで登録 → 答えの形が新規と同じで、メールは `registeredMail`。元のパスワードでログインできる
  - Review Focus の 1・2・3
  - 再設定 → 前のセッションは `disableCookieCache` で null、前のパスワードは 401、新しいものは 200、同じトークンの2回目は 400
  - 未登録のアドレスの再設定 → 登録済みと同じ状態と本文。メールは0通
  - 6回目のログイン（正しいパスワード）→ 401。再設定のあとは 200
  - 同じアドレスへの4通目 → 200 でメールは増えず、3通目のリンクがまだ使える
  - パスワード9文字と129文字 → 400、10文字と128文字 → 200
  - 環境変数なし → 6つの経路がすべて 404。`list-sessions`・`change-password`・`change-email`・`GET /reset-password/x` は有効でも 404
- [ ] FAIL を確かめる → 実装 → 新しいテストと `betterAuth*.test.cjs`・`authUser.test.cjs` が PASS。コミット

### Task 4: 画面

**Files:** Create `src/components/AccountForm.tsx`, `src/app/{signup,verified,forgot-password,reset-password}/page.tsx` と、入力がある3つのフォーム（`*-form.tsx`）; Modify `src/app/signin/{page,signin-form}.tsx`, `src/lib/session.tsx`, `src/components/AccountBar.tsx`, `src/messages/<6言語>/{account,home,landing,guide,about}.json`, `tests/clientMessages.test.cjs`

**Interfaces（Produces、`src/lib/session.tsx`）:**
- `signInWithEmail(email, password, returnTo): Promise<'signedIn' | 'unverified' | 'refused' | 'limited'>`
- `signUpWithEmail(email, password, returnTo): Promise<'sent' | 'limited'>`
- `resendVerification(email, returnTo): Promise<'sent' | 'limited'>`
- `requestPasswordReset(email): Promise<'sent' | 'limited'>`
- `resetPassword(token, password): Promise<'done' | 'badLink'>`

ほかの失敗（通信など）は reject する。フォームの部品 `FormField`・`FormMessage` は `git show 6f54220^:src/components/AccountForm.tsx` から戻す（エラーは `aria-invalid`・`aria-describedby` で結ぶ）。`autoComplete` は `email`・`current-password`・`new-password`。

- [ ] 文言を6言語に足し、「GitHub で」とだけ書いたログインの説明を「メールアドレスか GitHub で」に直す。「Typleについて」に、アドレスは登録の確認・パスワードの再設定・ログインにだけ使うこと、Resend から送ることを書く。
- [ ] `/reset-password` は `#token` を読んだらすぐ `history.replaceState` で URL から消す。`/verified` は `error` があるかと、ログイン中かで文を変える。`returnTo` は既存の `returnPath` を通す。
- [ ] AccountBar は `email:` のアカウントに「メールアドレスでログイン中」を出す。
- [ ] `npm run typecheck`・`npm run lint`・`npm run knip`・`npm test` → PASS。コミット

### Task 5: E2E

**Files:** Create `tests/e2e/fakeResend.cjs`（`git show 6f54220^:tests/e2e/fakeResend.cjs`、ポート3198）, `tests/e2e/email-login.spec.ts`; Modify `playwright.config.ts`, `tests/e2e/aria-snapshots.spec.ts` と影響のある `.aria.yml`, `tests/e2e/screenshots.spec.ts`, `tests/e2e/removed.spec.ts`

テストごとに別の乱数のアドレスと別の `x-forwarded-for` を使い、作ったユーザーと `typle_auth_limits` の行を消す。

- [ ] 登録 → メールのリンク → ログイン済みで元のページへ → 単語リストを保存 → ログアウト → ログインし直して同じリストが見える
- [ ] 同じ確認リンクを、ログインしていない別のブラウザーで2回目に開く → エラーではなくログインの案内
- [ ] パスワードを忘れた → リンク → 新しいパスワード → 別のブラウザーのセッションが切れる。URL に token が残らない
- [ ] 確認前のログイン → 送り直し → 2通目が届く
- [ ] ログイン画面・新規登録の ARIA スナップショットを更新し、差分を読む
- [ ] `npm run build && npx playwright test --trace off` → PASS。コミット

### Task 6: 公開後の確認・文書・バージョン

**Files:** Modify `scripts/check-production.cjs`, `tests/checkProduction.test.cjs`, `.env.example`, `README.md`, `CHANGELOG.md`, `docs/{production,features,architecture,release-workflow}.md`, `api-docs/src/app/{README,auth}.md`, `infra/lib/app.ts`（`TYPLE_MAIL_FROM` などの不足があれば）, `package.json`・`package-lock.json`

- [ ] テスト：`/sign-in/email` が 401 なら OK、404 と 200 は NG。FAIL を確かめて実装 → PASS
- [ ] 文書を直す。CHANGELOG には、マージの前に所有者がすること（設計書の最後の節）を書く
- [ ] 使われていない番号を確かめ、`npm version 2.76.0 --no-git-tag-version`
- [ ] クラウドでは Docker と Node.js 24 がないため、`verify` の各検査を PostgreSQL 16 と Node.js 22 で個別に流し、結果をそのまま PR に書く。Mac での `npm run verify` とスクリーンショットの撮り直しは所有者に渡す
- [ ] コミット、push、下書きの PR。**マージすると本番に出るので、所有者の確認を待つ**
