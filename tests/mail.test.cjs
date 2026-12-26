require('./register.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const { emailLoginConfigured } = require('../src/lib/emailLogin.ts')
const { locales } = require('../src/i18n/config.ts')
const { verifyMail, resetMail, registeredMail, sendMail, mailLocale, MailRefused } = require('../src/server/mail.ts')

// The mails of the email login (src/server/mail.ts): their texts in every language, and sending them with Resend.
const link = 'https://typle.example/secret-link'

test('the email login is offered only when both the Resend key and the sender are set', () => {
  assert.equal(emailLoginConfigured({ RESEND_API_KEY: 'k', TYPLE_MAIL_FROM: 'Typle <a@example.com>' }), true)
  assert.equal(emailLoginConfigured({ RESEND_API_KEY: 'k', TYPLE_MAIL_FROM: '' }), false)
  assert.equal(emailLoginConfigured({ TYPLE_MAIL_FROM: 'a@example.com' }), false)
  assert.equal(emailLoginConfigured({}), false)
})

test('every mail has a subject and its link once, in every language', () => {
  for (const make of [verifyMail, resetMail, registeredMail]) {
    const subjects = new Set()
    for (const locale of locales) {
      const { subject, text } = make(locale, link)
      subjects.add(subject)
      assert.equal(text.split(link).length, 2, `${make.name} ${locale}`)
      assert.doesNotMatch(text, /[{}]/)
    }
    assert.equal(subjects.size, locales.length)
  }
})

test('a mail is written in the language of the screen, Japanese by default', () => {
  const request = cookie => new Request('http://localhost/', cookie ? { headers: { cookie } } : {})
  assert.equal(mailLocale(request('a=b; NEXT_LOCALE=fr')), 'fr')
  assert.equal(mailLocale(request('NEXT_LOCALE=zh-TW; a=b')), 'zh-TW')
  assert.equal(mailLocale(request('NEXT_LOCALE=xx')), 'ja')
  assert.equal(mailLocale(request('XNEXT_LOCALE=fr')), 'ja')
  assert.equal(mailLocale(request()), 'ja')
  assert.equal(mailLocale(undefined), 'ja')
})

async function withResend(status, work) {
  const seen = []
  const server = http.createServer((request, response) => {
    let data = ''
    request.on('data', chunk => { data += chunk })
    request.on('end', () => {
      seen.push({ authorization: request.headers.authorization, mail: JSON.parse(data) })
      response.writeHead(status).end(data)
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const names = ['RESEND_API_KEY', 'TYPLE_MAIL_FROM', 'TYPLE_RESEND_URL']
  const before = names.map(name => process.env[name])
  Object.assign(process.env, { RESEND_API_KEY: 'test-key', TYPLE_MAIL_FROM: 'Typle <no-reply@example.com>',
    TYPLE_RESEND_URL: `http://127.0.0.1:${server.address().port}/emails` })
  try { await work(seen) } finally {
    names.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i] })
    server.close()
    server.closeAllConnections()
  }
}

test('a mail goes to Resend as plain text, from the configured sender', async () => {
  await withResend(200, async seen => {
    await sendMail('a@example.com', { subject: 'S', text: 'T' })
    assert.deepEqual(seen, [{ authorization: 'Bearer test-key',
      mail: { from: 'Typle <no-reply@example.com>', to: ['a@example.com'], subject: 'S', text: 'T' } }])
  })
})

test('a refused mail fails without telling the address, the text or the link', async () => {
  await withResend(500, async () => {
    await assert.rejects(sendMail('someone@example.com', { subject: 'Subject', text: `open ${link}` }), error => {
      assert.match(error.message, /500/)
      assert.doesNotMatch(`${error.stack}`, /someone|Subject|secret-link|test-key/)
      return true
    })
  })
})

test('the HTML and the headers of a mail are sent when it has them', async () => {
  await withResend(200, async seen => {
    const mail = { subject: 'S', text: 'T', html: '<p>T</p>', headers: { 'List-Unsubscribe': '<https://typle.example/stop>' } }
    await sendMail('a@example.com', mail)
    assert.deepEqual(seen[0].mail, { from: 'Typle <no-reply@example.com>', to: ['a@example.com'], ...mail })
  })
})

test('a refusal of Resend is told apart from a mail that may have arrived', async () => {
  await withResend(429, async () => {
    await assert.rejects(sendMail('a@example.com', { subject: 'S', text: 'T' }), error => error instanceof MailRefused && error.status === 429)
    process.env.TYPLE_RESEND_URL = 'http://127.0.0.1:1/emails'
    await assert.rejects(sendMail('a@example.com', { subject: 'S', text: 'T' }), error => !(error instanceof MailRefused))
  })
})
