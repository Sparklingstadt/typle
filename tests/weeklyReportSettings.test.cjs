require('./register.cjs')
const { test, after, before } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { createPrisma } = require('../src/server/database.ts')
const { answerReportSetting, answerUnsubscribe, saveReportSetting, stopReports } = require('../src/server/weeklyReportSettings.ts')
const { cookieFor, readTestSession } = require('./fakeSession.cjs')

// Whether an account gets the weekly report (src/server/weeklyReportSettings.ts), against a real database: on by
// default, kept off once stopped, in the settings or by the link of the mail.
const url = process.env.TYPLE_TEST_DATABASE_URL
const database = { skip: url ? false : 'TYPLE_TEST_DATABASE_URL is not set' }
const db = url ? createPrisma(url) : null
const users = []
const mailEnv = { RESEND_API_KEY: 'k', TYPLE_MAIL_FROM: 'Typle <a@example.com>', DEMO_LOGIN: '1' }
const before_ = Object.keys(mailEnv).map(name => [name, process.env[name]])
before(() => Object.assign(process.env, mailEnv))
after(async () => {
  for (const [name, value] of before_) if (value === undefined) delete process.env[name]; else process.env[name] = value
  if (!db) return
  await db.authUser.deleteMany({ where: { id: { in: users } } })
  await db.$disconnect()
})

async function newUser(id = `email:${randomUUID()}`) {
  users.push(id)
  await db.authUser.create({ data: { id, name: 'N', email: `${id.replace(/\W/g, '')}@example.test`, emailVerified: true } })
  return id
}
const row = ownerId => db.weeklyReportSetting.findUnique({ where: { ownerId } })
const ORIGIN = 'https://typle.example'
const login = () => ({ origin: ORIGIN, localLogin: false, secure: true })
const unopened = () => { throw new Error('the database must not be used') }
function ask(method, owner, body, { origin = ORIGIN, type = 'application/json', cookie = '', open = () => db } = {}) {
  const headers = { cookie: [owner && cookieFor(owner), cookie].filter(Boolean).join('; ') }
  if (method === 'PUT') Object.assign(headers, { origin, 'content-type': type })
  return answerReportSetting(new Request(`${ORIGIN}/api/account/weekly-report`, { method, headers,
    ...(method === 'PUT' && { body: typeof body === 'string' ? body : JSON.stringify(body) }) }), open, login, readTestSession)
}
const enabled = async response => { assert.equal(response.status, 200); return (await response.json()).enabled }
const tokyo = { timeZone: 'Asia/Tokyo' }

test('an account that has not been seen gets the report by default, and reading it saves nothing', database, async () => {
  const owner = await newUser()
  assert.equal(await enabled(await ask('GET', owner)), true)
  assert.equal(await row(owner), null)
})

test('opening the app turns the report on, in the language of the screen, from this week on', database, async () => {
  const owner = await newUser()
  assert.equal(await enabled(await ask('PUT', owner, tokyo, { cookie: 'NEXT_LOCALE=fr' })), true)
  const saved = await row(owner)
  assert.deepEqual([saved.enabled, saved.locale, saved.timeZone], [true, 'fr', 'Asia/Tokyo'])
  assert.match(saved.stopToken, /^[0-9a-f-]{36}$/)
  const other = await newUser()
  await saveReportSetting(db, other, { locale: 'ja', timeZone: 'Asia/Tokyo' }, new Date('2026-12-30T00:00:00Z'))
  assert.equal((await row(other)).lastWeek, '2026-12-21')
})

test('a later visit follows the language and the time zone, and nothing else', database, async () => {
  const owner = await newUser()
  await saveReportSetting(db, owner, { locale: 'ja', timeZone: 'Asia/Tokyo' }, new Date('2026-12-01T00:00:00Z'))
  const first = await row(owner)
  await saveReportSetting(db, owner, { locale: 'en', timeZone: 'America/New_York' }, new Date('2026-12-30T00:00:00Z'))
  assert.deepEqual(await row(owner), { ...first, locale: 'en', timeZone: 'America/New_York' })
})

test('turned off, it stays off when the app is opened again', database, async () => {
  const owner = await newUser()
  assert.equal(await enabled(await ask('PUT', owner, { ...tokyo, enabled: false })), false)
  assert.equal(await enabled(await ask('PUT', owner, tokyo)), false)
  assert.equal(await enabled(await ask('GET', owner)), false)
})

test('turned on again, it starts with the week of that day and never goes back to one that was sent', database, async () => {
  const owner = await newUser()
  const save = (at, enabled) => saveReportSetting(db, owner, { enabled, locale: 'ja', timeZone: 'Asia/Tokyo' }, new Date(at))
  await save('2026-11-04T00:00:00Z')
  await save('2026-11-05T00:00:00Z', false)
  await save('2026-12-30T00:00:00Z', true)
  assert.equal((await row(owner)).lastWeek, '2026-12-21')
  await db.weeklyReportSetting.update({ where: { ownerId: owner }, data: { lastWeek: '2026-12-28' } })
  await save('2026-12-30T00:00:00Z', false)
  await save('2026-12-30T00:00:00Z', true)
  assert.equal((await row(owner)).lastWeek, '2026-12-28')
})

test('a browser that cannot name its time zone can still turn it off and on', database, async () => {
  const owner = await newUser()
  await ask('PUT', owner, tokyo)
  const unknown = { timeZone: 'Etc/Unknown' }
  assert.equal(await enabled(await ask('PUT', owner, { ...unknown, enabled: false })), false)
  assert.equal(await enabled(await ask('PUT', owner, { ...unknown, enabled: true })), true)
  assert.equal((await row(owner)).timeZone, 'Asia/Tokyo')
  const unseen = await newUser()
  assert.equal(await enabled(await ask('PUT', unseen, { ...unknown, enabled: false })), false)
})

test('two first visits at once make one row', database, async () => {
  const owner = await newUser()
  const answers = await Promise.all([ask('PUT', owner, tokyo), ask('PUT', owner, tokyo)])
  assert.deepEqual(await Promise.all(answers.map(enabled)), [true, true])
  assert.equal(await db.weeklyReportSetting.count({ where: { ownerId: owner } }), 1)
})

test('the setting goes with its user', database, async () => {
  const owner = await newUser()
  await ask('PUT', owner, tokyo)
  await db.authUser.delete({ where: { id: owner } })
  assert.equal(await row(owner), null)
})

test('only the app\'s own page, signed in with an address, may read or change it', async () => {
  const owner = `email:${randomUUID()}`, closed = { open: unopened }
  const status = async (...args) => (await ask(...args)).status
  assert.equal(await status('GET', null, undefined, closed), 401)
  assert.equal(await status('PUT', null, tokyo, closed), 401)
  assert.equal(await status('PUT', owner, tokyo, { ...closed, origin: 'https://other.example' }), 403)
  assert.equal(await status('PUT', owner, tokyo, { ...closed, type: 'text/plain' }), 403)
  for (const other of ['github:1', 'demo:shared']) {
    assert.equal(await status('GET', other, undefined, closed), 403)
    assert.equal(await status('PUT', other, tokyo, closed), 403)
  }
})

test('a body of another form is refused', async () => {
  const owner = `email:${randomUUID()}`
  for (const body of ['', '{', 'null', '[]', {}, { timeZone: 'Mars/Base' }, { ...tokyo, enabled: 'no' }, { ...tokyo, enabled: null }, { ...tokyo, locale: 'fr' }]) {
    assert.equal((await ask('PUT', owner, body, { open: unopened })).status, 400, JSON.stringify(body))
  }
})

const unsubscribe = (method, query, open = () => db) => answerUnsubscribe(new Request(`${ORIGIN}/api/unsubscribe${query}`, { method,
  ...(method === 'POST' && { body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } }) }), open)

test('a mail program stops the mails with a POST alone, and only those of its account', database, async () => {
  const [owner, other] = [await newUser(), await newUser()]
  for (const id of [owner, other]) await ask('PUT', id, tokyo)
  const { stopToken } = await row(owner)
  for (let n = 0; n < 2; n++) {
    const response = await unsubscribe('POST', `?token=${stopToken}`)
    assert.deepEqual([response.status, await response.text()], [200, ''])
  }
  assert.equal((await row(owner)).enabled, false)
  assert.equal((await row(other)).enabled, true)
})

test('opening the link changes nothing and leads to the page that asks', database, async () => {
  const owner = await newUser()
  await ask('PUT', owner, tokyo)
  const { stopToken } = await row(owner)
  const response = await unsubscribe('GET', `?token=${stopToken}`)
  assert.deepEqual([response.status, response.headers.get('location')], [303, `/unsubscribe#token=${stopToken}`])
  assert.equal((await row(owner)).enabled, true)
})

test('an unknown value answers like a known one, and one of another form is refused', database, async () => {
  assert.equal((await unsubscribe('POST', `?token=${randomUUID()}`)).status, 200)
  for (const query of ['', '?token=', '?token=1', `?token=${randomUUID()}x`]) {
    for (const method of ['GET', 'POST']) assert.equal((await unsubscribe(method, query, unopened)).status, 400, `${method} ${query}`)
  }
  await stopReports(db, randomUUID())
})

test('neither is answered where the app sends no mail', async () => {
  delete process.env.RESEND_API_KEY
  try {
    assert.equal((await ask('GET', `email:${randomUUID()}`, undefined, { open: unopened })).status, 404)
    assert.equal((await unsubscribe('POST', `?token=${randomUUID()}`, unopened)).status, 404)
  } finally { process.env.RESEND_API_KEY = mailEnv.RESEND_API_KEY }
})
