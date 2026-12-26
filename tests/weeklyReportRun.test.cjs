require('./register.cjs')
const { test, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { createPrisma } = require('../src/server/database.ts')
const { writeWorkspace } = require('../src/server/workspace.ts')
const { LIMITS, countHit } = require('../src/server/limits.ts')
const { MailRefused } = require('../src/server/mail.ts')
const { answerWeeklyReports, sendWeeklyReports } = require('../src/server/weeklyReportRun.ts')
const { followOfficialPack, officialPacks } = require('../src/lib/packs/catalog.ts')
const { withoutFollowedWords } = require('../src/lib/followedPacks.ts')

// The daily run that sends the weekly reports (src/server/weeklyReportRun.ts), against a real database and a sender of
// the test's own. Other rows may be due in that database too, so each test looks only at the mails of its own accounts.
const url = process.env.TYPLE_TEST_DATABASE_URL
const database = { skip: url ? false : 'TYPLE_TEST_DATABASE_URL is not set' }
const db = url ? createPrisma(url) : null
const users = []
const scopes = []
const scopeBefore = process.env.TYPLE_MAIL_CAP_SCOPE
let scope = ''
beforeEach(() => { scopes.push(scope = `weekly${randomUUID()}`); process.env.TYPLE_MAIL_CAP_SCOPE = scope })
after(async () => {
  if (scopeBefore === undefined) delete process.env.TYPLE_MAIL_CAP_SCOPE; else process.env.TYPLE_MAIL_CAP_SCOPE = scopeBefore
  if (!db) return
  await db.record.deleteMany({ where: { ownerId: { in: users } } })
  await db.workspace.deleteMany({ where: { ownerId: { in: users } } })
  await db.authUser.deleteMany({ where: { id: { in: users } } })
  for (const name of scopes) await db.authLimit.deleteMany({ where: { key: { contains: name } } })
  await db.$disconnect()
})

// Monday 7:00 in Tokyo: the week of 2026-12-21 is over there.
const MONDAY = new Date('2026-12-27T22:00:00Z')
const TUESDAY = new Date('2026-12-28T22:00:00Z')
const WEEK = '2026-12-21'
const OLD = '2020-01-06' // before any other row, so that these accounts come first
const words = [{ display: 'Word A', input: 'a', annotation: '' }]
const practice = (date = '2026-12-22T03:00:00Z') => ({ id: randomUUID(), date, time: 60, wordCount: 1, accuracy: 90, mistakes: 1, missed: [{ word: 'a', count: 3 }] })
const list = (records, name = 'My list') => ({ id: randomUUID(), name, createdAt: '2026-12-01T00:00:00.000Z', words, records })

async function account({ id = `email:${randomUUID()}`, records = [practice()], lists = [list(records)], verified = true, ...setting } = {}) {
  users.push(id)
  const email = `${randomUUID()}@example.test`
  await db.authUser.create({ data: { id, name: 'N', email, emailVerified: verified } })
  await db.weeklyReportSetting.create({ data: { ownerId: id, locale: 'ja', timeZone: 'Asia/Tokyo', lastWeek: OLD, ...setting } })
  if (lists.length) await writeWorkspace(db, id, 0, { lists })
  return { id, email }
}
const setting = ({ id }) => db.weeklyReportSetting.findUnique({ where: { ownerId: id } })
/** A sender that keeps the mails, failing for the addresses of failures with their error. */
function outbox(failures = {}) {
  const mails = []
  const send = async (to, mail) => { mails.push({ to, ...mail }); if (failures[to]) throw failures[to] }
  return { send, mails, to: ({ email }) => mails.filter(mail => mail.to === email) }
}
const run = (send, now = MONDAY, options = {}) => sendWeeklyReports({ db, origin: 'https://typle.example', send, now, ...options })
/** What work writes to the console's errors, which it keeps from the test's output. */
async function errorsOf(work) {
  const before = console.error, lines = []
  console.error = (...args) => lines.push(args.map(String).join(' '))
  try { await work() } finally { console.error = before }
  return lines.join('\n')
}

test('a week with practice is mailed once, with the links of its account', database, async () => {
  const user = await account()
  const { send, to } = outbox()
  await run(send)
  await run(send)
  await run(send, TUESDAY)
  const [mail, ...more] = to(user)
  assert.equal(more.length, 0)
  const { lastWeek, stopToken } = await setting(user)
  assert.equal(lastWeek, WEEK)
  assert.equal(mail.subject, 'Typle: 先週の練習（12/21〜12/27）')
  for (const part of [mail.html, mail.text]) {
    assert.ok(part.includes('My list') && part.includes('Word A'))
    assert.ok(part.includes('https://typle.example/home') && part.includes(`https://typle.example/unsubscribe#token=${stopToken}`))
  }
  assert.equal(mail.headers['List-Unsubscribe'], `<https://typle.example/api/unsubscribe?token=${stopToken}>`)
})

test('two runs at once send one mail', database, async () => {
  const user = await account()
  const { send, to } = outbox()
  await Promise.all([run(send), run(send)])
  assert.equal(to(user).length, 1)
})

test('where it is still Sunday, the report comes with the next day\'s run, in its language', database, async () => {
  const user = await account({ timeZone: 'America/New_York', locale: 'en', lastWeek: '2026-12-14' })
  const { send, to } = outbox()
  await run(send)
  assert.equal(to(user).length, 0)
  await run(send, TUESDAY)
  assert.match(to(user)[0].subject, /^Typle: your practice last week/)
})

test('a week without practice is done with, without a mail', database, async () => {
  const idle = [await account({ records: [practice('2026-12-10T03:00:00Z')] }), await account({ lists: [] })]
  const { send, to } = outbox()
  const result = await run(send)
  assert.ok(result.empty >= 2)
  for (const user of idle) {
    assert.equal(to(user).length, 0)
    assert.equal((await setting(user)).lastWeek, WEEK)
  }
})

test('nobody else is mailed: turned off, not confirmed, or another login', database, async () => {
  const others = [await account({ enabled: false }), await account({ verified: false }), await account({ id: `github:${Date.now()}` })]
  const { send, to } = outbox()
  await run(send)
  for (const user of others) assert.equal(to(user).length, 0)
})

test('one turned off while the run is on is not mailed', database, async () => {
  const [first, second] = [await account(), await account({ lastWeek: '2020-01-13' })]
  const { send, to } = outbox()
  await run(async (address, mail) => {
    if (address === first.email) await db.weeklyReportSetting.update({ where: { ownerId: second.id }, data: { enabled: false } })
    return send(address, mail)
  })
  assert.deepEqual([to(first).length, to(second).length], [1, 0])
})

test('the reports over fifty wait for the next day', database, async () => {
  const many = []
  for (let n = 0; n < 51; n++) many.push(await account())
  const box = outbox()
  const first = await run(box.send)
  assert.deepEqual([first.sent, first.left], [50, true])
  assert.equal(many.filter(user => box.to(user).length === 1).length, 50)
  await run(box.send, TUESDAY)
  assert.ok(many.every(user => box.to(user).length === 1))
})

test('the reports leave thirty mails of the day to the other mails', database, async () => {
  const many = []
  for (let n = 0; n < 16; n++) many.push(await account())
  const daily = LIMITS.mailDaily(scope, '2026-12-27')
  for (let n = 0; n < 35; n++) await countHit(db, daily, MONDAY)
  const { send, to } = outbox()
  const result = await run(send)
  assert.deepEqual([result.sent, result.left], [15, true])
  const waiting = many.filter(user => to(user).length === 0)
  assert.equal(waiting.length, 1)
  assert.equal((await setting(waiting[0])).lastWeek, OLD)
  // A reset of a password still gets its mail, thirty times.
  for (let n = 0; n < 30; n++) assert.equal((await countHit(db, daily, MONDAY)).counted, true)
  assert.equal((await countHit(db, daily, MONDAY)).counted, false)
})

test('a refused mail is tried again the next day, one that may have arrived is not', database, async () => {
  const [refused, unsure, next] = [await account(), await account(), await account()]
  const failing = outbox({ [refused.email]: new MailRefused(500), [unsure.email]: new DOMException('timed out', 'TimeoutError') })
  await errorsOf(async () => {
    const result = await run(failing.send)
    assert.ok(result.failed >= 2)
  })
  assert.equal(failing.to(next).length, 1)
  assert.equal((await setting(refused)).lastWeek, OLD)
  const later = outbox()
  await run(later.send, TUESDAY)
  assert.deepEqual([later.to(refused).length, later.to(unsure).length, later.to(next).length], [1, 0, 0])
})

test('the run ends when Resend asks to slow down', database, async () => {
  const [first, second] = [await account(), await account({ lastWeek: '2020-01-13' })]
  const { send, to } = outbox({ [first.email]: new MailRefused(429) })
  await errorsOf(async () => assert.equal((await run(send)).left, true))
  assert.equal(to(second).length, 0)
  assert.equal((await setting(first)).lastWeek, OLD)
})

test('nobody new is begun when the time is up', database, async () => {
  const user = await account()
  const { send, to } = outbox()
  assert.equal((await run(send, MONDAY, { budgetMs: 0 })).left, true)
  assert.equal(to(user).length, 0)
})

test('data that cannot be read skips its account only, and the log names nobody', database, async () => {
  const [broken, next] = [await account({ lists: [list([practice()], 'Secret list')] }), await account()]
  await db.workspace.update({ where: { ownerId: broken.id }, data: { lists: [{ name: 'Secret list', words: 'none' }] } })
  const { send, to } = outbox({ [next.email]: new MailRefused(500) })
  const { stopToken } = await setting(next)
  const log = await errorsOf(async () => assert.ok((await run(send)).failed >= 2))
  assert.equal(to(broken).length, 0)
  assert.equal(to(next).length, 1)
  assert.match(log, /weekly report/)
  for (const secret of ['Secret list', 'My list', 'Word A', broken.email, next.email, broken.id, stopToken]) assert.ok(!log.includes(secret), secret)
})

test('the words of a followed official pack, which are not saved with it, are named', database, async () => {
  const { catalogId, lists } = officialPacks()[0]
  const library = followOfficialPack({ lists: [], packs: [] }, catalogId, { pack: 'p', lists: lists.map((_, n) => `l${n}`) })
  const word = lists[0].words[0]
  library.lists[0] = { ...library.lists[0], records: [{ ...practice(), missed: [{ word: word.input, count: 2 }] }] }
  const user = await account({ lists: [] })
  const saved = withoutFollowedWords(library)
  await writeWorkspace(db, user.id, 0, { lists: saved.lists, packs: saved.packs })
  const { send, to } = outbox()
  await run(send)
  assert.ok(to(user)[0].text.includes(`- ${word.display.replace(/\s+/g, ' ').trim()}: 2回`))
})

test('the run is answered to the cron\'s secret only', async () => {
  const env = { CRON_SECRET: 'cron-secret', RESEND_API_KEY: 'k', TYPLE_MAIL_FROM: 'a@example.com' }
  const result = { sent: 1, empty: 0, failed: 0, left: false }
  const ask = (authorization, settings = env, work = async () => result, method = 'GET') => answerWeeklyReports(
    new Request('http://127.0.0.1/api/weekly-report/send', { method, headers: authorization ? { authorization } : {} }), work, settings)
  const never = async () => { throw new Error('must not run') }
  for (const [authorization, settings] of [[undefined, env], ['Bearer wrong', env], ['Bearer ', { ...env, CRON_SECRET: '' }]]) {
    assert.equal((await ask(authorization, settings, never)).status, 401)
  }
  assert.equal((await ask('Bearer cron-secret', { CRON_SECRET: 'cron-secret' }, never)).status, 404)
  assert.equal((await ask('Bearer cron-secret', env, never, 'POST')).status, 405)
  const response = await ask('Bearer cron-secret')
  assert.deepEqual([response.status, await response.json()], [200, result])
  await errorsOf(async () => assert.equal((await ask('Bearer cron-secret', env, never)).status, 503))
})
