import { test, expect, type Page } from '@playwright/test'
import { deleteWorkspace, newAccountId, signIn, withDatabase } from './account'

const key = 'typle-r:guest-workspace:v1'
const createdAt = '2026-12-01T00:00:00.000Z'
const guest = JSON.stringify({
  version: 1, accountId: 'guest:local', revision: 1, interests: ['language', 'language/en'],
  packs: [{ id: 'guest-pack', name: 'Guest pack', createdAt }],
  lists: [{ id: 'guest-list', packId: 'guest-pack', name: 'Guest list', createdAt, words: [{ display: 'a', input: 'a', annotation: '' }],
    records: [{ id: 'guest-run', time: 5, date: createdAt, mistakes: 0, accuracy: 100, wordCount: 1 }] }],
  devices: [{ id: 'guest-device', name: 'Guest Mac', layout: '' }],
})
const seed = (page: Page) => page.addInitScript(([name, value]) => localStorage.setItem(name, value), [key, guest])
const offer = (page: Page) => page.getByRole('region', { name: 'ログイン前のデータをアカウントに取り込めます' })

test('a first login adds the browser data to the account, once, and leaves the browser data', async ({ page, context }) => {
  const account = newAccountId()
  try {
    await seed(page)
    await signIn(context, account)
    await page.goto('/home')
    // A new account is sent to the tour, where the offer shows as well.
    await expect(page).toHaveURL(/\/welcome$/)
    await expect(offer(page)).toContainText('パック1件・練習記録1件・端末1台')
    await offer(page).getByRole('button', { name: 'アカウントに取り込む' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'アカウントに取り込みました' })).toBeVisible()
    await expect(page).toHaveURL(/\/home$/)
    await page.goto('/records')
    await expect(page.getByRole('listitem').filter({ hasText: 'Guest list' })).toHaveCount(1)
    await expect(offer(page)).toHaveCount(0)
    await page.goto('/settings/devices')
    await expect(page.getByRole('heading', { name: 'Guest Mac', exact: true })).toBeVisible()
    await withDatabase(async pool => {
      expect((await pool.query('SELECT record_id FROM typle_records WHERE owner_id = $1', [account])).rows).toEqual([{ record_id: 'guest-run' }])
    })
    expect(await page.evaluate(name => localStorage.getItem(name), key)).toBe(guest)
    await page.goto('/settings/general')
    await expect(page.getByRole('button', { name: 'すべての端末からログアウト' })).toBeVisible()
    await expect(offer(page)).toHaveCount(0)
  } finally { await deleteWorkspace(account) }
})

test('「あとで」 puts the offer away except on the settings page, and it fits a phone', async ({ page, context }) => {
  const account = newAccountId()
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await seed(page)
    await signIn(context, account)
    await page.goto('/edit')
    await expect(offer(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await offer(page).getByRole('button', { name: 'あとで' }).click()
    await expect(offer(page)).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('heading', { name: '単語パック', level: 1 })).toBeVisible()
    await expect(offer(page)).toHaveCount(0)
    await page.goto('/settings/general')
    await expect(offer(page)).toBeVisible()
    await expect(offer(page).getByRole('button', { name: 'あとで' })).toHaveCount(0)
  } finally { await deleteWorkspace(account) }
})

test('a failed import says so, saves nothing and can be tried again', async ({ page, context }) => {
  const account = newAccountId()
  try {
    await seed(page)
    await signIn(context, account)
    await page.goto('/settings/general')
    await page.route('**/api/workspace', route => route.request().method() === 'PUT' ? route.fulfill({ status: 503, json: { error: 'workspaceSaveFailed' } }) : route.fallback())
    await offer(page).getByRole('button', { name: 'アカウントに取り込む' }).click()
    await expect(offer(page).getByRole('alert')).toBeVisible()
    await page.unroute('**/api/workspace')
    await offer(page).getByRole('button', { name: 'アカウントに取り込む' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'アカウントに取り込みました' })).toBeVisible()
  } finally { await deleteWorkspace(account) }
})

test('the offer is not made without a login, or to the shared demo account', async ({ page, context }) => {
  await seed(page)
  await page.goto('/settings/general')
  await expect(page.getByRole('button', { name: 'ログイン' }).or(page.getByRole('link', { name: 'ログイン' })).first()).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
  await signIn(context, 'demo:shared', 'デモアカウント')
  await page.goto('/settings/general')
  await expect(page.getByText('デモアカウントは見学に来た方みんなで使っているため')).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
})
