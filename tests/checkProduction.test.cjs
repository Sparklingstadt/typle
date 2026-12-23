const { test } = require('node:test')
const assert = require('node:assert/strict')
const { authResults, SITE } = require('../scripts/check-production.cjs')

// The Better Auth checks of scripts/check-production.cjs, with a fake fetch instead of the production site.
const github = (origin = SITE) => `https://github.com/login/oauth/authorize?client_id=x&redirect_uri=${encodeURIComponent(`${origin}/api/auth/callback/github`)}`

function fake({ session = { status: 200, body: 'null' }, githubUrl = github(), start, old = 404, sid = 404, local = 404, email = 401 } = {}) {
  const seen = []
  const send = async (url, init = {}) => {
    const path = new URL(url).pathname
    seen.push({ path, init })
    if (path === '/api/auth/get-session') return new Response(session.body, { status: session.status })
    if (path === '/api/auth/sign-in/social') {
      if (start) return start()
      return new Response(JSON.stringify({ url: githubUrl, redirect: true }), { status: 200 })
    }
    if (path === '/api/auth/sign-in/local') return new Response('', { status: local })
    if (path === '/api/auth/sign-in/email') return new Response('', { status: email })
    if (path === '/api/auth/callback/sid') return new Response('', { status: sid })
    return new Response('', { status: old })
  }
  send.seen = seen
  return send
}
const run = async options => (await authResults(SITE, fake(options))).map(r => r.ok)
// get-session, GitHub, the email login (401), the development login (404), the removed Sparklingstadt ID callback, then the removed /session, /providers and /csrf.
const ALL_OK = [true, true, true, true, true, true, true, true]

test('everything as Better Auth answers is OK', async () => {
  assert.deepEqual(await run(), ALL_OK)
})

test('an anonymous session must be null; one with a user, or a failure, is NG', async () => {
  assert.equal((await run({ session: { status: 200, body: '{"user":{"id":"github:1"}}' } }))[0], false)
  assert.equal((await run({ session: { status: 200, body: '{}' } }))[0], false)
  assert.equal((await run({ session: { status: 500, body: 'null' } }))[0], false)
})

test('the GitHub login starts at GitHub with the production callback', async () => {
  assert.equal((await run({ githubUrl: 'https://github.com/login/oauth/authorize?redirect_uri=http%3A%2F%2Fother' }))[1], false)
  assert.equal((await run({ githubUrl: `${SITE}/signin?error=Configuration` }))[1], false)
  assert.equal((await run({ start: () => new Response('{"message":"Provider not found"}', { status: 404 }) }))[1], false)
})

test('a GitHub authorize URL must be at /login/oauth/authorize', async () => {
  const wrong = `https://github.com/other?redirect_uri=${encodeURIComponent(`${SITE}/api/auth/callback/github`)}`
  assert.equal((await run({ githubUrl: wrong }))[1], false)
})

test('the email login must refuse an unknown address; not found means its mail settings are missing', async () => {
  assert.equal((await run({ email: 404 }))[2], false)
  assert.equal((await run({ email: 200 }))[2], false)
  assert.equal((await run({ email: 500 }))[2], false)
})

test('the development login must be 404 in production', async () => {
  assert.equal((await run({ local: 200 }))[3], false)
  assert.equal((await run({ local: 401 }))[3], false)
})

test('a start is sent with the site origin as its Origin header', async () => {
  const send = fake()
  await authResults(SITE, send)
  const starts = send.seen.filter(request => request.path === '/api/auth/sign-in/social')
  assert.equal(starts.length, 1)
  for (const { init } of starts) assert.equal(init.headers.Origin, SITE)
})

test('the Sparklingstadt ID callback must be gone', async () => {
  assert.deepEqual(await run({ sid: 302 }), [true, true, true, true, false, true, true, true])
})

test('Auth.js\'s endpoints must be gone', async () => {
  assert.deepEqual(await run({ old: 200 }), [true, true, true, true, true, false, false, false])
})
