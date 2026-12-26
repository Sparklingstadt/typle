# コードの構成としくみ

`src` のディレクトリー、ログイン、保存とアクセス制御、関連リポジトリとの合わせ方です。手元で動かす手順は [development.md](development.md)、本番の構成は [production.md](production.md) にあります。

## コードの構成

Next.js の App Router のアプリは1つで、`src` は Next.js でよく使うディレクトリーに分けています（v2.50.0 から。それまでは React・Next.js に依存しない処理を `src/core` に集め、ESLint で import の向きを縛っていました）。`eslint.config.mjs` が縛るのは、画面（`src/app`・`src/components`）から保存先（`src/lib/storage`）とサーバーのコード（`src/server`）への import だけです。画面はワークスペースと保存場所（`storage`：`browser` / `account`）を `useWordLists()` から受け取ります。

| 場所 | 内容 |
|---|---|
| `src/app` | ページ・レイアウト・Route Handler（App Router） |
| `src/components` | UI のコンポーネント（`ui/` は shadcn/ui） |
| `src/hooks` | React のフック。`useWordLists` は React の状態とブラウザーのイベント（フォーカス・他タブの変更）だけを受け持ち、読み込み・保存は `src/lib/workspaceSession.ts` の `createWorkspaceSession` に任せます |
| `src/lib` | フック以外の処理。単語リスト・入力判定・記録・集計・ワークスペースのモデルと検証、保存先の型 `WorkspaceStore`（`workspaceStore.ts`、保存場所 `location` を含む）、ワークスペースの読み込み・保存 `createWorkspaceSession`（`workspaceSession.ts`。アカウントの切り替え後に届いた結果の破棄、保存の直列化、409での再読み込み、古いクラウド読み込みの無視）、単語ファイルの CSV の読み書き（`wordFormat.ts`。TSV の読み込みは v2.44.0 でやめました）、ログインの状態（`session.tsx`）など。保存先は `src/lib/storage` で、`cloud.ts`（Next.js の Route Handler が答える `/api/workspace` と `/api/workspace/records`）と `guest.ts`（LocalStorage）を `workspaceStore(accountId)` がアカウントに応じて選びます。`packs/` は公式パック（v0.85.0 から sparklingstadt アカウントの67リストのコピーで、`commands/` に1リスト1ファイルで保存しています。それまではサンプル、国名193か国、コマンドと構文の25種類を初級・中級・上級に分けた85リスト）とそのカタログです |
| `src/i18n`・`src/messages` | 多言語化（next-intl）と各言語の文言 |
| `src/proxy.ts` | ページごとに nonce を作り、スクリプトの CSP（`Content-Security-Policy-Report-Only`。方針は `src/lib/contentSecurityPolicy.ts`）を付けます（v2.51.0 から）。今は報告だけです。止める CSP（フレーム・`base` 要素・`object` 要素）は `next.config.mjs` がページ以外にだけ送り、ページのフレームへの埋め込みは `X-Frame-Options` で止めます（v2.51.1 から。Next.js は proxy が付けたヘッダーを描画するリクエストにも写し、`script-src` のない CSP があるとそちらを読んで nonce を付けないため）。違反はブラウザーのコンソールに出るだけで、どこにも送りません（v2.53.0 から） |
| `src/server` | Next.js の Route Handler（`src/app/api/**/route.ts`）と、それが使う JSON の応答（`response.ts`）・DB の接続（`database.ts`。Prisma Client を `pg` の pool の上で使う）・失敗の報告（`report.ts`。Vercel の関数のログに出す）・ログインの設定（`settings.ts`）・書き込みの要求の確認（`request.ts`）・Better Auth のインスタンス（`betterAuth.ts`。許可するパスは `authPaths.ts`、開発用のログインは `localLogin.ts`、アカウント ID と仮のメールアドレスは `authUser.ts`）・ログインの確認とすべての端末からのログアウト（`account.ts`、API は `accountApi.ts`）・ワークスペースの読み込みと `revision` による保存と練習の記録の追加・削除（`workspace.ts`。記録は表 `typle_records` に分けて持つ（`records.ts`））。`/api` のすべてのパスです（v2.46.10 から。それまでは一部が Go のバックエンドでした）。`src/lib` を使えますが、画面（`src/app`・`src/components`）からは import しません |

v2.43.2 まであったプラグインの層（`src/plugins`）と、ファイル形式を差し替えるための拡張口（`WordFormat` と形式の一覧）は v2.43.3 でやめました。読み書きする単語ファイルは CSV だけで、保存先は guest と cloud の2つです。

保存の時間と大きさの計測（`TYPLE_MEASURE_SAVES=1` と表 `typle_save_metrics`。v2.45.0 から）は、Issue #174 を計測をせずに閉じたので v2.60.9 でやめ、表も消しました（マイグレーション `0041_drop_save_metrics`）。

v2.46.11 まではバックエンドの一部が Go（`server/`、Vercel の Go の関数 `api/index.go`）でした。v2.46.10 で `/api` のすべてのパスを Next.js の Route Handler に移し、v2.47.0 で Go のコードを消しました（設計は `docs/superpowers/specs/2026-11-16-go-backend-to-ts-design.md`。Go と違うところもそこにあります）。

ログインは Better Auth（v1.7.28）で、v2.62.1 で Auth.js（next-auth v5）と自前の Cookie（`typle-session`）をなくして替えました（設計は `docs/superpowers/specs/2026-11-27-better-auth-design.md`）。

### ログインのしくみ（Better Auth）

ログインは Better Auth で、`/api/auth/*` は `src/app/api/auth/[...all]/route.ts` が `src/server/betterAuth.ts` の `auth` に渡します。使わないパスは 404 です（許可リストは `src/server/authPaths.ts`。使うのは、ログインの開始 `POST /sign-in/social`・callback・`get-session`・`sign-out` と、有効なときだけメールアドレス・デモ・開発用のログイン）。Auth.js の `/api/auth/session`・`/providers`・`/csrf` は 404 です。ログイン画面（`/signin`）には、設定があるものだけ、メールアドレスとパスワードの欄・GitHub のボタン・デモアカウントのボタンを出します。

- **セッション**：DB の表（`typle_auth_users`・`typle_auth_sessions`・`typle_auth_accounts`・`typle_auth_verifications`）に持ちます。ログインから30日で切れ、延長しません（`expiresIn` 30日、`disableSessionRefresh`）。Cookie は `HttpOnly`・`SameSite=Lax` で、名前は Better Auth の既定（`AUTH_URL` が HTTPS なら `__Secure-better-auth.session_token`、HTTP なら `better-auth.session_token`）です。シークレットは `BETTER_AUTH_SECRET`、ベース URL は `AUTH_URL` です。
- **Cookie のキャッシュ**：Cookie にセッションを最大300秒（5分）キャッシュし、そのあいだは DB を読みません。そのため「すべての端末からログアウト」のあと、ほかの端末は最大5分、ログインしたままに見えます。この操作は `POST /api/account/signout-everywhere` で、そのユーザーのセッションをすべて消し、このブラウザーの Cookie も消します（Origin の確かめとログインの確かめは残っています）。
- **ユーザーの ID**：Better Auth の `user.id` はアカウント ID（`github:<GitHub のユーザー番号>`・`email:<UUID>`・`sid:<sub>`・`password:<UUID>`・`ffpf:<sub>`、開発用は `github:0`）そのもので、ワークスペースと記録の `owner_id` です。本物のメールアドレスを持つのは `email:` のユーザーだけで、ほかは `<アカウント ID>@users.invalid` を入れます（プロフィールから写しません）。メールによる自動のひも付けは使いません（`accountLinking` はオフ）。
- **GitHub**（`AUTH_GITHUB_ID`・`AUTH_GITHUB_SECRET` が揃っているとき）：`POST /api/auth/sign-in/social`（`provider: "github"`）で始まり、callback は `/api/auth/callback/github` です。scope は付けません。
- **メールアドレスとパスワード**（`RESEND_API_KEY`・`TYPLE_MAIL_FROM` が揃っているとき。v2.76.0 から）：下の節のとおりです。
- **開発用**（`POST /api/auth/sign-in/local`）：`github:0`。[development.md](development.md) の「開発用ログインで起動」の条件を満たすときだけ有効で、本番では 404 です（`src/server/localLogin.ts`）。

API（workspace など）は `auth.api.getSession` でログインを読みます（`src/server/account.ts` の `signedIn`）。`Authorization` ヘッダーは読みません。

- 注意：`COOKIE_CACHE_SECONDS`（テスト用。Cookie のキャッシュを1〜300秒に短くする。300 を超える値や整数でない値は無視）は本番では設定しません。
- Auth.js のときの表 `typle_session_revocations`（すべての端末からのログアウトの時刻）と `typle_sid_links`（Sparklingstadt ID のひも付け）は、v2.62.3 のマイグレーション `0044_drop_auth_js_tables` で消しました。ひも付けは `0043_import_auth_accounts` で `typle_auth_accounts` に取り込み済みです。

#### メールアドレスとパスワード

Better Auth の `emailAndPassword` と `emailVerification` を使い、足りない検査を `src/server/emailLogin.ts` のプラグインで足しています（設計は `docs/superpowers/specs/2026-12-23-email-password-login-design.md`）。

- **経路**：`POST /sign-up/email`・`POST /sign-in/email`・`POST /send-verification-email`・`POST /confirm-email`・`POST /request-password-reset`・`POST /reset-password`・`POST /change-password` だけです。
- **アドレス**：前後の空白を取り、小文字にそろえます。`.invalid` のアドレスは断ります（ほかのログインの仮のアドレスに、パスワードを付けさせないため）。
- **登録**：確認前のアカウントがあるアドレスにもう一度登録すると、前のアカウントを消して作り直します。前のパスワードとリンクは使えなくなります。
- **確認**：リンクは `/verified#token=…` を開き、ページが `POST /confirm-email`（`emailLogin.ts` の `confirmEmail`）を呼びます。リンクを開くだけでは、他人が決めたパスワードを有効にしかねないので、登録したブラウザー（署名した Cookie `better-auth.signup` に登録したユーザーの ID を持ちます）か、パスワードを入れた人だけを確認済みにして、ログインさせます。Better Auth の `GET /verify-email` は 404 です。
- **答え**：登録・再設定・送り直しの答えは、アドレスにアカウントがあってもなくても同じです。メールは答えのあとに送り、失敗はログだけに残します（アドレスもリンクも書きません）。
- **回数の制限**：DB の `typle_auth_limits` で数えます（`src/server/limits.ts` の `LIMITS`）。ログインの失敗はアドレスごとに15分5回・IP ごとに15分30回、登録は IP ごとに1時間5回、メールは IP ごとに1時間10回・アドレスごとに1時間3通・全体で UTC の1日80通です。
- **再設定**：トークンは `/reset-password#token=…` で渡します。確認のリンクと同じで、`#` より後ろはサーバーに送られないので、ログとアクセス解析に残りません。
- **パスワードの条件**：10〜128文字で、英字・数字・記号を各1文字以上です（`src/lib/emailLogin.ts` の `passwordProblem`）。登録・再設定・変更で、画面とサーバーの両方が確かめます。ログインでは確かめません。
- **変更**：`POST /change-password` は今のパスワードを求め、違えばログインの失敗として数えます。本文の値によらず、ほかのセッションをすべて消し、このブラウザーには新しいセッションを作ります（設計は `docs/superpowers/specs/2026-12-27-password-settings-design.md`）。
- **メール**：`src/server/mail.ts` が Resend に送ります（週次レポートは次の節）。文面は `src/messages/<言語>/mail.json` で、画面の言語（Cookie `NEXT_LOCALE`）に合わせます。

#### 週次レポートのメール

`vercel.json` の `crons` が毎日 22:00 UTC に `GET /api/weekly-report/send`（`Authorization: Bearer <CRON_SECRET>`）を呼び、終わった週のレポートをまだ受け取っていない人に送ります。

- **コード**：集計 `src/lib/weeklyReport.ts`、文面 `src/server/weeklyReportMail.ts`（文言は `src/messages/<言語>/weeklyReport.json`）、送信 `src/server/weeklyReportRun.ts`、設定と配信停止 `src/server/weeklyReportSettings.ts`。リスト名と単語は、すべてエスケープして HTML に入れます。
- **表 `typle_weekly_reports`**（マイグレーション `0045_weekly_reports`）：アカウントごとに1行で、オンかどうか・言語・時間帯・配信停止の値・済んだ週（月曜の日付）を持ちます。ユーザーを消すと一緒に消えます。行は、`src/components/WeeklyReportVisit.tsx` が画面から時間帯を届けたときに作ります。オフにした行は残すので、次に開いてもオンに戻りません。
- **二重に送らない**：送る前に、済んだ週を進めます（同時に2回動いても、進められるのは片方だけです）。Resend が断ったときは戻して、次の日にまた試します。時間切れなど、届いたかわからないときは戻しません。
- **送る数**：全体の1日80通に数え、その日の全部のメールが50通になったら止めます（`LIMITS.weeklyDaily`）。登録の確認と再設定のメールに、いつも30通を残すためです。残りは次の日に送ります。Resend の無料プランは1日100通・月3,000通までです。
- **配信停止**：メールの `List-Unsubscribe` は `/api/unsubscribe?token=…` で、メールソフトが POST します（RFC 8058）。本文のリンクは `/unsubscribe#token=…` で、開くだけでは止まらず、ボタンで止まります。値でできるのは、このメールを止めることだけです。
- **ログ**：失敗の種類だけを書き、アドレス・練習の内容・配信停止の値は書きません。関数のログに、送った数などは出ません（API の答えにあります）。

#### Sparklingstadt ID でのログイン（廃止）

Sparklingstadt ID（OpenID Connect、provider id `sid`）でのログインは v2.72.0 でなくしました（足したのは v2.58.0）。ひも付けのコマンド `npm run sid:link` と、ログアウトのあとにパスワードを聞くための Cookie `typle-sid-relogin` もなくしています。

- `/api/auth/callback/sid` は 404 で、`provider: "sid"` のログインは始まりません。環境変数 `AUTH_SID_ISSUER`・`AUTH_SID_ID`・`AUTH_SID_SECRET` は読みません。
- v2.71.4 までに Sparklingstadt ID でログインしたセッションは、ログインから30日で切れるまで使えます。
- GitHub のアカウントに Sparklingstadt ID をひも付けていたときは、GitHub でログインすれば同じデータを使えます。
- `sid:<sub>` のアカウントと、`password:<UUID>` にひも付けて使っていたアカウントは、セッションが切れたあとデータを開く方法がありません。DB の行（`typle_auth_accounts` の `sid` の行も）はそのまま残ります。

#### ID とパスワードのログイン（廃止）

ID とパスワードのログインは v2.59.0 でなくしました。登録・パスワードを忘れた・ID を忘れた・メールの確認とパスワードの再設定のリンク・設定の「アカウント」（メールの送り直しとパスワードの変更）の画面と、`/api/account/*` のうち `signout-everywhere` 以外の API、`password` のログイン、メール（Resend）の送信もなくしています。

- `/forgot-id`・`/verify-email` は 404（`/signup`・`/forgot-password`・`/reset-password` は v2.76.0 からメールアドレスのログインの画面です）、`/api/auth/callback/password` も 404 です。
- v2.58.0 までに ID とパスワードでログインしたセッション（アカウント ID が `password:` で始まる）は、ログインから30日で切れるまで使えます。
- そのアカウントのデータ（`typle_users` などの DB の行）はそのまま残りますが、開く方法はありません（v2.71.4 までは Sparklingstadt ID をひも付けて使えました）。
- 「Typleについて」の「メールアドレスの扱い」と、ホーム・トップページ・使い方の「GitHub または ID とパスワード」の説明は v2.60.1 で直しました。`npm run check:production` は、Better Auth のログインの開始（GitHub）と、メールアドレスのログインが登録のないアドレスを断ることと、Sparklingstadt ID の callback と Auth.js の経路が 404 であることを確かめます。

#### iPad・Mac のアプリ

v2.55.0 から、iPad・Mac のアプリは Typle にログインできません。`/api/auth/token`・`/api/auth/signin?client=…&code_challenge=…`・アプリのトークンをなくしたためです。v2.54.0 までに発行したトークンは、`/api/workspace` などでもう通りません。

画面は `src/lib/session.tsx` の `SessionProvider`・`useSession`・`signInWithGitHub`・`signInWithEmail`・`signUpWithEmail`・`signInLocal`・`signOut`・`signOutEverywhere` で Better Auth のクライアント（`createAuthClient`）を通して `/api/auth/*` を呼びます。ログイン状態は `/api/auth/get-session` の 200 の答えだけで決め、確認が失敗したとき（通信の失敗、200 以外の答え、読めない本文）は前の状態のままにします。最初の確認だけは 1・2・4 秒後にやり直し、すべて失敗したら未ログインとして扱います。`/api/*` はどれも Next.js の Route Handler が答えます。サーバーの失敗は Vercel の関数のログに出します。エラーを外のサービスに送ることはしません（Sentry は v2.53.0 でやめました）。

## 保存とアクセス制御

`typle_workspaces` テーブルにユーザーごとのJSONBスナップショットとrevisionを保持します。APIとログインは Next.js の Route Handler（`src/app/api`・`src/server`）が提供し、所有者はサーバーがログインセッションのアカウントID（`github:…`・`sid:…`）から決定します。APIは未認証アクセスを拒否し、書き込みでOrigin、アカウント一致、形式、最大1MiBのサイズを検証します。共有ランキングはありません。

次の段落は v2.0.0 より前の記録です（v2.0.0 でホームの「以前のデータを移行」をなくしました）。

旧形式のキーは `typle-r:word-lists:v1`、値は `{ version: 1, lists: [...] }` です。ホームの移行ボタンは現在のアカウントに追加し、同じ内容の再移行を重複させません。同名のリストは名前に移行番号を付けます。壊れた元データは変更しません。リスト削除はその記録も削除します。

## 関連リポジトリとの合わせ方

リポジトリの一覧は [README](../README.md) の「関連リポジトリ」にあります。

Web 版は `https://typle.sparklingstadt.com` の Next.js の Route Handler（`/api/*`）につながります。iPad・Mac 版は `https://typle-r-six.vercel.app` の `/api/workspace` などを呼びますが、**v2.55.0 からログインできません**（アプリのトークンと `/api/auth/token` をなくしたため。端末内の保存だけで使います。アプリ側の「ログイン」の表示を消すのは typle-ipad の別の作業です）。Vercel のドメインのページは、`vercel.json` で本番のドメインへ移します（`tests/domainRedirect.test.cjs`）。ほかのリポジトリは、このリポジトリのコードやデータの写しや対応する実装を持っています。ここを変えたら、合わせて直してください。

- 公式の単語リスト（`src/lib/packs`）：`commands/` の各 JSON が1リストです。並び順の原本は `commands/manifest.json` です。追加・削除時は JSON と manifest を更新して `npm run packs:generate` を実行すると、サーバーが読み込む `commands/index.ts` を生成します（v1.5.0 から。v2.46.11 までは Go のバックエンドの埋め込み用コピーも生成していました）。生成し忘れは単体テストで分かります。全リストの単語はスクリプトで約 1MB あるので、ブラウザーには全部を送りません（v2.66.1 から全ページのスクリプトに入れず、v2.66.3 からフォロー中のパックの分だけを読みます）。同じスクリプトが、単語なしの一覧 `summary.json`（各パックの名前・ラベル・リストごとの語数と先頭3語）と、パックごとにリストの JSON を `import()` する `loaders.ts` も生成します。ブラウザーのカタログは `officialCatalog.ts` で、一覧からカタログ・関心・はじめに・スターターの画面を描き、フォローするときと、フォロー中のパックがあるワークスペースを読むときに、そのパックの単語だけを読みます。単語を全部持つ `catalog.ts`（と、それを読む `index.ts`・`pages.ts`）はサーバー専用です。どのページも読むコード（`src/hooks/useWordLists.tsx`、`src/lib/storage/index.ts`・`cloud.ts`・`guestStore.ts`、`src/lib/welcome.ts`、`src/hooks/useOfficialPackStart.ts`）は `officialCatalog.ts` も静的には import せず、パックのあるワークスペースを読むときに `import()` します。ブラウザーのカタログがサーバーの全カタログと同じ結果を出すこと、どのページも読むコードがパックを読み込まないことは、単体テスト（`tests/officialCatalog.test.cjs`、`tests/guestWorkspace.test.cjs`）で確かめています。以前の `commands.json` 形式を使う他アプリには、`commands/manifest.json` の順に各 JSON を配列へまとめて渡してください。
- iPad 版と Mac 版：typle-ipad の `TypleCore/` は `src/lib` の規則の Swift 版で、`catalog.json` は公式の単語リストから作った写しです。公式の単語リストを変えたら、typle-ipad で `node scripts/catalog.cjs ../typle-r` を実行して作り直します。
- ログイン：v2.55.0 でアプリのログイン（`client=…`・トークン）をなくしました。アプリが必要とするなら、Better Auth の上で作り直します。
- アーカイブした typle-macos・typle-w・typle-a・typle-kotlin-backend は、このリポジトリを変えても直しません。
