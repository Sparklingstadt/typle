# パスワードの変更と条件 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** 設定の `/password` でパスワードを変えられるようにし、新しいパスワードに英字・数字・記号を求める。

**Architecture:** 条件は `src/lib/emailLogin.ts` の `passwordProblem` 1か所に置き、画面とサーバーが使う。変更は Better Auth の `/change-password` を、`src/server/emailLogin.ts` の hook で検査して使う。

**Spec:** `docs/superpowers/specs/2026-12-27-password-settings-design.md`

## Global Constraints

- 文言は6言語（ja・en・fr・ru・zh-CN・zh-TW）。依存とマイグレーションは足さない。
- 10〜128文字、英字・数字・記号（`\p{P}`・`\p{S}`）を各1文字以上。

## Review Focus

- 前の条件で決めたパスワードでログインし、変更できる（Task 1・2 のテスト）。
- `revokeOtherSessions: false` を直接送られても、ほかの端末を残さない（Task 2）。
- 5回間違えたあとは、正しいパスワードでも変えられない（Task 2）。
- 空白やかなだけでは記号にならない（Task 1）。
- 画面を開いている間にログアウトされたら、ログインへ案内する（Task 3）。

### Task 1: パスワードの条件

**Files:** `src/lib/emailLogin.ts`・`src/server/emailLogin.ts`（登録と `/reset-password` の hook）・`src/app/signup/signup-form.tsx`・`src/app/reset-password/reset-password-form.tsx`・`src/messages/*/auth.json`・`tests/emailLogin.test.cjs`・`tests/e2e/email-login.spec.ts`

- [ ] `passwordProblem(password: string): boolean` のテスト（境界の長さ、どれか1種類がない、空白とかなは記号でない）を書き、失敗を見る
- [ ] 弱い `newPassword` の `/reset-password` が 400 で、同じトークンが使えるままのテストを書き、失敗を見る
- [ ] 実装し、文言のキー `passwordLength` を `passwordRule` にして条件を書く。テストを通してコミット

### Task 2: 変更の API

**Files:** `src/server/authPaths.ts`・`src/server/emailLogin.ts`・`src/server/betterAuth.ts`（レート制限の上限）・`tests/emailLogin.test.cjs`・`tests/betterAuthProviders.test.cjs`・`tests/e2e/removed.spec.ts`

**Produces:** `POST /api/auth/change-password`、本文 `{ currentPassword, newPassword }`。違うパスワードと停止中は 400 `INVALID_PASSWORD`、条件違反は 400 `WEAK_PASSWORD`、未ログインは 401

- [ ] 変更・ほかの端末のログアウト・回数の制限・条件違反・未ログイン・許可リストのテストを書き、失敗を見る
- [ ] 実装し、テストを通してコミット

### Task 3: 画面

**Files:** `src/app/password/page.tsx`・`src/app/password/password-form.tsx`・`src/lib/session.tsx`・`src/components/Sidebar/navigation.ts`・`src/components/SectionTabs.tsx`・`src/lib/pageMetadata.ts`・`src/messages/*/{nav,auth}.json`・`tests/e2e/email-login.spec.ts`

**Produces:** `changePassword(current: string, next: string): Promise<'done' | 'refused' | 'signedOut'>`

- [ ] E2E（タブから変更、ほかの端末のログアウト、GitHub と未ログインの表示）を書く
- [ ] 実装する

### Task 4: 文書と検証

- [ ] `docs/features.md`・`docs/architecture.md`・`api-docs/src/app/auth.md` を直し、v2.78.0 にする
- [ ] スナップショットを更新し、`npm run verify` を全部流す
