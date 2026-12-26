import { after } from 'next/server'
import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { prisma } from './database'
import { accountEmail, accountIdFromEmail, betterAuthSettings, githubUser } from './authUser'
import { authPaths } from './authPaths'
import { demoLogin } from './demoLogin'
import { emailLogin, emailLoginOptions, newEmailUser } from './emailLogin'
import { resetDemoWorkspace } from './demoReset'
import { localLogin } from './localLogin'
import { readLoginSettings } from './settings'
import { emailLoginConfigured } from '../lib/emailLogin'
import { githubConfigured } from '../lib/githubLogin'

// `next build` imports every route module without the runtime environment, so it gets placeholders there (the database
// client connects only on its first query). Everywhere else the instance is built from the real environment: a missing
// DATABASE_URL or, in production, a missing secret fails at import.
const building = process.env.NEXT_PHASE === 'phase-production-build'
if (building) process.env.DATABASE_URL ??= 'postgresql://build:build@localhost:5432/build'
const settings = betterAuthSettings(building ? { BETTER_AUTH_SECRET: 'build-time-placeholder-secret-0f3a9c7e51d2b84a', AUTH_URL: 'http://localhost:3000', ...process.env } : process.env)
// Without this Better Auth would fall back to AUTH_SECRET and infer the base URL from requests.
if (!settings) throw new Error('BETTER_AUTH_SECRET must be set, and AUTH_URL must be an http(s) URL')

/**
 * How long the cookie cache serves a session without asking the database: 300 s, the longest another device can still read
 * as signed in after sign-out everywhere. COOKIE_CACHE_SECONDS may only shorten it (the end-to-end tests use 3 s); a value
 * that is not a whole number of seconds from 1 to 300 is ignored.
 */
export function cookieCacheSeconds(value: string | undefined): number {
  const seconds = Number(value)
  return value !== undefined && /^\d+$/.test(value) && seconds >= 1 && seconds <= 300 ? seconds : 300
}

const MONTH_SECONDS = 30 * 24 * 60 * 60
/** The provider's tokens of an account row, cleared before it is written. */
const NO_TOKENS = { accessToken: null, refreshToken: null, idToken: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null }
const origin = settings ? new URL(settings.baseURL).origin : ''
/** Whether the development login is on, read on every request as Auth.js's Credentials provider did. */
const localLoginOn = () => readLoginSettings()?.localLogin === true
/** Whether the shared demo account's login is on (DEMO_LOGIN=1), read on every request. */
const demoLoginOn = () => readLoginSettings()?.demoLogin === true

/** Keeps the server instance alive until work, which is already under way, is done, though the answer has been sent. */
function background(work: Promise<void>): void {
  // Outside a request of Next.js (the unit tests) there is nothing to keep alive.
  try { after(() => work) } catch { /* work goes on by itself */ }
}

/**
 * Better Auth over the app's database, answering /api/auth (src/app/api/auth/[...all]/route.ts): GitHub, an address and
 * a password, the demo account and the development login, each only when configured, and nothing else over HTTP
 * (src/server/authPaths.ts). The user ID is the account ID the logins give (github:<n>, email:<UUID>, demo:shared,
 * github:0 for the local login), which is the owner_id of the account's data. Only the email login keeps a real address;
 * for the others it is made up from the ID (accountEmail), never read from a profile.
 */
export const auth = betterAuth({
  secret: settings?.secret,
  baseURL: settings?.baseURL,
  // Where a login may send the browser back to (callbackURL, errorCallbackURL): a path of this site or a URL at
  // AUTH_URL's origin, nothing else.
  trustedOrigins: [origin],
  // A login that fails without an errorCallbackURL of its own comes back to the sign-in page with ?error=<code>.
  onAPIError: { errorURL: `${origin}/signin` },
  // Better Auth limits /sign-in/* to 3 requests in 10 s for the password logins it guards. Starting a GitHub
  // login checks no secret (GitHub does), so it is limited like the other paths instead, and a few clicks of the login
  // button are not refused.
  //
  // The screens read /get-session on every page load and focus, and the default of 100 per 10 s is kept per IP and path:
  // users behind one address (a school, a NAT) share it, and a 429 makes the screen fall back to signed out. The read
  // checks no secret and the cookie cache answers most of them without the database, so its limit is only a high ceiling.
  // The demo login makes a session row on each request: 20 a minute per address is plenty for a person, and keeps a
  // script from filling the table.
  // The email login has limits of its own in the database (src/server/emailLogin.ts); here it only gets a ceiling that
  // people behind one address do not reach.
  rateLimit: { customRules: { '/sign-in/social': { window: 60, max: 100 }, '/sign-in/demo': { window: 60, max: 20 }, '/get-session': { window: 10, max: 1000 },
    '/sign-in/email': { window: 60, max: 30 }, '/sign-up/email': { window: 60, max: 30 }, '/send-verification-email': { window: 60, max: 30 }, '/confirm-email': { window: 60, max: 30 },
    '/request-password-reset': { window: 60, max: 30 }, '/reset-password': { window: 60, max: 30 }, '/change-password': { window: 60, max: 30 } } },
  ...(emailLoginConfigured() ? emailLoginOptions({ db: prisma, origin, background }) : {}),
  socialProviders: githubConfigured() ? {
    github: {
      clientId: process.env.AUTH_GITHUB_ID ?? '',
      clientSecret: process.env.AUTH_GITHUB_SECRET ?? '',
      // No scope: the app only needs to know who the user is, as before. The address is made up (githubUser).
      disableDefaultScope: true,
      // The name and the picture follow the GitHub profile at each login (the address does not: see databaseHooks).
      overrideUserInfoOnSignIn: true,
      mapProfileToUser: profile => {
        const { id: _id, ...user } = githubUser(profile)
        return user
      },
    },
  } : {},
  plugins: [
    // First, so that no other plugin answers a path it refuses.
    authPaths(localLoginOn, demoLoginOn, emailLoginConfigured),
    localLogin(localLoginOn),
    // The demo account gets its sample when it is first made, without waiting for the day's reset.
    demoLogin(demoLoginOn, () => resetDemoWorkspace(prisma())),
    ...(emailLoginConfigured() ? [emailLogin(prisma)] : []),
  ],
  database: prismaAdapter(prisma(), { provider: 'postgresql' }),
  user: { modelName: 'authUser' },
  session: {
    modelName: 'authSession',
    // A login lasts 30 days from its start and is never extended: no refresh of the row, and the cookie cache (which
    // lets a request skip the database) is short, so a deleted session (sign out everywhere) stops working in 5 minutes.
    expiresIn: MONTH_SECONDS,
    updateAge: MONTH_SECONDS,
    disableSessionRefresh: true,
    cookieCache: { enabled: true, maxAge: cookieCacheSeconds(process.env.COOKIE_CACHE_SECONDS) },
  },
  account: {
    modelName: 'authAccount',
    // One account of typle-r is one login method: Better Auth never links a second.
    accountLinking: { enabled: false },
  },
  verification: { modelName: 'authVerification' },
  databaseHooks: {
    user: {
      create: {
        // Better Auth's OAuth sign-up drops the provider's id and passes only its email, which the providers set to
        // accountEmail(<account ID>): the ID is taken back from it and becomes the user's id.
        before: async (user, context) => {
          // Only the email login's sign-up brings a real address, already checked and lower-cased (src/server/emailLogin.ts).
          if (context?.path === '/sign-up/email') return { data: { ...user, ...newEmailUser(user.email) } }
          const id = accountIdFromEmail(user.email)
          if (!id) throw new Error('A user needs an address made from its account ID (<id>@users.invalid)')
          return { data: { ...user, id, email: accountEmail(id), emailVerified: true } }
        },
      },
      update: {
        // A login copies the provider's name and picture onto the user (overrideUserInfoOnSignIn), and with them its
        // address. A user's address is made from its ID once, at its creation, and never
        // changes; a blank name leaves the name as it is. (undefined is a field the update leaves alone.) The email login
        // confirms an address in the database itself (src/server/emailLogin.ts).
        before: async user => ({
          data: { ...user, email: undefined, emailVerified: undefined, ...(user.name?.trim() ? {} : { name: undefined }) },
        }),
      },
    },
    account: {
      // The app uses no provider token after the login: none of them is kept, so the account row holds only which login
      // belongs to which user.
      create: { before: async account => ({ data: { ...account, ...NO_TOKENS } }) },
      update: { before: async account => ({ data: { ...account, ...NO_TOKENS } }) },
    },
  },
})
