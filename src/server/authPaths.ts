import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { refuse } from './response'

// The paths under /api/auth that are answered over HTTP. Better Auth serves many more endpoints than the app uses
// (session lists, account linking, user updates and deletion); every one not listed here
// answers 404, as an unknown /api/auth path did with Auth.js. The app's server code still calls any of them through
// auth.api, which no HTTP request reaches.

export const AUTH_BASE_PATH = '/api/auth'
/** The development login's endpoint (src/server/localLogin.ts), answered only when it is on. */
export const LOCAL_LOGIN_PATH = '/sign-in/local'
/** The shared demo account's login (src/server/demoLogin.ts), answered only when it is on. */
export const DEMO_LOGIN_PATH = '/sign-in/demo'

/** Each path the logins use, by its method. */
const ALLOWED: ReadonlySet<string> = new Set([
  // The session the screens read, and signing out.
  'GET /get-session',
  'POST /sign-out',
  // A GitHub login starts here and comes back to its callback.
  'POST /sign-in/social',
  'GET /callback/github',
])

/** The paths of the email login (src/server/emailLogin.ts), answered only when it is on. */
const EMAIL_LOGIN: ReadonlySet<string> = new Set([
  'POST /sign-up/email',
  'POST /sign-in/email',
  // The confirmation link, asked for again, and the app's own page it opens (Better Auth's GET /verify-email would
  // confirm a password someone else chose, see confirmEmail).
  'POST /send-verification-email',
  'POST /confirm-email',
  // The reset link leads to the app's own page, so Better Auth's redirect (GET /reset-password/<token>) is not used.
  'POST /request-password-reset',
  'POST /reset-password',
  // The settings' password page, for who is signed in with this login.
  'POST /change-password',
])

/** Whether method and pathname (the URL's, as received) are one /api/auth answers. */
export function authPathAllowed(method: string, pathname: string, settings: { localLogin: boolean, demoLogin?: boolean, emailLogin?: boolean }): boolean {
  if (!pathname.startsWith(`${AUTH_BASE_PATH}/`)) return false
  const path = pathname.slice(AUTH_BASE_PATH.length)
  if (method === 'POST' && path === LOCAL_LOGIN_PATH) return settings.localLogin
  if (method === 'POST' && path === DEMO_LOGIN_PATH) return settings.demoLogin === true
  if (EMAIL_LOGIN.has(`${method} ${path}`)) return settings.emailLogin === true
  return ALLOWED.has(`${method} ${path}`)
}

/**
 * A Better Auth plugin that answers 404 to every HTTP request outside authPathAllowed, before Better Auth routes it, in
 * the form of the app's other 404s. The settings are read on each request, so no login is answered once it is off. A login started with an ID token instead of a redirect to the provider is refused too: the app never
 * starts one so, and the provider's own check (the ID token's audience and nonce) is the whole defence there.
 */
export function authPaths(localLogin: () => boolean, demoLogin: () => boolean = () => false,
  emailLogin: () => boolean = () => false) {
  return {
    id: 'auth-paths',
    onRequest: async (request: Request) => {
      if (authPathAllowed(request.method, new URL(request.url).pathname, { localLogin: localLogin(), demoLogin: demoLogin(), emailLogin: emailLogin() })) return
      return { response: refuse(404, 'notFound') }
    },
    hooks: {
      before: [{
        matcher: ctx => ctx.path === '/sign-in/social' && ctx.request !== undefined,
        handler: createAuthMiddleware(async ctx => {
          if ((ctx.body as { idToken?: unknown } | undefined)?.idToken !== undefined) {
            throw new APIError('BAD_REQUEST', { message: 'A login starts at the provider' })
          }
        }),
      }],
    },
  } satisfies BetterAuthPlugin
}
