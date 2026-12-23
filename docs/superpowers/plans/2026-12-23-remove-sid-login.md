# Sparklingstadt ID ログインの廃止 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Typle の OIDC ログイン（Sparklingstadt ID）をなくし、GitHub とデモのログインを残す。

**Architecture:** Better Auth の `genericOAuth` と `sidRelogin` のプラグイン、`sid` の経路、ボタン、`sid:link` を外す。DB と `sid:` のセッションの表示は変えない。

**Tech Stack:** Next.js 16、Better Auth 1.7.28、node:test、Playwright

**Spec:** `docs/superpowers/specs/2026-12-23-remove-sid-login-design.md`

## Global Constraints

- DB の行もマイグレーションも変えない。
- 翻訳は6言語（ja・en・fr・ru・zh-CN・zh-TW）すべてを同じキーで直す。`sidUser`・`signedInWithSid` は残す。
- バージョンは 2.72.0。

## Review Focus

- ひも付け済みの GitHub アカウント（`sid` の行が残る）が、GitHub のログインで同じデータを開ける。
- `AUTH_SID_*` が残ったままの環境で、`sid` のログインが始まらない。
- `sid:` のセッションが期限まで使える（メニューの表示名も）。
- 戻り先が外部の URL のログインを断る。

### Task 1: サーバーと確認スクリプト

**Files:** Modify `src/server/{betterAuth,authPaths,authUser,demoLogin}.ts`、`src/app/api/{auth/[...all],account/signout-everywhere}/route.ts`、`scripts/check-production.cjs`、`package.json`。Delete `src/server/sidLogin.ts`、`scripts/sid-link.cjs`、`tests/{sidLogin,sidLinks}.test.cjs`。Test `tests/{betterAuthProviders,betterAuth,authUser,checkProduction,domainRedirect}.test.cjs`

**Interfaces:** Produces `authResults(site, send)`（`idIssuer` の引数はなくなる）

- [x] テストを先に直す：`authPathAllowed('GET', '/api/auth/callback/sid')` は false、`accountIdFromEmail('sid:abc123@users.invalid')` は null、`AUTH_SID_*` があっても `provider: 'sid'` の開始は 404、`sid` の行がある GitHub アカウントにログインできる、本番チェックは `callback/sid` の 404 を確かめる
- [x] `node --test --test-isolation=none <上のテスト>` が失敗することを見る
- [x] 実装を外し、同じコマンドが通ることを見る
- [x] コミット

### Task 2: 画面と E2E

**Files:** Modify `src/app/signin/{page,signin-form}.tsx`、`src/lib/session.tsx`、`src/components/AccountBar.tsx`、`src/messages/*/{account,guide,home,landing}.json`、`playwright.config.ts`、`tests/e2e/{github-login,sessions,aria-snapshots}.spec.ts` と aria のスナップショット。Delete `src/lib/sidLogin.ts`、`tests/e2e/{sid-login.spec.ts,fakeSid.cjs}`

- [x] E2E を直す：ログイン画面のボタンは GitHub とデモだけ、`callbackURL`・`errorCallbackURL` が外部なら 403、`sid:` のセッションのメニューは「Sparklingstadt IDでログイン中」
- [x] 画面と文を直し、`signInWithSid`・`signInIntro` を全言語から消す
- [x] typecheck・lint・knip・unit・build・E2E を通し、コミット

### Task 3: ドキュメントとバージョン

**Files:** `README.md`、`.env.example`、`docs/{architecture,production,release-workflow,features}.md`、`api-docs/src/app/{auth,README}.md`、AWS の設計書、`package.json`・`package-lock.json`

- [x] 今の動きを書いた箇所を直し、廃止の節を足す。過去の記録（CHANGELOG・古い計画・マイグレーション）は変えない
- [x] `npm version 2.72.0 --no-git-tag-version`、残りの参照を grep、コミット、push、draft の PR
