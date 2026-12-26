# 最初の練習のあとの案内カード Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 最初の1回の練習を保存し終えた結果画面に、「次にできること」のカードを出す。

**Architecture:** 出すかどうかは、全リストの記録から純粋な関数 `isFirstRecord` で決め、何も保存しない。カードは新しい部品 `NextSteps` にし、`PracticeResult` がボタンの列と「間違えた単語」の間に置く。リンクのカードの見た目は、ホームの `HelpCards` から `LinkCard` に取り出して両方で使う。

**Tech Stack:** Next.js（App Router）、React、next-intl、Tailwind CSS、node:test、Playwright

**Spec:** `docs/superpowers/specs/2026-12-27-first-practice-card-design.md`

## Global Constraints

- 出すのは、この回の記録が保存済み（`saveState === 'saved'`）で、全リストの記録の合計が1件のときだけ。
- 保存中・保存の失敗・おさらいの結果には出さない。閉じるボタンも、見た印の保存も作らない。
- 行き先は `/records`・`/packs/catalog`・`/create`。ゲストだけに `/signup` への1行を出す。
- カードが出ている間は、ボタンの列の「記録を見る」を出さない。
- フォーカスは「もう一度」のまま、Enter の動きも変えない。
- 文言は ja・en・fr・ru・zh-CN・zh-TW の6言語。コードのコメントは英語、コミットメッセージと docs は日本語。
- 途中のコミットに `(vX.Y.Z)` を付けない。コミットの最後に `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` を付ける。
- 画面のコードを書く前に `node_modules/next/dist/docs/` の関係するガイドを読む（AGENTS.md）。

## Review Focus

どれも Task 2 の E2E で確かめる。

1. 保存に失敗して再試行した最初の記録：失敗の間は出ず、保存できたら出る。
2. 別のリストに古い記録がある人が、初めてのリストを練習する：「このリストの最初の記録」でもカードは出ない。
3. カードが出た直後に Enter を押す：カードのリンクではなく「もう一度」が動き、次の結果にはカードが出ない。
4. Handwriting での最初の練習：タイピングと同じカードが出る。
5. 幅 390px のスマホ：カードも長い文言も横にはみ出さない。

## 準備（最初に1回）

worktree に `node_modules` がないので `npm ci` を実行する。`.env.local` はメインのチェックアウトのものを使う（中身は表示しない）。E2E と verify は Bash のサンドボックスの外で、ポート 3101 が空いているときに流す。

---

### Task 1: 最初の記録かどうかの判定

**Files:**
- Modify: `src/lib/records.ts`（`recentRecords` の近く）
- Test: `tests/records.test.cjs`

**Interfaces:**
- Produces: `isFirstRecord(lists: Pick<SavedWordList, 'records'>[], recordId: string | undefined, saved: boolean): boolean`

- [ ] **Step 1: 失敗するテストを書く**

```js
const { isFirstRecord } = require('../src/lib/records.ts')

test('the first record is the only one saved in any list', () => {
  const run = { id: 'run', time: 5, date: '2026-12-27T00:00:00.000Z', mistakes: 0, accuracy: 100 }
  const older = { ...run, id: 'older' }
  assert.equal(isFirstRecord([{ records: [run] }, { records: [] }], 'run', true), true)
  // Not saved yet, or the save failed.
  assert.equal(isFirstRecord([{ records: [run] }], 'run', false), false)
  assert.equal(isFirstRecord([{ records: [] }], 'run', true), false)
  // A second run of the list, and an older run of another list.
  assert.equal(isFirstRecord([{ records: [older, run] }], 'run', true), false)
  assert.equal(isFirstRecord([{ records: [run] }, { records: [older] }], 'run', true), false)
  // A review has no record of its own.
  assert.equal(isFirstRecord([{ records: [older] }], undefined, true), false)
})
```

- [ ] **Step 2: 落ちることを確かめる**

Run: `node --test tests/records.test.cjs`
Expected: FAIL（`isFirstRecord is not a function`）

- [ ] **Step 3: `isFirstRecord` を `src/lib/records.ts` に書く**

`saved` で、全リストの記録がちょうど1件あり、その `id` が `recordId` と同じときだけ `true`。

- [ ] **Step 4: 通ることを確かめる**

Run: `node --test tests/records.test.cjs`
Expected: PASS

- [ ] **Step 5: コミット**：「最初の記録かどうかの判定を足す」

---

### Task 2: カードを結果画面に出す

**Files:**
- Create: `src/components/ui/link-card.tsx`、`src/components/Practice/NextSteps.tsx`、`tests/e2e/first-practice.spec.ts`
- Modify: `src/components/Home/HelpCards.tsx`、`src/components/Practice/PracticeResult.tsx`、`src/components/Practice/WritingPractice.tsx`、`src/components/Practice/PracticeScreen.tsx`、`src/app/(workspace)/play/page.tsx`、`src/messages/{ja,en,fr,ru,zh-CN,zh-TW}/practice.json`
- Modify: `tests/e2e/aria-snapshots.spec.ts`、`tests/e2e/screenshots.spec.ts-snapshots/`、`docs/features.md`、`package.json`・`package-lock.json`

**Interfaces:**
- Consumes: Task 1 の `isFirstRecord`。`eslint.config.mjs` が画面から `src/lib/storage` の import を止めるので、ゲストかどうかは `GUEST_ACCOUNT_ID` では見ない。`PracticeScreen` に `guest: boolean` を足し、`play/page.tsx` が `useWordLists()` の `storage !== 'account'` を渡す。
- Produces:
  - `LinkCard({ href, icon, title, text }: { href: string; icon: LucideIcon; title: string; text: string })`
  - `NextSteps({ guest }: { guest: boolean })`
  - `PracticeResult` と `WritingPractice` に足す props：`allLists: SavedWordList[]`、`guest: boolean`

- [ ] **Step 1: 失敗する E2E を `tests/e2e/first-practice.spec.ts` に書く**

データは `guestWorkspace`（`guestData.ts`）で置く。カードは `page.getByRole('navigation', { name: '次にできること' })`（以下 `card`）で探す。

| テスト | 確かめること |
|---|---|
| `a guest sees the next steps after the first practice only` | 最初の練習のあと `card` のリンクが順に `/records`・`/packs/catalog`・`/create`・`/signup`。結果の中の `/records` へのリンクは1つだけ。「もう一度」にフォーカスがある。Enter で練習が始まり直し、2回目を保存したあと `card` は0件 |
| `a run saved on a retry shows the next steps` | `practice.spec.ts` の `failNextSave` と同じ方法で1回失敗させる。`alert` が出ている間 `card` は0件、「記録の保存を再試行」のあと表示 |
| `records in another list keep the next steps away` | 別のリストに記録1件を置き、記録のないリストを練習する。「このリストの最初の記録」が出て `card` は0件 |
| `the first Handwriting practice shows the next steps` | `writing.spec.ts` の `startWriting` と同じ始め方で終え、`card` が見える |
| `a signed-in reader is not told to register` | `account.ts` の `signIn` と新しいアカウントで最初の練習を終える。`card` のリンクは3つで、`/signup` はない。最後に `deleteWorkspace` |
| `the next steps fit a phone` | 390×844 で `card` が見え、`document.documentElement.scrollWidth <= innerWidth` が `true` |

`failNextSave` と `startWriting` は、2つの spec で使うなら共通のファイルに移す（写さない）。

- [ ] **Step 2: 落ちることを確かめる**

Run: `npx playwright test tests/e2e/first-practice.spec.ts`
Expected: `records in another list…` のほかは FAIL（`card` が見つからない）

- [ ] **Step 3: 文言を6つの `practice.json` の `result.next` に足す**

| キー | ja | en | fr |
|---|---|---|---|
| `title` | 次にできること | What to do next | Et maintenant ? |
| `records.title` | 記録を見る | View history | Voir l’historique |
| `records.text` | いまの結果はもう記録に残っています | The result you just got is already saved | Le résultat que vous venez d’obtenir est déjà enregistré |
| `catalog.title` | 公式パックを増やす | Add official packs | Ajouter des packs officiels |
| `catalog.text` | ほかの言語や分野のパックを探せます | Find packs for other languages and topics | Trouvez des packs pour d’autres langues et domaines |
| `create.title` | 自分の単語で作る | Use your own words | Utiliser vos propres mots |
| `create.text` | 覚えたい単語をリストにして練習できます | Make a list of the words you want to learn and practice it | Créez une liste des mots à retenir et entraînez-vous |
| `guest` | 記録はこのブラウザーだけに保存されています。`<signup>`新規登録`</signup>`してデータを取り込むと、別の端末でも見られます。 | Your records are saved only in this browser. `<signup>`Create an account`</signup>` and add your data to it to see them on other devices. | Vos résultats sont enregistrés uniquement dans ce navigateur. `<signup>`Créez un compte`</signup>` et ajoutez-y vos données pour les voir sur d’autres appareils. |

| キー | ru | zh-CN | zh-TW |
|---|---|---|---|
| `title` | Что дальше | 接下来可以做什么 | 接下來可以做什麼 |
| `records.title` | Открыть историю | 查看记录 | 查看紀錄 |
| `records.text` | Этот результат уже сохранён | 刚才的结果已经保存 | 剛才的結果已經儲存 |
| `catalog.title` | Добавить официальные наборы | 添加官方包 | 新增官方包 |
| `catalog.text` | Найдите наборы по другим языкам и темам | 查找其他语言和领域的包 | 尋找其他語言和領域的包 |
| `create.title` | Свои слова | 用自己的单词 | 用自己的單字 |
| `create.text` | Составьте список слов, которые хотите выучить, и тренируйтесь | 把想记住的单词做成列表来练习 | 把想記住的單字做成清單來練習 |
| `guest` | Результаты хранятся только в этом браузере. `<signup>`Зарегистрируйтесь`</signup>` и добавьте данные в аккаунт, чтобы видеть их на других устройствах. | 记录只保存在此浏览器中。`<signup>`注册新账号`</signup>`并导入数据后，也可以在其他设备上查看。 | 紀錄只儲存在此瀏覽器中。`<signup>`註冊新帳號`</signup>`並匯入資料後，也可以在其他裝置上查看。 |

表のバッククォートはタグの表示用で、JSON には入れない。

- [ ] **Step 4: `LinkCard` を取り出し、`HelpCards` を置き換える**

`HelpCards` のリンク1枚分のマークアップとクラスをそのまま移す。ホームの見た目は変えない。

- [ ] **Step 5: `NextSteps` を書く**

`<nav aria-labelledby>` に見出し（`h3`）と `LinkCard` 3枚。結果のカードは狭いので、幅によらず縦1列に並べる。アイコンは `History`・`Library`・`PenLine`。`guest` のときだけ、下に `t.rich('guest', { signup })` を小さい字で出す。

- [ ] **Step 6: `PracticeResult` に入れ、props を通す**

`const first = !review && isFirstRecord(allLists, record?.id, saveState === 'saved')`。`first` のとき、ボタンの列の「記録を見る」を外し、`MissedWords` の前に `NextSteps` を置く。`PracticeScreen` は `allLists={wordLists}` と `guest` を、`PracticeResult` と `WritingPractice` の両方に渡す。

- [ ] **Step 7: 通ることを確かめる**

Run: `npm run typecheck && npm run lint && npm run knip && npm test && npx playwright test tests/e2e/first-practice.spec.ts`
Expected: すべて PASS

- [ ] **Step 8: 今あるスナップショットを直す**

`aria-snapshots.spec.ts` の練習結果で、`link "記録を見る"` を外し、`link "X でシェア"` のあとにカードの `navigation` を足す。`npx playwright test tests/e2e/screenshots.spec.ts --update-snapshots` で撮り直し、`git status` で変わった画像をすべて開いて見る。変わってよいのは、最初の1回の結果の画像（`result`・`result-dark`・`phone-result` と、ほかのモードや言語の結果）だけ。ホームの画像が変わったら Step 4 を直す。

- [ ] **Step 9: 説明と版**

`docs/features.md` の「結果画面の間違えた単語」の前に「最初の練習のあとの案内」の節を足し、出す条件・行き先・ゲストの行・保存しないことを書く。`git tag` と GitHub Releases と開いている PR で空きを確かめ、次のマイナー版（いまなら 2.79.0）に `npm version <版> --no-git-tag-version` で上げる。

- [ ] **Step 10: 全体を確かめる**

Run: `npm run verify`（サンドボックスの外）
Expected: 最後まで成功する。play・practice・writing・recall の E2E も含む。

- [ ] **Step 11: コミット**：「最初の練習のあとに、次にできることを結果画面に出す」

PR は作った内容をユーザーに見せてから出す。マージすると本番に公開されるので、必ず先に確認を取る。
