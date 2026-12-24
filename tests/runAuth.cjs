const { spawnSync } = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')

// The instance is built from the environment (which providers, whether the development login is on), so each of these
// runs it in a process of its own: script runs after `auth` is loaded, with origin, cookiesOf and report() at hand.
const databaseUrl = process.env.TYPLE_TEST_DATABASE_URL
const database = { skip: databaseUrl ? false : 'TYPLE_TEST_DATABASE_URL is not set' }
function runAuth(env, script, prelude = '') {
  const source = `
    require('./tests/register.cjs')
    const origin = 'http://127.0.0.1:3101'
    ${prelude}
    const { auth } = require('./src/server/betterAuth.ts')
    const cookiesOf = response => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
    const report = value => console.log(JSON.stringify(value))
    ;(async () => {
      try { ${script} } finally { await require('./src/server/database.ts').prisma().$disconnect() }
    })().catch(error => { console.error(error); process.exit(1) })
  `
  const childEnv = { ...process.env, DATABASE_URL: databaseUrl, BETTER_AUTH_SECRET: 'better-auth-test-secret-0123456789abcdef',
    AUTH_URL: 'http://127.0.0.1:3101', ...env }
  for (const name of ['AUTH_GITHUB_ID', 'RESEND_API_KEY', 'TYPLE_MAIL_FROM', 'LOCAL_DEVELOPMENT_LOGIN', 'VERCEL', 'NEXT_PHASE']) {
    if (!(name in env)) delete childEnv[name]
  }
  const run = spawnSync(process.execPath, ['-e', source], { cwd: path.join(__dirname, '..'), env: childEnv, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  return JSON.parse(run.stdout.trim().split('\n').at(-1))
}

module.exports = { runAuth, database }
