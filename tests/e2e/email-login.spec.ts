import { randomBytes } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'
import { origin, withDatabase } from './account'

// The email login through the real screens: signing up, the mailed links, signing in and a forgotten password. The mails
// go to the fake Resend (tests/e2e/fakeResend.cjs).

const PASSWORD = 'first password 1!'
const NEW_PASSWORD = 'second password 2!'

let tag = ''
let email = ''
let headers: Record<string, string> = {}
test.beforeEach(async ({ context }) => {
  tag = `e2e${randomBytes(8).toString('hex')}`
  email = `${tag}@example.test`
  // A client address of this test's own, so that the limits per IP of other tests and runs do not apply.
  headers = { 'x-forwarded-for': `ip-${tag}` }
  await context.setExtraHTTPHeaders(headers)
})
test.afterEach(() => withDatabase(async pool => {
  const { rows } = await pool.query<{ id: string }>('DELETE FROM typle_auth_users WHERE email = $1 RETURNING id', [email])
  const owners = rows.map(row => row.id)
  await pool.query('DELETE FROM typle_records WHERE owner_id = ANY($1)', [owners])
  await pool.query('DELETE FROM typle_workspaces WHERE owner_id = ANY($1)', [owners])
  await pool.query('DELETE FROM typle_auth_limits WHERE strpos(key, $1) > 0', [tag])
}))

/** The links of the mails sent to this test's address, oldest first, once there are count of them. */
async function links(count: number): Promise<string[]> {
  let found: string[] = []
  await expect.poll(async () => {
    const mails = await (await fetch(`http://127.0.0.1:3198/emails?to=${encodeURIComponent(email)}`)).json() as { text: string }[]
    found = mails.map(mail => mail.text.match(/http\S+/)?.[0] ?? '')
    return found.length
  }).toBe(count)
  return found
}

const accountMenu = (page: Page) => page.getByRole('button', { name: 'アカウントメニュー', exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })

async function signUp(page: Page, returnTo = '/home') {
  await page.goto(`/signup?returnTo=${encodeURIComponent(returnTo)}`)
  await field(page, 'メールアドレス').fill(email)
  await field(page, 'パスワード').fill(PASSWORD)
  await page.getByRole('button', { name: '登録する', exact: true }).click()
  await expect(page.getByText(`${email} にメールを送りました。`)).toBeVisible()
}

async function signIn(page: Page, password: string, address = email) {
  await page.goto('/signin?returnTo=%2Fedit')
  await field(page, 'メールアドレス').fill(address)
  await field(page, 'パスワード').fill(password)
  await page.getByRole('main').getByRole('button', { name: 'ログイン', exact: true }).click()
}

test('signing up, opening the link, and signing in again finds the same lists', async ({ page }) => {
  // From the sign-in page, whose links keep the page to come back to, with every sign a query may hold.
  await page.goto(`/signin?returnTo=${encodeURIComponent("/edit?q=a'(b)*!~")}`)
  await page.getByRole('link', { name: '新規登録', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: '新規登録' })).toBeVisible()
  await field(page, 'メールアドレス').fill(`  ${email.toUpperCase()} `)
  await field(page, 'パスワード').fill('short')
  await page.getByRole('button', { name: '登録する', exact: true }).click()
  await expect(field(page, 'パスワード')).toHaveAccessibleDescription(/パスワードは10〜128文字で、英字・数字・記号をそれぞれ1文字以上入れてください。/)
  // Long enough, but without a symbol.
  await field(page, 'パスワード').fill('password 1234')
  await page.getByRole('button', { name: '登録する', exact: true }).click()
  await expect(field(page, 'パスワード')).toHaveAttribute('aria-invalid', 'true')
  await field(page, 'パスワード').fill(PASSWORD)
  await page.getByRole('button', { name: '登録する', exact: true }).click()
  await expect(page.getByText(`${email} にメールを送りました。`)).toBeVisible()

  await page.goto((await links(1))[0])
  await expect(page.getByText('メールアドレスを確認し、ログインしました。')).toBeVisible()
  await page.getByRole('link', { name: '続ける', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/edit' && url.searchParams.get('q') === "a'(b)*!~")

  await expect(accountMenu(page)).toHaveAttribute('title', tag)
  await accountMenu(page).click()
  await expect(page.getByText('メールアドレスでログイン中')).toBeVisible()
  const { user } = await (await page.request.get('/api/auth/get-session')).json() as { user: { id: string } }
  const saved = await page.request.put('/api/workspace', { headers: { Origin: origin }, data: { accountId: user.id, revision: 0,
    lists: [{ id: 'mine', name: '自分のリスト', createdAt: '2026-12-01', words: [{ display: 'a', input: 'a', annotation: '' }], records: [] }] } })
  expect(saved.status()).toBe(200)
  await page.getByRole('menuitem', { name: 'ログアウト', exact: true }).click()
  await expect(page.getByRole('link', { name: 'ログイン', exact: true })).toBeVisible()

  await signIn(page, PASSWORD, email.toUpperCase())
  await expect(page).toHaveURL(/\/edit$/)
  await expect(accountMenu(page)).toBeVisible()
  const { lists } = await (await page.request.get('/api/workspace')).json() as { lists: { name: string }[] }
  expect(lists.map(list => list.name)).toEqual(['自分のリスト'])
})

test('in another browser the link asks for the password; opened again it leads to the sign-in, and a broken one says so', async ({ page, browser }) => {
  await signUp(page)
  const [link] = await links(1)
  // Such as a phone's, or that of a mail scanner, which gets no further than this page.
  const other = await browser.newContext({ baseURL: origin, extraHTTPHeaders: headers })
  const second = await other.newPage()
  await second.goto(link)
  await field(second, 'パスワード').fill(NEW_PASSWORD)
  await second.getByRole('button', { name: '確認する', exact: true }).click()
  await expect(second.getByRole('alert').filter({ hasText: 'パスワードが違うか' })).toBeVisible()
  await field(second, 'パスワード').fill(PASSWORD)
  await second.getByRole('button', { name: '確認する', exact: true }).click()
  await expect(second.getByText('メールアドレスを確認し、ログインしました。')).toBeVisible()
  await expect(accountMenu(second)).toBeVisible()
  await other.close()

  await page.goto(link)
  await expect(page.getByText('メールアドレスは確認済みです。ログインしてください。')).toBeVisible()
  await page.getByRole('link', { name: 'ログイン画面へ', exact: true }).click()
  await expect(page).toHaveURL(/\/signin$/)

  await page.goto('/home')
  await page.goto(link.replace(/token=.+/, 'token=broken'))
  await expect(page.getByRole('alert').filter({ hasText: 'このリンクは使えません。' })).toBeVisible()
})

test('a forgotten password is set anew with the link, which ends the other sessions', async ({ page, browser }) => {
  await signUp(page)
  await page.goto((await links(1))[0])
  await expect(accountMenu(page)).toBeVisible()

  const other = await browser.newContext({ baseURL: origin, extraHTTPHeaders: headers })
  const second = await other.newPage()
  await second.goto('/signin')
  await second.getByRole('link', { name: 'パスワードを忘れた', exact: true }).click()
  await expect(second.getByRole('heading', { level: 1, name: 'パスワードを忘れた' })).toBeVisible()
  await field(second, 'メールアドレス').fill(email)
  await second.getByRole('button', { name: 'リンクを送る', exact: true }).click()
  await expect(second.getByText(`${email} が登録されていれば`)).toBeVisible()
  const link = (await links(2))[1]
  await second.goto(link)
  // The token leaves the address bar once the page has read it.
  await expect(second).toHaveURL(/\/reset-password$/)
  await field(second, '新しいパスワード').fill(NEW_PASSWORD)
  await second.getByRole('button', { name: '設定する', exact: true }).click()
  await expect(second.getByText('パスワードを設定しました。')).toBeVisible()

  // The first browser is signed out once its cookie cache (3 s here) has ended.
  await expect.poll(async () => (await page.request.get('/api/auth/get-session')).json()).toBeNull()

  await signIn(second, PASSWORD)
  await expect(second.getByRole('alert').filter({ hasText: 'メールアドレスかパスワードが違うか' })).toBeVisible()
  await signIn(second, NEW_PASSWORD)
  await expect(accountMenu(second)).toBeVisible()

  // The link works once.
  await second.goto('/home')
  await second.goto(link)
  await field(second, '新しいパスワード').fill(PASSWORD)
  await second.getByRole('button', { name: '設定する', exact: true }).click()
  await expect(second.getByRole('alert').filter({ hasText: 'このリンクは使えません。' })).toBeVisible()
  await other.close()
})

test('the settings change the password, which ends the other sessions but not this one', async ({ page, browser }) => {
  await signUp(page)
  await page.goto((await links(1))[0])
  await expect(accountMenu(page)).toBeVisible()
  const other = await browser.newContext({ baseURL: origin, extraHTTPHeaders: headers })
  const second = await other.newPage()
  await signIn(second, PASSWORD)
  await expect(accountMenu(second)).toBeVisible()

  await page.goto('/settings/general')
  const tabs = page.getByRole('main').getByRole('navigation', { name: '設定' })
  await tabs.getByRole('link', { name: 'パスワード', exact: true }).click()
  await expect(page).toHaveURL(/\/settings\/password$/)
  await expect(page.getByRole('heading', { level: 1, name: 'パスワード' })).toBeVisible()
  await expect(tabs.getByRole('link', { name: 'パスワード', exact: true })).toHaveAttribute('aria-current', 'page')
  const submit = page.getByRole('button', { name: '変更する', exact: true })
  await field(page, '新しいパスワード').fill('password 1234')
  await submit.click()
  await expect(field(page, '今のパスワード')).toHaveAccessibleDescription('今のパスワードを入力してください。')
  await expect(field(page, '新しいパスワード')).toHaveAccessibleDescription(/英字・数字・記号をそれぞれ1文字以上入れてください。/)
  await field(page, '今のパスワード').fill('wrong password 1!')
  await field(page, '新しいパスワード').fill(NEW_PASSWORD)
  await submit.click()
  await expect(page.getByRole('alert').filter({ hasText: '今のパスワードが違うか' })).toBeVisible()
  await field(page, '今のパスワード').fill(PASSWORD)
  await submit.click()
  await expect(page.getByText('パスワードを変更しました。')).toBeVisible()
  await expect(field(page, '新しいパスワード')).toHaveValue('')

  await expect.poll(async () => (await second.request.get('/api/auth/get-session')).json()).toBeNull()
  expect(await (await page.request.get('/api/auth/get-session')).json()).not.toBeNull()
  await signIn(second, NEW_PASSWORD)
  await expect(accountMenu(second)).toBeVisible()
  await other.close()

  // Signed out behind the page's back, it leads to the sign-in.
  await page.context().clearCookies()
  await field(page, '今のパスワード').fill(NEW_PASSWORD)
  await field(page, '新しいパスワード').fill(PASSWORD)
  await submit.click()
  await expect(page.getByText('パスワードを変更するには、ログインしてください。')).toBeVisible()
  await expect(page.getByRole('link', { name: 'ログイン画面へ', exact: true })).toHaveAttribute('href', '/signin?returnTo=%2Fsettings%2Fpassword')
})

test('without a password of Typle there is no password tab, and the page says why', async ({ page }) => {
  await page.goto('/settings/password')
  await expect(page.getByText('パスワードを変更するには、ログインしてください。')).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: 'パスワード', exact: true })).toHaveCount(0)
  await page.goto('/signin?returnTo=%2Fsettings%2Fpassword')
  await page.getByRole('button', { name: 'デモアカウントで試す' }).click()
  await expect(page.getByText('このアカウントには、Typle のパスワードがありません。')).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: 'パスワード', exact: true })).toHaveCount(0)
  await expect(field(page, '今のパスワード')).toHaveCount(0)
})

test('signing in before the address is confirmed offers to send the link again', async ({ page }) => {
  await signUp(page)
  await signIn(page, PASSWORD)
  await expect(page.getByRole('alert').filter({ hasText: 'メールアドレスの確認が済んでいません。' })).toBeVisible()
  await page.getByRole('button', { name: '確認メールを送り直す', exact: true }).click()
  await expect(page.getByText('確認メールを送り直しました。')).toBeVisible()
  await page.goto((await links(2))[1])
  await expect(page.getByText('メールアドレスを確認し、ログインしました。')).toBeVisible()
})

// A password manager may fill the fields before React runs, which then knows of no change.
test('fields filled without an input event still sign in', async ({ page }) => {
  await signUp(page)
  await page.goto((await links(1))[0])
  await expect(accountMenu(page)).toBeVisible()
  await page.context().clearCookies()
  await page.goto('/signin?returnTo=%2Fedit')
  await field(page, 'メールアドレス').evaluate((input: HTMLInputElement, value) => { input.value = value }, email)
  await field(page, 'パスワード').evaluate((input: HTMLInputElement, value) => { input.value = value }, PASSWORD)
  await page.getByRole('main').getByRole('button', { name: 'ログイン', exact: true }).click()
  await expect(page).toHaveURL(/\/edit$/)
  await expect(accountMenu(page)).toBeVisible()
})

test('the pages of the email login keep out of search results', async ({ request }) => {
  for (const path of ['/signup', '/verified', '/forgot-password', '/reset-password', '/settings/password']) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    expect(await response.text(), path).toContain('<meta name="robots" content="noindex, follow"/>')
  }
})
