import { randomBytes } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'
import { deleteWorkspace, newAccountId, origin, signIn, withDatabase } from './account'

// The weekly report mail as its reader meets it: on after signing up, turned off in the settings or by the mail's link,
// and nowhere to be seen for an account without an address.

const PASSWORD = 'first password 1!'
let tag = ''
let email = ''
let headers: Record<string, string> = {}
test.use({ timezoneId: 'America/New_York' })
test.beforeEach(async ({ context }) => {
  tag = `e2e${randomBytes(8).toString('hex')}`
  email = `${tag}@example.test`
  headers = { 'x-forwarded-for': `ip-${tag}` }
  await context.setExtraHTTPHeaders(headers)
})
test.afterEach(() => withDatabase(async pool => {
  await pool.query('DELETE FROM typle_auth_users WHERE email = $1', [email])
  await pool.query('DELETE FROM typle_auth_limits WHERE strpos(key, $1) > 0', [tag])
}))

type Row = { enabled: boolean, locale: string, time_zone: string, stop_token: string }
const setting = () => withDatabase(async pool => (await pool.query<Row>(`SELECT r.enabled, r.locale, r.time_zone, r.stop_token
  FROM typle_weekly_reports r JOIN typle_auth_users u ON u.id = r.owner_id WHERE u.email = $1`, [email])).rows[0] ?? null)
const reportSwitch = (page: Page) => page.getByRole('switch', { name: /週次レポートを受け取る/ })

/** Signs up on the screens and opens the mailed link, which signs in. */
async function signUp(page: Page) {
  await page.goto('/signup')
  await expect(page.getByText('登録すると、練習のまとめが毎週メールで届きます。設定でいつでも止められます。')).toBeVisible()
  await page.getByLabel('メールアドレス', { exact: true }).fill(email)
  await page.getByLabel('パスワード', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: '登録する', exact: true }).click()
  let link = ''
  await expect.poll(async () => {
    const mails = await (await fetch(`http://127.0.0.1:3198/emails?to=${encodeURIComponent(email)}`)).json() as { text: string }[]
    return link = mails[0]?.text.match(/http\S+/)?.[0] ?? ''
  }).not.toBe('')
  await page.goto(link)
  await expect(page.getByRole('button', { name: 'アカウントメニュー', exact: true })).toBeVisible()
}

test('signing up turns the report on, and turned off in the settings it stays off, in another browser too', async ({ page, browser }) => {
  await signUp(page)
  await expect.poll(setting).toMatchObject({ enabled: true, locale: 'ja', time_zone: 'America/New_York' })

  await page.goto('/settings/general')
  await expect(page.getByRole('heading', { name: '週次レポート', exact: true })).toBeVisible()
  await expect(reportSwitch(page)).toBeChecked()
  await reportSwitch(page).click()
  await expect(reportSwitch(page)).not.toBeChecked()
  await expect.poll(async () => (await setting())?.enabled).toBe(false)
  await page.reload()
  await expect(reportSwitch(page)).not.toBeChecked()

  const other = await browser.newContext({ baseURL: origin, extraHTTPHeaders: headers, timezoneId: 'Asia/Tokyo' })
  const second = await other.newPage()
  await second.goto('/signin?returnTo=%2Fsettings%2Fgeneral')
  await second.getByLabel('メールアドレス', { exact: true }).fill(email)
  await second.getByLabel('パスワード', { exact: true }).fill(PASSWORD)
  await second.getByRole('main').getByRole('button', { name: 'ログイン', exact: true }).click()
  await expect(reportSwitch(second)).not.toBeChecked()
  // The visit was told (the new time zone is there), and left the report off.
  await expect.poll(setting).toMatchObject({ enabled: false, time_zone: 'Asia/Tokyo' })
  await other.close()
})

test('a change that is not saved goes back and says so', async ({ page }) => {
  await signUp(page)
  await expect.poll(setting).not.toBeNull()
  await page.goto('/settings/general')
  await expect(reportSwitch(page)).toBeChecked()
  await page.route('**/api/account/weekly-report', route => route.request().method() === 'PUT' ? route.fulfill({ status: 503, json: { error: 'databaseUnavailable' } }) : route.continue())
  await reportSwitch(page).click()
  await expect(page.getByRole('alert').filter({ hasText: '保存できませんでした' })).toBeVisible()
  await expect(reportSwitch(page)).toBeChecked()
})

test('the link of the mail stops it with a button, without a login', async ({ page, browser }) => {
  await signUp(page)
  await expect.poll(setting).not.toBeNull()
  const token = (await setting())!.stop_token
  const other = await browser.newContext({ baseURL: origin, extraHTTPHeaders: headers })
  const second = await other.newPage()
  await second.goto(`/unsubscribe#token=${token}`)
  await expect(second.getByRole('heading', { level: 1, name: '週次レポートの配信停止' })).toBeVisible()
  await expect(second).toHaveURL(/\/unsubscribe$/)
  expect((await setting())?.enabled).toBe(true)
  await second.getByRole('button', { name: '配信を止める', exact: true }).click()
  await expect(second.getByText('配信を止めました。設定からいつでも再開できます。')).toBeVisible()
  expect((await setting())?.enabled).toBe(false)
  await second.goto('/home')
  await second.goto('/unsubscribe#token=broken')
  await second.getByRole('button', { name: '配信を止める', exact: true }).click()
  await expect(second.getByRole('alert').filter({ hasText: 'リンクが正しくありません。' })).toBeVisible()
  await other.close()
})

test('an account without an address is neither asked nor shown the setting', async ({ page, context }) => {
  const accountId = newAccountId()
  const asked: string[] = []
  page.on('request', request => { if (request.url().includes('/weekly-report')) asked.push(request.url()) })
  await signIn(context, accountId)
  try {
    await page.goto('/settings/general')
    await expect(page.getByRole('heading', { name: 'ログイン中の端末', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: '週次レポート', exact: true })).toHaveCount(0)
    expect(asked).toEqual([])
  } finally { await deleteWorkspace(accountId) }
})

test('the daily run is for the cron only', async ({ request }) => {
  expect((await request.get('/api/weekly-report/send')).status()).toBe(401)
})
