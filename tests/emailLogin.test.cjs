require('./register.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { realEmail, passwordProblem } = require('../src/lib/emailLogin.ts')
const { runAuth, database } = require('./runAuth.cjs')

// The email login (src/server/emailLogin.ts) through Better Auth's handler, with Resend stubbed at fetch. Each test signs
// up addresses of its own from IPs of its own, and deletes the users and the counters it made.

test('an address is compared trimmed and lower-cased, and a made-up or malformed one is none', () => {
  assert.equal(realEmail('  Ann@Example.COM '), 'ann@example.com')
  for (const text of ['', 'ann', 'ann@', '@example.com', 'ann@example', 'a b@example.com', 'github:1@users.invalid', 'x@USERS.INVALID',
    'x@invalid', 'x@users.invalid.', `${'a'.repeat(250)}@example.com`]) assert.equal(realEmail(text), null, text)
})

test('a password has 10 to 128 characters', () => {
  assert.equal(passwordProblem('a1-' + 'a'.repeat(6)), true)
  assert.equal(passwordProblem('a1-' + 'a'.repeat(7)), false)
  assert.equal(passwordProblem('a1-' + 'a'.repeat(125)), false)
  assert.equal(passwordProblem('a1-' + 'a'.repeat(126)), true)
})

test('a password has a letter, a digit and a symbol; a space or another script is allowed but is none of them', () => {
  for (const good of ['password-1', 'PASSWORD_1', 'pass word 1!', 'ひらがなひらがなa1。', '1$aaaaaaaa']) assert.equal(passwordProblem(good), false, good)
  for (const bad of ['password11', 'password--', '12345678-9', 'pass word 1', 'ひらがなひらがなa1', 'ひらがなひらがな1-']) assert.equal(passwordProblem(bad), true, bad)
})

const run = script => {
  const tag = randomUUID().replaceAll('-', '')
  return runAuth({ RESEND_API_KEY: 'k', TYPLE_MAIL_FROM: 'Typle <a@example.com>', TYPLE_MAIL_CAP_SCOPE: `test-${tag}` }, `
    try { ${script} } finally {
      await new Promise(resolve => setTimeout(resolve, 200))
      await db().$executeRawUnsafe("DELETE FROM typle_auth_users WHERE email LIKE '%' || $1 || '%'", tag)
      await db().$executeRawUnsafe("DELETE FROM typle_auth_limits WHERE key LIKE '%' || $1 || '%'", tag)
    }`, `
    const tag = '${tag}'
    const mails = []
    let resendStatus = 200
    globalThis.fetch = async (url, init) => {
      if (url !== 'https://api.resend.com/emails') throw new Error('unexpected request: ' + url)
      mails.push(JSON.parse(init.body))
      return new Response('{}', { status: resendStatus })
    }
    const db = () => require('./src/server/database.ts').prisma()
    const address = name => name + '-' + tag + '@example.com'
    let ip = 'ip1-' + tag
    const send = async (method, path, body, cookie) => {
      const headers = { Origin: origin, 'x-forwarded-for': ip }
      if (cookie) headers.Cookie = cookie
      if (body) headers['Content-Type'] = 'application/json'
      const response = await auth.handler(new Request(origin + '/api/auth' + path, { method, headers, body: body && JSON.stringify(body) }))
      const text = await response.text()
      let json = null
      try { json = JSON.parse(text) } catch {}
      return { status: response.status, json, cookie: cookiesOf(response), location: response.headers.get('location') }
    }
    const signUp = (email, password, extra) => send('POST', '/sign-up/email', { email, password, callbackURL: '/play?list=1', ...extra })
    const signIn = (email, password) => send('POST', '/sign-in/email', { email, password })
    const forgot = email => send('POST', '/request-password-reset', { email })
    const resend = (email, session) => send('POST', '/send-verification-email', { email, callbackURL: '/play?list=1' }, session)
    const reset = (token, newPassword) => send('POST', '/reset-password', { token, newPassword })
    const change = (currentPassword, newPassword, cookie, extra) => send('POST', '/change-password', { currentPassword, newPassword, ...extra }, cookie)
    const userOf = async cookie => (await send('GET', '/get-session?disableCookieCache=true', undefined, cookie)).json?.user ?? null
    /** The mails so far, once there are count of them (they are sent after the answer). */
    const mailed = async count => {
      for (let i = 0; i < 100 && mails.length < count; i++) await new Promise(resolve => setTimeout(resolve, 20))
      await new Promise(resolve => setTimeout(resolve, 60))
      return mails
    }
    const linkOf = mail => mail.text.match(/http\\S+/)[0]
    /** What the page of a confirmation mail asks: with the cookie of the browser it is open in, and a password typed there. */
    const confirm = (mail, { cookie, password } = {}) => send('POST', '/confirm-email', { token: tokenOf(mail), ...(password && { password }) }, cookie)
    const tokenOf = mail => new URL(linkOf(mail)).hash.replace('#token=', '')
    const join = async (email, password) => {
      const { cookie } = await signUp(email, password)
      const count = mails.length || 1
      return confirm((await mailed(count)).findLast(mail => mail.to[0] === email), { cookie })
    }
  `)
}

test('signing up sends a link; opening it in the same browser confirms the address and signs in; then the password signs in', database, () => {
  const r = run(`
    const email = address('ann')
    const up = await signUp('  ' + email.toUpperCase() + ' ', 'password-1', { name: 'Mallory', image: 'https://evil.example/x.png', emailVerified: true })
    const [mail] = await mailed(1)
    const early = await signIn(email, 'password-1')
    const opened = await confirm(mail, { cookie: up.cookie })
    const user = await userOf(opened.cookie)
    const again = await confirm(mail, { cookie: up.cookie })
    const later = await signIn(email.toUpperCase(), 'password-1')
    const row = (await db().$queryRawUnsafe('SELECT password FROM typle_auth_accounts WHERE user_id = $1', user.id))[0]
    report({ email, up, link: linkOf(mail), mail, early, opened, user, again, later: await userOf(later.cookie), stored: row.password.includes('password-1'), count: mails.length })
  `)
  assert.equal(r.up.status, 200)
  assert.deepEqual(r.up.json, { status: true })
  assert.match(r.up.cookie, /^better-auth\.signup=[^;]+$/)
  // The token is in the fragment, which reaches no server's log.
  assert.match(r.link, /^http:\/\/127\.0\.0\.1:3101\/verified\?returnTo=%2Fplay%3Flist%3D1#token=[\w.-]+$/)
  assert.deepEqual(r.mail.to, [r.email])
  assert.equal(r.early.status, 403)
  assert.equal(r.early.json.code, 'EMAIL_NOT_VERIFIED')
  assert.deepEqual([r.opened.status, r.opened.json], [200, { status: 'signedIn' }])
  assert.match(r.user.id, /^email:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  assert.equal(r.user.email, r.email)
  assert.equal(r.user.emailVerified, true)
  assert.equal(r.user.name, r.email.split('@')[0])
  assert.equal(r.user.image, null)
  // A link opened a second time is no error, and signs nobody in.
  assert.deepEqual([r.again.status, r.again.json, r.again.cookie], [200, { status: 'confirmed' }, ''])
  assert.equal(r.later.id, r.user.id)
  assert.equal(r.stored, false)
  assert.equal(r.count, 1)
})

test('signing up with an address that has an account answers the same, mails a notice, and changes nothing', database, () => {
  const r = run(`
    const email = address('bob')
    await join(email, 'password-1')
    const fresh = await signUp(address('new'), 'password-2')
    const taken = await signUp(email, 'password-2')
    const mail = (await mailed(3)).findLast(mail => mail.to[0] === email)
    report({ fresh, taken, text: mail.text, old: (await signIn(email, 'password-1')).status, other: (await signIn(email, 'password-2')).status })
  `)
  // The cookies differ only in their value, which has the same form.
  const form = answer => ({ ...answer, cookie: decodeURIComponent(answer.cookie).replace(/[0-9a-f]{8}-[0-9a-f-]{27}\..*/, '<id>') })
  assert.deepEqual(form(r.taken), form(r.fresh))
  assert.equal(form(r.taken).cookie, 'better-auth.signup=email:<id>')
  assert.match(r.text, /http:\/\/127\.0\.0\.1:3101\/signin/)
  assert.doesNotMatch(r.text, /token/)
  assert.equal(r.old, 200)
  assert.equal(r.other, 401)
})

test('whoever signed up an address first, unconfirmed, gets nothing once its owner signs up', database, () => {
  const r = run(`
    const email = address('cat')
    await signUp(email, 'attacker-pass-1')
    const [first] = await mailed(1)
    const owner = await signUp(email, 'owner-password-1')
    const second = (await mailed(2))[1]
    const old = await confirm(first, { cookie: owner.cookie })
    const opened = await confirm(second, { cookie: owner.cookie })
    report({ old, opened, attacker: (await signIn(email, 'attacker-pass-1')).status, owner: (await signIn(email, 'owner-password-1')).status })
  `)
  assert.deepEqual([r.old.status, r.old.json.code, r.old.cookie], [400, 'INVALID_TOKEN', ''])
  assert.deepEqual(r.opened.json, { status: 'signedIn' })
  assert.equal(r.attacker, 401)
  assert.equal(r.owner, 200)
})

// The link shows who has the mailbox, not who chose the password: it must not confirm a password someone else chose.
for (const [order, script] of [
  ['who used up the mails of the address first', `
    await signUp(email, 'attacker-pass-1')
    await resend(email)
    await resend(email)
    await mailed(3)
    const owner = await signUp(email, 'owner-password-1')`],
  ['who signed up after the owner', `
    const owner = await signUp(email, 'owner-password-1')
    await mailed(1)
    await signUp(email, 'attacker-pass-1')
    await mailed(2)`],
]) {
  test(`the owner opening the link does not let in someone ${order}`, database, () => {
    const r = run(`
      const email = address('vic')
      ${script}
      const newest = mails.at(-1)
      const opened = await confirm(newest, { cookie: owner.cookie })
      const scanned = await confirm(newest)
      const tried = await confirm(newest, { cookie: owner.cookie, password: 'owner-password-1' })
      report({ remembered: /signup=/.test(owner.cookie), opened, scanned, tried, attacker: (await signIn(email, 'attacker-pass-1')).status,
        verified: (await db().authUser.findUnique({ where: { email } })).emailVerified })
    `)
    assert.equal(r.remembered, true)
    assert.deepEqual([r.opened.status, r.opened.json, r.opened.cookie], [200, { status: 'password' }, ''])
    assert.deepEqual([r.scanned.status, r.scanned.json, r.scanned.cookie], [200, { status: 'password' }, ''])
    assert.deepEqual([r.tried.status, r.tried.json.code, r.tried.cookie], [401, 'INVALID_EMAIL_OR_PASSWORD', ''])
    assert.equal(r.attacker, 403)
    assert.equal(r.verified, false)
  })
}

test('in another browser the link asks for the password, and signs in with it', database, () => {
  const r = run(`
    const email = address('wes')
    await signUp(email, 'password-1')
    const [mail] = await mailed(1)
    const wrong = await confirm(mail, { password: 'password-2' })
    const right = await confirm(mail, { password: 'password-1' })
    const other = await signUp(address('xen'), 'password-1')
    // Neither a changed cookie nor one of another sign-up counts.
    await signUp(address('yan'), 'password-1')
    const third = (await mailed(3)).find(mail => mail.to[0] === address('yan'))
    report({ wrong: wrong.status, right: right.json, user: (await userOf(right.cookie)).email === email,
      other: (await confirm(third, { cookie: other.cookie })).json, broken: (await confirm({ text: 'http://x/#token=abc' })).status })
  `)
  assert.deepEqual(r, { wrong: 401, right: { status: 'signedIn' }, user: true, other: { status: 'password' }, broken: 400 })
})

test('the link can be sent again while signed in to another account', database, () => {
  const r = run(`
    const { cookie } = await join(address('zoe'), 'password-1')
    const email = address('zed')
    await signUp(email, 'password-1')
    await mailed(2)
    const again = await resend(email, cookie + '; NEXT_LOCALE=fr')
    report({ again, count: (await mailed(3)).length, subject: mails.at(-1).subject })
  `)
  assert.deepEqual([r.again.status, r.again.json, r.count], [200, { status: true }, 3])
  // The mail is in the language of the screen all the same.
  assert.match(r.subject, /confirmez/)
})

test('a sign-up that is refused leaves an unconfirmed account as it was', database, () => {
  const r = run(`
    const email = address('dee')
    await signUp(email, 'password-1')
    const [mail] = await mailed(1)
    const short = await signUp(email, 'a1-' + 'a'.repeat(6))
    const long = await signUp(email, 'a1-' + 'a'.repeat(126))
    const opened = await confirm(mail, { password: 'password-1' })
    report({ short: short.status, long: long.status, opened: opened.json.status, count: mails.length,
      least: (await signUp(address('ten'), 'a1-' + 'a'.repeat(7))).status, most: (await signUp(address('max'), 'a1-' + 'a'.repeat(125))).status })
  `)
  assert.deepEqual(r, { short: 400, long: 400, opened: 'signedIn', count: 1, least: 200, most: 200 })
})

test('the made-up address of another login is refused everywhere, and its user gets no password', database, () => {
  const r = run(`
    const id = 'github:' + (9e8 + Math.floor(Math.random() * 1e8))
    const email = id + '@users.invalid'
    await db().$executeRawUnsafe("INSERT INTO typle_auth_users (id, name, email, email_verified) VALUES ($1, '', $2, true)", id, email)
    try {
      const answers = [await signUp(email, 'password-1'), await signIn(email, 'password-1'), await forgot(email), await resend(email)]
      const plain = [await signUp(tag + '@users.invalid', 'password-1'), await forgot(tag + '@users.invalid')]
      const accounts = await db().$queryRawUnsafe('SELECT id FROM typle_auth_accounts WHERE user_id = $1', id)
      report({ statuses: [...answers, ...plain].map(answer => answer.status), accounts, mails: (await mailed(0)).length })
    } finally { await db().$executeRawUnsafe('DELETE FROM typle_auth_users WHERE id = $1', id) }
  `)
  assert.deepEqual(r, { statuses: [400, 400, 400, 400, 400, 400], accounts: [], mails: 0 })
})

test('a reset sets the new password once, ends every session, and lifts the block of failed logins', database, () => {
  const r = run(`
    const email = address('eve')
    const { cookie } = await join(email, 'password-1')
    const before = await userOf(cookie)
    for (let i = 0; i < 5; i++) await signIn(email, 'wrong-password')
    const blocked = await signIn(email, 'password-1')
    const known = await forgot(email.toUpperCase())
    const unknown = await forgot(address('nobody'))
    const mail = (await mailed(2))[1]
    const done = await reset(tokenOf(mail), 'password-2')
    report({ before: before?.id, blocked, known, unknown, link: linkOf(mail), count: mails.length, done, after: await userOf(cookie),
      again: (await reset(tokenOf(mail), 'password-3')).status, old: (await signIn(email, 'password-1')).status, now: (await signIn(email, 'password-2')).status })
  `)
  assert.ok(r.before)
  // The sixth attempt is refused with the right password, as a wrong one is.
  assert.equal(r.blocked.status, 401)
  assert.equal(r.blocked.json.code, 'INVALID_EMAIL_OR_PASSWORD')
  assert.equal(r.known.status, 200)
  assert.deepEqual(r.unknown, r.known)
  assert.match(r.link, /^http:\/\/127\.0\.0\.1:3101\/reset-password#token=\w+$/)
  assert.equal(r.count, 2)
  assert.equal(r.done.status, 200)
  assert.equal(r.done.cookie, '')
  assert.equal(r.after, null)
  assert.equal(r.again, 400)
  assert.equal(r.old, 401)
  assert.equal(r.now, 200)
})

test('a reset of an unconfirmed account confirms its address', database, () => {
  const r = run(`
    const email = address('fay')
    await signUp(email, 'password-1')
    await mailed(1)
    await forgot(email)
    await reset(tokenOf((await mailed(2))[1]), 'password-2')
    report({ status: (await signIn(email, 'password-2')).status })
  `)
  assert.equal(r.status, 200)
})

test('a password without a symbol is refused by a sign-up and by a reset, whose link still works', database, () => {
  const r = run(`
    const email = address('gil')
    const up = await signUp(address('weak'), 'password11')
    await join(email, 'password-1')
    await forgot(email)
    const token = tokenOf((await mailed(2))[1])
    const weak = await reset(token, 'password11')
    report({ up: up.status, weak, done: (await reset(token, 'password-2')).status, now: (await signIn(email, 'password-2')).status })
  `)
  assert.equal(r.up, 400)
  assert.deepEqual([r.weak.status, r.weak.json.code], [400, 'WEAK_PASSWORD'])
  assert.equal(r.done, 200)
  assert.equal(r.now, 200)
})

test('changing the password keeps this browser signed in and ends the other sessions, whatever the request says', database, () => {
  const r = run(`
    const email = address('kim')
    const { cookie } = await join(email, 'password-1')
    // A password of before the rule still signs in, and can be changed.
    const { hashPassword } = require('better-auth/crypto')
    const { id } = await userOf(cookie)
    await db().$executeRawUnsafe('UPDATE typle_auth_accounts SET password = $1 WHERE user_id = $2', await hashPassword('old password'), id)
    const other = await signIn(email, 'old password')
    const weak = await change('old password', 'password11', cookie)
    const wrong = await change('password-9', 'password-2', cookie)
    const done = await change('old password', 'password-2', cookie, { revokeOtherSessions: false })
    report({ id, weak, wrong, done: done.status, here: (await userOf(done.cookie))?.id, before: await userOf(cookie), other: await userOf(other.cookie),
      signedIn: other.status, old: (await signIn(email, 'old password')).status, now: (await signIn(email, 'password-2')).status })
  `)
  assert.equal(r.signedIn, 200)
  assert.deepEqual([r.weak.status, r.weak.json.code], [400, 'WEAK_PASSWORD'])
  assert.deepEqual([r.wrong.status, r.wrong.json.code], [400, 'INVALID_PASSWORD'])
  assert.equal(r.done, 200)
  assert.equal(r.here, r.id)
  assert.equal(r.before, null)
  assert.equal(r.other, null)
  assert.equal(r.old, 401)
  assert.equal(r.now, 200)
})

test('a wrong current password counts as a failed login, a right one clears them, and nobody signed out changes one', database, () => {
  const r = run(`
    const email = address('lou')
    const joined = await join(email, 'password-1')
    for (let i = 0; i < 4; i++) await change('password-9', 'password-2', joined.cookie)
    const cleared = await change('password-1', 'password-2', joined.cookie)
    const weak = []
    for (let i = 0; i < 6; i++) weak.push((await change('password-2', 'weak', cleared.cookie)).status)
    const wrong = []
    for (let i = 0; i < 5; i++) wrong.push(await change('password-9', 'password-3', cleared.cookie))
    const blocked = await change('password-2', 'password-3', cleared.cookie)
    report({ cleared: cleared.status, weak, wrong, blocked, login: (await signIn(email, 'password-2')).status,
      nobody: (await change('password-2', 'password-3')).status, malformed: (await send('POST', '/change-password', { newPassword: 'password-3' }, cleared.cookie)).status })
  `)
  assert.equal(r.cleared, 200)
  assert.deepEqual(r.weak, Array(6).fill(400))
  // Nothing tells a blocked address from a wrong password.
  for (const answer of r.wrong) assert.deepEqual([answer.status, answer.json.code], [400, 'INVALID_PASSWORD'])
  assert.deepEqual([r.blocked.status, r.blocked.json], [r.wrong[0].status, r.wrong[0].json])
  assert.equal(r.login, 401)
  assert.equal(r.nobody, 401)
  assert.equal(r.malformed, 400)
})

test('failed logins are limited per address and per client, right ones are not', database, () => {
  const r = run(`
    const email = address('gus')
    await join(email, 'password-1')
    const right = []
    for (let i = 0; i < 7; i++) right.push((await signIn(email, 'password-1')).status)
    const unknown = []
    for (let i = 0; i < 6; i++) unknown.push(await signIn(address('none'), 'password-1'))
    ip = 'ip2-' + tag
    for (let i = 0; i < 30; i++) await signIn(address('many' + i), 'password-1')
    const sameClient = (await signIn(email, 'password-1')).status
    ip = 'ip3-' + tag
    report({ right, unknown, sameClient, otherClient: (await signIn(email, 'password-1')).status })
  `)
  assert.deepEqual(r.right, Array(7).fill(200))
  // Nothing tells an unknown address, or a blocked one, from a wrong password.
  for (const answer of r.unknown) assert.deepEqual(answer, r.unknown[0])
  assert.equal(r.unknown[0].status, 401)
  assert.equal(r.sameClient, 401)
  assert.equal(r.otherClient, 200)
})

test('mails are limited: 3 an hour to an address, silently; 5 sign-ups and 10 mails for a client, with 429', database, () => {
  const r = run(`
    const email = address('hal')
    await signUp(email, 'password-1')
    const again = [await resend(email), await resend(email)]
    const third = (await mailed(3))[2]
    // The fourth neither mails nor replaces the account whose link was sent last.
    const fourth = await signUp(email, 'password-9')
    const quiet = [await resend(email), await forgot(email)]
    const count = (await mailed(3)).length
    const opened = await confirm(third, { password: 'password-1' })
    ip = 'ip2-' + tag
    const signUps = []
    for (let i = 0; i < 6; i++) signUps.push((await signUp(address('s' + i), 'password-1')).status)
    ip = 'ip3-' + tag
    const resets = []
    for (let i = 0; i < 11; i++) resets.push((await forgot(address('r' + i))).status)
    report({ again: again.map(a => a.status), fourth, quiet: quiet.map(a => a.status), count, opened: opened.json.status,
      right: (await signIn(email, 'password-1')).status, signUps, resets })
  `)
  assert.deepEqual(r.again, [200, 200])
  assert.equal(r.fourth.status, 200)
  assert.deepEqual(r.fourth.json, { status: true })
  assert.deepEqual(r.quiet, [200, 200])
  assert.equal(r.count, 3)
  assert.equal(r.opened, 'signedIn')
  assert.equal(r.right, 200)
  assert.deepEqual(r.signUps, [200, 200, 200, 200, 200, 429])
  assert.deepEqual(r.resets, [...Array(10).fill(200), 429])
})

test('all mail stops at 80 a day, and a mail that cannot be sent answers the same without telling the address in the log', database, () => {
  const r = run(`
    const logged = []
    console.error = (...args) => logged.push(args.map(String).join(' '))
    resendStatus = 500
    const failed = await signUp(address('ida'), 'password-1')
    await mailed(1)
    const day = new Date().toISOString().slice(0, 10)
    await db().$executeRawUnsafe("UPDATE typle_auth_limits SET count = 80, blocked_until = now() + interval '1 day' WHERE key = $1", 'mail:global:test-' + tag + ':' + day)
    const capped = await signUp(address('jan'), 'password-1')
    report({ failed, capped, count: (await mailed(1)).length, logged })
  `)
  assert.equal(r.failed.status, 200)
  assert.deepEqual([r.capped.status, r.capped.json], [r.failed.status, r.failed.json])
  assert.equal(r.count, 1)
  assert.equal(r.logged.length, 2)
  assert.doesNotMatch(r.logged.join('\n'), /example\.com|token|password-1/)
})

test('without the mail settings none of it is answered', database, () => {
  const r = runAuth({}, `
    const statuses = []
    for (const [method, path] of [['POST', '/sign-up/email'], ['POST', '/sign-in/email'], ['POST', '/send-verification-email'],
      ['POST', '/confirm-email'], ['GET', '/verify-email'], ['POST', '/request-password-reset'], ['POST', '/reset-password'],
      ['POST', '/change-password']]) {
      statuses.push((await auth.handler(new Request(origin + '/api/auth' + path, { method, headers: { Origin: origin } }))).status)
    }
    report(statuses)
  `)
  assert.deepEqual(r, Array(8).fill(404))
})
