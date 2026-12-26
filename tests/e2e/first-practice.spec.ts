import { test, expect, type Page } from '@playwright/test'
import { deleteWorkspace, newAccountId, origin, signIn } from './account'
import { failNextSave, guestWorkspace } from './guestData'

// The card with what to do next, on the result of the reader's very first practice.
const list = (id: string, fields: Record<string, unknown> = {}) =>
  ({ id, name: id, createdAt: '2026-12-01', records: [], words: [{ display: 'a', input: 'a', annotation: '' }], ...fields })
const seed = (page: Page, lists: unknown[]) => page.addInitScript(value => {
  if (!localStorage.getItem('typle-r:guest-workspace:v1')) localStorage.setItem('typle-r:guest-workspace:v1', value)
}, guestWorkspace(lists))
const input = (page: Page) => page.getByRole('textbox', { name: '表示された文字を入力', exact: true })
const result = (page: Page) => page.getByLabel('練習結果', { exact: true })
const card = (page: Page) => page.getByRole('navigation', { name: '次にできること' })
const hrefs = (page: Page) => card(page).getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')))

test('a guest sees the next steps after the first practice only', async ({ page }) => {
  await seed(page, [list('First')])
  await page.goto('/play')
  await input(page).pressSequentially('a')
  await expect(result(page)).toContainText('練習記録を保存しました。')
  await expect(card(page)).toBeVisible()
  expect(await hrefs(page)).toEqual(['/records', '/packs/catalog', '/create', '/signup'])
  // The button to the records gives way to the card's.
  await expect(result(page).locator('a[href="/records"]')).toHaveCount(1)
  // Enter still starts the list again.
  await expect(page.getByRole('button', { name: /^もう一度/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(input(page)).toBeFocused()
  await input(page).pressSequentially('a')
  await expect(result(page)).toContainText('練習記録を保存しました。')
  await expect(card(page)).toHaveCount(0)
  await expect(result(page).getByRole('link', { name: '記録を見る' })).toHaveAttribute('href', '/records')
})

test('a run saved on a retry shows the next steps', async ({ page }) => {
  await seed(page, [list('Retry')])
  await page.goto('/play')
  await failNextSave(page)
  await input(page).pressSequentially('a')
  await expect(result(page).getByRole('alert')).toContainText('記録を保存できませんでした。')
  await expect(card(page)).toHaveCount(0)
  await page.getByRole('button', { name: '記録の保存を再試行' }).click()
  await expect(result(page)).toContainText('練習記録を保存しました。')
  await expect(card(page)).toBeVisible()
})

test('records in another list keep the next steps away', async ({ page }) => {
  const record = { id: 'older', time: 5, date: '2026-12-01T00:00:00.000Z', mistakes: 0, accuracy: 100, wordCount: 1 }
  await seed(page, [list('new'), list('old', { records: [record] })])
  await page.goto('/play?list=new')
  await input(page).pressSequentially('a')
  await expect(result(page)).toContainText('このリストの最初の記録')
  await expect(result(page)).toContainText('練習記録を保存しました。')
  await expect(card(page)).toHaveCount(0)
})

test('the first Handwriting practice shows the next steps', async ({ page }) => {
  await seed(page, [list('hand', { writing: { language: 'en' }, words: [{ display: 'cat', input: 'cat', annotation: '' }] })])
  await page.goto('/play?list=hand')
  await page.getByRole('radio', { name: 'Handwriting', exact: true }).click()
  await page.getByRole('textbox', { name: 'ここに手書きで入力', exact: true }).fill('cat')
  await expect(result(page)).toContainText('練習記録を保存しました。')
  await expect(card(page)).toBeVisible()
})

test('a signed-in reader is not told to register', async ({ page, context }) => {
  const accountId = newAccountId()
  try {
    await signIn(context, accountId)
    const response = await page.request.put('/api/workspace', { headers: { Origin: origin }, data: { accountId, revision: 0, lists: [list('Cloud')] } })
    expect(response.status()).toBe(200)
    await page.goto('/play')
    await input(page).pressSequentially('a')
    await expect(result(page)).toContainText('練習記録を保存しました。')
    await expect(card(page)).toBeVisible()
    expect(await hrefs(page)).toEqual(['/records', '/packs/catalog', '/create'])
  } finally { await deleteWorkspace(accountId) }
})

// The practice card cuts off what is too wide, so the page never scrolls sideways: every line drawn is measured instead.
// French and Russian have the longest texts.
for (const locale of ['ja', 'fr', 'ru']) {
  test(`the next steps fit a phone (${locale})`, async ({ page, context }) => {
    await context.addCookies([{ name: 'NEXT_LOCALE', value: locale, url: origin }])
    await page.setViewportSize({ width: 390, height: 844 })
    await seed(page, [list('Phone')])
    await page.goto('/play')
    await expect(page.locator('html')).toHaveAttribute('lang', locale)
    await expect(page.locator('main input:focus, main textarea:focus')).toHaveCount(1)
    await page.keyboard.type('a')
    const steps = page.locator('main nav', { has: page.locator('a[href="/packs/catalog"]') })
    await expect(steps.getByRole('link')).toHaveCount(4)
    expect(await steps.evaluate(nav => {
      const range = document.createRange()
      range.selectNodeContents(nav)
      const box = nav.getBoundingClientRect()
      return box.right <= innerWidth && [...range.getClientRects()].every(line => line.left >= box.left - 1 && line.right <= box.right + 1)
    })).toBe(true)
  })
}
