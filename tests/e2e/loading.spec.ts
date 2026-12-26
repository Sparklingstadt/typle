import { test, expect, type Page } from '@playwright/test'
import { skipWelcome } from './welcome'

// Every page is rendered per request, so without a loading.tsx a click on a link changes nothing until the server
// answers. These hold that answer back and look at what is on the screen meanwhile.

/** Holds back the page a click asks the server for, but not what links prefetch. Call the result to let it through. */
async function holdNavigation(page: Page) {
  let release = () => {}
  const released = new Promise<void>(resolve => { release = resolve })
  await page.route(url => url.searchParams.has('_rsc'), async route => {
    if (!route.request().headers()['next-router-prefetch']) await released
    await route.continue()
  })
  return release
}

/** Waits until a link's prefetch of `path` has arrived: the request for the page itself, after the one for its route tree. */
function prefetched(page: Page, path: string) {
  return page.waitForEvent('requestfinished', request => {
    const headers = request.headers()
    return new URL(request.url()).pathname === path && Boolean(headers['next-router-prefetch']) && !headers['next-router-segment-prefetch']
  })
}

for (const { from, to } of [
  { from: '/guide', to: '/home' },
  { from: '/guide', to: '/play' },
  { from: '/guide', to: '/packs/create' },
  { from: '/home', to: '/create' },
]) {
  test(`a link to ${to} shows the page's skeleton before the server answers`, async ({ page }) => {
    await skipWelcome(page)
    const release = await holdNavigation(page)
    // The skeleton comes with the link's prefetch. On a slow machine it starts after the network has been idle for a while.
    const prefetch = prefetched(page, to)
    await page.goto(from)
    const link = page.locator(`a[href="${to}"]:visible`).first()
    await link.scrollIntoViewIfNeeded()
    await prefetch
    await link.click()
    const loading = page.locator('#main-content').getByRole('status').filter({ hasText: '読み込み中' })
    await expect(loading).toBeVisible({ timeout: 3000 })
    await expect(page).toHaveURL(to)
    release()
    await expect(loading).toHaveCount(0)
    await expect(page.locator('#main-content main')).toHaveCount(1)
  })
}

for (const path of ['/play', '/records', '/rankings', '/edit', '/words', '/create', '/packs/create', '/packs/edit', '/packs/catalog', '/settings/devices', '/settings/interests', '/welcome']) {
  test(`${path} opened directly shows one skeleton until its data is there`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    let answer = () => {}
    const answered = new Promise<void>(resolve => { answer = resolve })
    // Who is signed in, and then that account's data: both are held back in turn.
    await page.route('**/api/auth/get-session', async route => {
      await answered
      await route.fulfill({ json: { session: { id: 's' }, user: { id: 'github:123', name: 'Cloud' } } })
    })
    const workspace = page.waitForRequest('**/api/workspace')
    await page.route('**/api/workspace', () => {})
    await page.goto(path)
    const main = page.locator('#main-content main')
    await expect(main.getByRole('status')).toBeVisible()
    // Without the comments React marks a Suspense boundary of the server's HTML with.
    const markup = async () => (await main.innerHTML()).replace(/<!--.*?-->/g, '')
    const before = await markup()
    answer()
    await workspace
    await expect.poll(markup).toBe(before)
    expect(errors).toEqual([])
  })
}
