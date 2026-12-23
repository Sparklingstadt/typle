require('./register.cjs')
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const path = require('node:path')

// The Better Auth instance (src/server/betterAuth.ts): it refuses to start without its settings, and an OAuth sign-up
// (which hands Better Auth only the provider's email) makes the user the account ID the email stands for.

const modulePath = path.join(__dirname, '../src/server/betterAuth.ts')

test('building the instance without BETTER_AUTH_SECRET or AUTH_URL fails, naming them, instead of falling back to AUTH_SECRET', () => {
  const env = { ...process.env, DATABASE_URL: 'postgresql://x:x@127.0.0.1:1/x', AUTH_URL: 'https://typle.example', AUTH_SECRET: 'y'.repeat(40) }
  delete env.BETTER_AUTH_SECRET
  delete env.NEXT_PHASE
  const run = spawnSync(process.execPath, ['-e', `require('./tests/register.cjs'); require(${JSON.stringify(modulePath)})`],
    { cwd: path.join(__dirname, '..'), env, encoding: 'utf8' })
  assert.notEqual(run.status, 0)
  assert.match(run.stderr, /BETTER_AUTH_SECRET must be set/)
  assert.doesNotMatch(run.stderr, /y{40}/)
})

const url = process.env.TYPLE_TEST_DATABASE_URL
const database = { skip: url ? false : 'TYPLE_TEST_DATABASE_URL is not set' }
const ids = []
let auth
if (url) {
  process.env.DATABASE_URL = url
  process.env.BETTER_AUTH_SECRET = 'better-auth-test-secret-0123456789abcdef'
  process.env.AUTH_URL = 'http://127.0.0.1:3101'
  auth = require('../src/server/betterAuth.ts').auth
}
after(async () => {
  if (!auth) return
  const context = await auth.$context
  for (const id of ids) await context.internalAdapter.deleteUser(id)
  await require('../src/server/database.ts').prisma().$disconnect()
})

test('a first OAuth sign-in creates the user with the account ID as its id, a made-up address and a 30-day session', database, async () => {
  const { handleOAuthUserInfo } = require('better-auth/oauth2')
  const context = await auth.$context
  const id = `github:${9e8 + Math.floor(Math.random() * 1e8)}`
  ids.push(id)
  const account = { providerId: 'github', accountId: id.slice('github:'.length), accessToken: 'a' }
  // What a provider returns: the made-up address, never a real one (the real address is not copied).
  const userInfo = { id: account.accountId, name: 'Test', email: `${id}@users.invalid`, emailVerified: false }
  const result = await handleOAuthUserInfo({ context, request: undefined }, { userInfo, account })
  assert.equal(result.error, null)
  assert.equal(result.isRegister, true)
  assert.equal(result.data.user.id, id)
  assert.equal(result.data.user.email, `${id}@users.invalid`)
  assert.equal(result.data.user.emailVerified, true)
  assert.equal(result.data.session.userId, id)
  assert.ok(Math.abs(result.data.session.expiresAt - result.data.session.createdAt - 30 * 24 * 3600 * 1000) < 5000)
  const again = await handleOAuthUserInfo({ context, request: undefined }, { userInfo, account })
  assert.equal(again.error, null)
  assert.equal(again.isRegister, false)
  assert.equal(again.data.user.id, id)
})

test('an OAuth sign-up with a real address is refused', database, async () => {
  const { handleOAuthUserInfo } = require('better-auth/oauth2')
  const context = await auth.$context
  const result = await handleOAuthUserInfo({ context, request: undefined }, {
    userInfo: { id: 'real1', name: 'Real', email: 'real@example.com', emailVerified: true },
    account: { providerId: 'github', accountId: 'real1' },
  })
  assert.equal(result.data, null)
  assert.ok(result.error)
})

test('the cookie cache lasts 300 s, and the setting may only shorten it', database, () => {
  const { cookieCacheSeconds } = require('../src/server/betterAuth.ts')
  assert.equal(cookieCacheSeconds(undefined), 300)
  assert.equal(cookieCacheSeconds('3'), 3)
  assert.equal(cookieCacheSeconds('300'), 300)
  for (const value of ['301', '86400', '0', '-5', '1.5', 'abc', '', ' 3']) assert.equal(cookieCacheSeconds(value), 300, value)
})

test('the session read has a high rate limit, since every page of a shared address reads it', database, () => {
  const rules = require('../src/server/betterAuth.ts').auth.options.rateLimit.customRules
  assert.deepEqual(rules['/get-session'], { window: 10, max: 1000 })
  assert.deepEqual(rules['/sign-in/social'], { window: 60, max: 100 })
  assert.deepEqual(rules['/sign-in/demo'], { window: 60, max: 20 })
})

// A demo session lasts 2 days, not 30: it outlives one daily reset, and the sessions of the shared account do not
// pile up for a month (the reset deletes the ended ones).
test('a demo login starts a session of the shared account that lasts 2 days', database, async () => {
  const context = await auth.$context
  const existed = await context.internalAdapter.findUserById('demo:shared')
  const before = process.env.DEMO_LOGIN
  process.env.DEMO_LOGIN = '1'
  let token
  try {
    const response = await auth.handler(new Request('http://127.0.0.1:3101/api/auth/sign-in/demo', {
      method: 'POST', headers: { Origin: 'http://127.0.0.1:3101' },
    }))
    assert.equal(response.status, 200)
    assert.equal((await response.json()).user.id, 'demo:shared')
    token = decodeURIComponent(/better-auth\.session_token=([^;]+)/.exec(response.headers.get('set-cookie'))[1]).split('.')[0]
    const session = await context.internalAdapter.findSession(token)
    const days = (session.session.expiresAt - session.session.createdAt) / (24 * 3600 * 1000)
    assert.ok(Math.abs(days - 2) < 0.01, `${days} days`)
  } finally {
    if (before === undefined) delete process.env.DEMO_LOGIN
    else process.env.DEMO_LOGIN = before
    if (token) await context.internalAdapter.deleteSession(token)
    if (!existed) {
      ids.push('demo:shared')
      const { prisma } = require('../src/server/database.ts')
      await prisma().record.deleteMany({ where: { ownerId: 'demo:shared' } })
      await prisma().workspace.deleteMany({ where: { ownerId: 'demo:shared' } })
    }
  }
})
