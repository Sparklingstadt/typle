import { test, expect } from '@playwright/test'
import { origin } from './account'

// A GitHub login starts at Better Auth's /api/auth/sign-in/social and goes to GitHub with no scope, to come back to
// AUTH_URL's /api/auth/callback/github: the callback the GitHub OAuth app already has. What the callback makes of a
// profile without an address (no scope asks for it) is run against a stubbed GitHub in tests/betterAuthProviders.test.cjs,
// as the code and the profile are fetched by the server, out of the browser's reach.

test('github login works without an email', async ({ page }) => {
  const response = await page.request.post('/api/auth/sign-in/social', {
    headers: { Origin: origin },
    data: { provider: 'github', callbackURL: '/play', errorCallbackURL: '/signin' },
  })
  expect(response.status()).toBe(200)
  const url = new URL((await response.json() as { url: string }).url)
  expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize')
  expect(url.searchParams.get('redirect_uri')).toBe(`${origin}/api/auth/callback/github`)
  expect(url.searchParams.get('scope') ?? '').toBe('')
  expect(url.searchParams.get('client_id')).toBe('e2e')
  expect(url.searchParams.get('state')).toBeTruthy()
})

test('a login may only come back to this site', async ({ page }) => {
  const start = (data: Record<string, string>) =>
    page.request.post('/api/auth/sign-in/social', { headers: { Origin: origin }, data: { provider: 'github', ...data } })
  for (const callbackURL of ['https://evil.example/home', '//evil.example/home', 'http://127.0.0.1:3197/home']) {
    expect((await start({ callbackURL })).status(), callbackURL).toBe(403)
  }
  expect((await start({ callbackURL: `${origin}/home` })).status()).toBe(200)
  expect((await start({ callbackURL: '/home', errorCallbackURL: 'https://evil.example/' })).status()).toBe(403)
})
