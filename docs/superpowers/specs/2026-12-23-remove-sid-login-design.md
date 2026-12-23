# Sparklingstadt ID（OIDC）ログインの廃止 設計

## 目的

Typle の OIDC ログイン（Sparklingstadt ID、provider id `sid`）をなくす。残すログインは GitHub（OAuth）とデモアカウント、開発用のログイン。
[2026-11-22 の設計](2026-11-22-sparklingstadt-id-login-design.md) の「Sparklingstadt ID にそろえ、GitHub を後で外す」方針は取りやめる。

## 目標・目標でないこと

- 目標：画面・サーバー・コマンド・テスト・本番チェック・ドキュメントから Sparklingstadt ID のログインを外す。`/api/auth/callback/sid` は 404 になる。
- 目標：ログイン中の `sid:` のセッションは、FFPF ID の廃止のときと同じく、最長30日の期限まで使える。その間の表示名と「ログイン中」の文は残す。
- 目標でないこと：DB の行を消すこと、マイグレーション、データの移行。GitHub で開けない、残したいデータはないと所有者が確かめた（2026-12-23）。
- 失敗とみなすこと：GitHub のログインと、Sparklingstadt ID をひも付けていた GitHub のアカウントのデータが使えなくなること。

## 方法の候補（選んだのは A）

- **A. コードごと外し、DB の行は残す（採用）**。FFPF ID の廃止と同じやり方。
- B. 環境変数 `AUTH_SID_*` を消すだけにする。使わないコードが残り、`check-production.cjs` が `sid` の開始を確かめるので公開後の確認が失敗する。
- C. DB の `sid` の行も消す。元に戻せず、消す利点がない。

## 決めたこと（実装する側の判断）

- 新しいユーザーの ID として `sid:` を受け付けない（`accountIdFromEmail`）。
- 本番チェックは `sid` の開始の代わりに、`/api/auth/callback/sid` が 404 であることを確かめる。
- 戻り先の検査（`callbackURL`）の E2E は `sid` のテストにあるので、GitHub のログインのテストへ移す。
- バージョンは v2.72.0。

## 公開のあとに所有者がすること

1. Vercel の `AUTH_SID_ISSUER`・`AUTH_SID_ID`・`AUTH_SID_SECRET` を消す。公開の前に消すと、公開中の版の Sparklingstadt ID ログインが使えなくなるだけで、GitHub には影響しない。
2. ID サーバー（`sparklingstadt-id`）の `OIDC_CLIENTS` から `typle-r` を消す。
