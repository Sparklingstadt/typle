// Checks production after `vercel deploy --prod` (docs/release-workflow.md): the last step of the CI's deploy job
// (.github/workflows/ci.yml, since v2.60.6), and `npm run check:production` when the deploy is done by hand. Run once
// the production domain serves the new deployment. Exits 1 when any check fails. It needs no dependencies.
//
// The site is served at typle.sparklingstadt.com (SITE_URL and AUTH_URL). The Vercel domain typle-r-six.vercel.app
// stays for the iPad and Mac apps, which call /api/* there: vercel.json sends its pages to the custom domain. The apps
// can no longer sign in (the app tokens were removed in v2.55.0), so only its pages and /api/* are checked.
const SITE = 'https://typle.sparklingstadt.com'
const LEGACY = 'https://typle-r-six.vercel.app'

const failures = []
function check(ok, message, detail) {
  console.log(`${ok ? 'ok' : 'NG'}  ${message}${ok ? '' : ` (${detail})`}`)
  if (!ok) failures.push(message)
}

/** fetch without following redirects, retried on network errors as curl --retry 3 did. */
async function request(url, init = {}) {
  let error
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(60000), ...init })
    } catch (e) {
      error = e
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)))
    }
  }
  throw error
}

/**
 * The Better Auth checks against site, as {ok, message, detail} results; send is a fetch that does not follow redirects
 * (replaceable, so that tests/checkProduction.test.cjs runs without a network). A POST carries the
 * site's origin as its Origin header, which Better Auth checks.
 */
async function authResults(site, send) {
  const results = []
  const add = (ok, message, detail) => results.push({ ok, message, detail })
  const origin = site
  // Better Auth (src/server/betterAuth.ts): no session for an anonymous visitor (the body is null).
  const session = await send(`${origin}/api/auth/get-session`)
  const sessionBody = await session.text()
  add(session.status === 200 && sessionBody.trim() === 'null',
    `anonymous GET ${origin}/api/auth/get-session answers 200 with null`, `HTTP ${session.status} ${sessionBody}`)

  // Starting a login is a POST that answers GitHub's authorize URL (status 200, {url}), which carries the
  // production callback as its redirect_uri.
  const response = await send(`${origin}/api/auth/sign-in/social`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ provider: 'github', callbackURL: '/' }),
  })
  const body = await response.text()
  let target = null
  try { target = new URL(JSON.parse(body).url) } catch { target = null }
  add(response.status === 200 && target !== null && target.host === 'github.com' && target.pathname === '/login/oauth/authorize' &&
    target.searchParams.get('redirect_uri') === `${origin}/api/auth/callback/github`,
  `POST ${origin}/api/auth/sign-in/social for GitHub answers github.com/login/oauth/authorize with the production callback`,
  `HTTP ${response.status} ${body}`)

  // The email login refuses an address that has no account. It answers 404 when RESEND_API_KEY or TYPLE_MAIL_FROM is missing.
  const email = await send(`${origin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ email: 'check-production@example.com', password: 'not a password' }),
  })
  add(email.status === 401, `POST ${origin}/api/auth/sign-in/email with an unknown address answers 401`, `HTTP ${email.status}`)

  // The development login is off in production.
  const local = await send(`${origin}/api/auth/sign-in/local`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{}' })
  add(local.status === 404, `POST ${origin}/api/auth/sign-in/local answers 404 (the development login is off)`, `HTTP ${local.status}`)

  // The Sparklingstadt ID login is gone (v2.72.0).
  const sid = await send(`${origin}/api/auth/callback/sid`)
  add(sid.status === 404, `${origin}/api/auth/callback/sid answers 404 (the Sparklingstadt ID login is gone)`, `HTTP ${sid.status}`)

  // The Auth.js endpoints are gone.
  for (const path of ['session', 'providers', 'csrf']) {
    const response = await send(`${origin}/api/auth/${path}`)
    add(response.status === 404, `${origin}/api/auth/${path} answers 404 (Auth.js is gone)`, `HTTP ${response.status}`)
  }
  return results
}

async function main() {
  const home = await request(`${SITE}/home`, { redirect: 'follow' })
  check(home.ok, `GET ${SITE}/home succeeds`, `HTTP ${home.status}`)

  const legacyHome = await request(`${LEGACY}/home?from=check`)
  const legacyTarget = legacyHome.headers.get('location')
  check(legacyHome.status === 308 && legacyTarget === `${SITE}/home?from=check`,
    `the Vercel domain sends pages to ${SITE} with HTTP 308 and the query intact`, `HTTP ${legacyHome.status} ${legacyTarget}`)

  for (const origin of [SITE, LEGACY]) {
    const health = await request(`${origin}/api/health`)
    check(health.ok, `GET ${origin}/api/health succeeds (the Route Handler reaches the production DB)`, `HTTP ${health.status}`)
    const workspace = await request(`${origin}/api/workspace`)
    check(workspace.status === 401, `anonymous GET ${origin}/api/workspace answers 401`, `HTTP ${workspace.status}`)
  }

  for (const { ok, message, detail } of await authResults(SITE, request)) check(ok, message, detail)

  if (failures.length) {
    console.error(`\n${failures.length} production check(s) failed`)
    process.exit(1)
  }
  console.log('\nProduction checks passed')
}

if (require.main === module) {
  main().catch(error => {
    console.error(error)
    process.exit(1)
  })
}

module.exports = { authResults, SITE }
