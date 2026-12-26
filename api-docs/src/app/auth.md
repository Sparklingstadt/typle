# ログイン

ログインは Better Auth（v1.7.28。v2.62.1 から。それまでは Auth.js）で、GitHub（OAuth App）・メールアドレスとパスワード（v2.76.0 から）・共有のデモアカウントの3つです（開発用の `local` が手元だけにあります）。Sparklingstadt ID（OpenID Connect）のログインは v2.72.0 で、FFPF ID のログインは v2.54.0 で、iPad・Mac のアプリのログイン（`/api/auth/token`・アプリのトークン）は v2.55.0 で、ID とパスワードのログインは v2.59.0 でなくしました。ログイン後のリクエストの扱いは [認証](./README.md#認証) を見てください。

## Better Auth の経路（`/api/auth/*`）

`src/app/api/auth/[...all]/route.ts` が Better Auth の `auth` に渡します。次のパスだけが答えで、ほかの `/api/auth/*` は `404 notFound` です（Auth.js の `/api/auth/session`・`/api/auth/csrf`・`/api/auth/providers` も 404 です）。

| パス | 内容 |
|---|---|
| `GET /api/auth/get-session` | セッション。ログインしていなければ `null`、していれば `{ "session": { … }, "user": { "id": "github:123", "name": "…", "image": "https://…", … } }` |
| `POST /api/auth/sign-in/social` | ログインを始める。`Origin` が `AUTH_URL` のオリジンの JSON の POST で、本文は `{ "provider": "github", "callbackURL": "/home", "errorCallbackURL": "/signin" }`。答えは `{ "url": "<認可ページ>", "redirect": true }`（GitHub の認可ページ） |
| `GET /api/auth/callback/github` | ログインから戻る先（Auth.js のときと同じ URL） |
| `POST /api/auth/sign-up/email` | 登録。本文は `{ "name": "", "email": "…", "password": "…", "callbackURL": "/home" }`（`callbackURL` は確認のあとに戻るページ。`name` は使いません）。答えは、アドレスにアカウントがあってもなくても `{ "status": true }`。確認のメールを送る |
| `POST /api/auth/confirm-email` | 確認のリンク（`/verified#token=…`、24時間有効）のトークンでアドレスを確認し、ログインする。本文は `{ "token": "…", "password": "…" }`（`password` は省ける）。答えの `status` は、登録したブラウザーかパスワードが正しいとき `signedIn`、パスワードが要るとき `password`、確認済みのとき `confirmed`。違うパスワードは `401`、使えないトークンは `400`（`code` は `INVALID_TOKEN`） |
| `POST /api/auth/send-verification-email` | 確認のメールを送り直す。本文は `{ "email": "…", "callbackURL": "/home" }` |
| `POST /api/auth/sign-in/email` | ログイン。本文は `{ "email": "…", "password": "…" }`。違えば（失敗が続いて止めているときも）`401`、正しいが確認前なら `403`（`code` は `EMAIL_NOT_VERIFIED`） |
| `POST /api/auth/request-password-reset` | 再設定のリンク（30分有効、1回だけ）をメールで送る。本文は `{ "email": "…" }`。答えはアカウントの有無によらず `{ "status": true }` |
| `POST /api/auth/reset-password` | 新しいパスワードを設定し、すべてのセッションを消す。本文は `{ "token": "…", "newPassword": "…" }`。使えないトークンは `400`（`code` は `INVALID_TOKEN`）、条件に合わないパスワードは `400`（`code` は `WEAK_PASSWORD`） |
| `POST /api/auth/change-password` | ログイン中のアカウントのパスワードを変え、ほかのセッションをすべて消す（この端末には新しい Cookie を渡す）。本文は `{ "currentPassword": "…", "newPassword": "…" }`、答えは `{ "status": true }`。今のパスワードが違えば（失敗が続いて止めているときも）`400`（`code` は `INVALID_PASSWORD`）、条件に合わなければ `400`（`code` は `WEAK_PASSWORD`）、ログインしていなければ `401` |
| `POST /api/auth/sign-in/local` | 開発用のログイン（手元だけ。本番は 404） |
| `POST /api/auth/sign-out` | ログアウト（この端末のセッションを消す） |

- ログインの Cookie は `__Secure-better-auth.session_token`（`AUTH_URL` が HTTPS のとき。HTTP なら `better-auth.session_token`）、`HttpOnly`・`SameSite=Lax`・`Path=/` で、署名した値です。セッションは DB（`typle_auth_sessions`）にあり、**ログインから30日で切れ、延長しません**。Cookie に最大300秒（5分）キャッシュするので、「すべての端末からログアウト」のあと、ほかの端末は最大5分ログインしたままに見えます。
- メールアドレスの7つの経路は、`RESEND_API_KEY` と `TYPLE_MAIL_FROM` があるときだけ答えます（ないときは 404）。新しく決めるパスワードは10〜128文字で、英字・数字・記号をそれぞれ1文字以上含めます。形の違うアドレスと `.invalid` のアドレスは `400`、登録とメールの回数が多すぎれば `429` です。
- アカウント ID（ユーザーの `id`）は `github:<GitHub のユーザー番号>`・`email:<小文字の UUID>`・`password:<小文字の UUID>`（v2.58.0 までの ID とパスワードのアカウント）・`sid:<Sparklingstadt ID の sub>`（v2.71.4 までのログイン。30日で切れるまで使えます）・`ffpf:…`（取り込んだ古いアカウント）です。開発用のログインは `github:0` です。
- 「すべての端末からログアウト」で消されたセッションは、キャッシュの切れたあと `get-session` が `null` を返します。

## `POST /api/account/signout-everywhere`

このアカウントのそれまでのすべてのログインを無効にし、この端末の Cookie も消します。`Origin` が `AUTH_URL` のオリジンと同じときだけ受け付けます（違えば `403 forbiddenRequest`）。答えは `204`、無効にされたあとのセッションからは `401 loginRequired`、DB に書けなければ `503 databaseUnavailable` です。エラーは `{ "error": "<キー>" }` です。

::: warning
`POST /api/account/signout-everywhere` は、盗まれたセッションを期限前に止める唯一の方法です。v2.54.0 までの `POST /api/auth/signout?everywhere=1` と `Authorization: Bearer` のアプリのトークンは、v2.55.0 でなくしました。
:::

## 週次レポートのメール

v2.81.0 からです。どれも、`RESEND_API_KEY` と `TYPLE_MAIL_FROM` がなければ `404` です。

| メソッドとパス | 内容 |
|---|---|
| `GET /api/account/weekly-report` | `200 { "enabled": true }`。まだ何も保存していなければ `true` |
| `PUT /api/account/weekly-report` | 本文は `{ "timeZone": "Asia/Tokyo", "enabled": false }`。`enabled` を省くと、時間帯と画面の言語（Cookie `NEXT_LOCALE`）だけを保存し、オンかオフかは変えない（行がなければオンで作る）。答えは `GET` と同じ |
| `POST /api/unsubscribe?token=…` | メールの `List-Unsubscribe` の URL。`Origin` もログインも要らず、本文は読まない。止めたら空の `200`。知らない値でも `200`、形が違えば `400` |
| `GET /api/unsubscribe?token=…` | 何も変えずに `/unsubscribe#token=…` へ `303` で移す |
| `GET /api/weekly-report/send` | `Authorization: Bearer <CRON_SECRET>` が要る（違えば `401`）。答えは `200 { "sent": 1, "empty": 0, "failed": 0, "left": false }` で、送った数・練習がなかった数・失敗した数・次の日に残した人がいるか |

- `/api/account/weekly-report` は、メールアドレスのアカウント（`email:…`）だけが使えます。ほかのログインは `403 forbiddenRequest`、未ログインは `401 loginRequired` です。
- `PUT` は `Origin` が `AUTH_URL` のオリジンと同じで、`Content-Type` が JSON のときだけ受け付けます（違えば `403`）。余分な項目は `400` です。知らない時間帯は、`enabled` があれば保存済みの時間帯のまま受け付け（どのブラウザーでも止められるように）、なければ `400` です。

ID とパスワードのアカウントの API（`signup`・`verify`・`resend-verification`・`forgot-password`・`reset-password`・`forgot-id`・`change-password`・`me`）は v2.59.0 でなくしました（`404`）。

## 開発用のログイン

`local`（Credentials）は `github:0`（「ローカル練習用」）としてログインします。Vercel の外（手元）で、`LOCAL_DEVELOPMENT_LOGIN=1` かつ `AUTH_URL` がこの機械への `http`（またはそれと同じ `LOCAL_DEVELOPMENT_LAN_HOST` のプライベートIPv4）のときだけ有効で、本番では `/api/auth/providers` にも出ません。以前の `POST /api/auth/local` はなくしました。
