import { randomUUID } from 'node:crypto'
import { BASE_ERROR_CODES, type BetterAuthOptions, type BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthEndpoint, createAuthMiddleware, formCsrfMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api'
import { expireCookie, setSessionCookie } from 'better-auth/cookies'
import { verifyJWT } from 'better-auth/crypto'
import { ACCOUNT_PREFIX, isEmailAccount, PASSWORD_MAX, PASSWORD_MIN, passwordProblem, realEmail } from '../lib/emailLogin'
import { returnPath } from '../lib/returnPath'
import type { Db } from './database'
import { clearHits, clientIp, countHit, LIMITS, pruneLimits, undoHit, type Limit } from './limits'
import { mailLocale, registeredMail, resetMail, sendMail, verifyMail, type Mail } from './mail'

// The login with an email address and a password, on Better Auth's own (sign-up, confirmation, reset, scrypt). What is
// added here: the form of the address, the limits (src/server/limits.ts), the replacement of an account nobody
// confirmed, the confirmation itself (confirmEmail), and mails that are sent after the answer. No answer tells whether an address has an account: signing up,
// asking for a reset and asking for the link again answer the same either way.

const SIGN_UP = '/sign-up/email'
const SIGN_IN = '/sign-in/email'
const RESET_REQUEST = '/request-password-reset'
const RESEND = '/send-verification-email'
const CONFIRM = '/confirm-email'
const RESET = '/reset-password'
const CHANGE = '/change-password'

const CONFIRM_SECONDS = 24 * 60 * 60

const now = () => new Date()

/** The fields of a new user of this login: a fresh account ID, and the name before the @; nothing the client sent. */
export function newEmailUser(email: string) {
  return { id: `${ACCOUNT_PREFIX}${randomUUID()}`, email, name: email.split('@')[0], image: null, emailVerified: false }
}

/**
 * Sends mail without making the answer wait, so that neither its time nor a failure tells whether the address has an
 * account; background keeps the server alive until it is done. Counts it in the day's cap of all mail first.
 */
function mailer(db: () => Db, background: (work: Promise<void>) => void) {
  return (to: string, mail: Mail): Promise<void> => {
    const deliver = async () => {
      const cap = LIMITS.mailDaily(process.env.TYPLE_MAIL_CAP_SCOPE ?? '', now().toISOString().slice(0, 10))
      if (!(await countHit(db(), cap)).counted) throw new Error('the mails of the day are used up')
      await sendMail(to, mail)
      await pruneLimits(db())
    }
    // Only the message: the errors of mail.ts and this one name neither the address nor the link.
    background(deliver().catch(error => console.error('email login: a mail was not sent:', error instanceof Error ? error.message : 'unknown')))
    return Promise.resolve()
  }
}

/** Better Auth's options of this login. origin is the site's, for the links in the mails. */
export function emailLoginOptions({ db, origin, background }: {
  db: () => Db, origin: string, background: (work: Promise<void>) => void,
}) {
  const send = mailer(db, background)
  return {
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: 30 * 60,
      revokeSessionsOnPasswordReset: true,
      // The token is in the fragment, which reaches neither the server's logs nor the analytics.
      sendResetPassword: ({ user, token }, request) =>
        send(user.email, resetMail(mailLocale(request), `${origin}/reset-password#token=${token}`)),
      onExistingUserSignUp: ({ user }, request) => send(user.email, registeredMail(mailLocale(request), `${origin}/signin`)),
      // The link reached the address, which confirms it, and its owner may sign in at once after failed attempts.
      onPasswordReset: async ({ user }) => {
        await db().authUser.update({ where: { id: user.id }, data: { emailVerified: true } })
        await clearHits(db(), LIMITS.loginFailEmail(user.email).key)
      },
    },
    emailVerification: {
      expiresIn: CONFIRM_SECONDS,
      // To the app's own page, which asks confirmEmail below; Better Auth's GET /verify-email is not answered. Its url
      // carries the page to come back to.
      sendVerificationEmail: ({ user, url, token }, request) => {
        const returnTo = returnPath(new URL(url).searchParams.get('callbackURL') ?? undefined)
        return send(user.email, verifyMail(mailLocale(request), `${origin}/verified?returnTo=${encodeURIComponent(returnTo)}#token=${token}`))
      },
    },
  } satisfies Pick<BetterAuthOptions, 'emailAndPassword' | 'emailVerification'>
}

type CookieContext = Parameters<typeof expireCookie>[0]
/** The cookie that names the account this browser signed up, as long as its link is valid. */
const signupCookie = (ctx: CookieContext) => ctx.context.createAuthCookie('signup', { maxAge: CONFIRM_SECONDS })

/** Remembers the account in this browser; one that was not made gets an ID that leads to none, so that the answers look alike. */
async function rememberSignup(ctx: CookieContext, userId: string = `${ACCOUNT_PREFIX}${randomUUID()}`) {
  const cookie = signupCookie(ctx)
  await ctx.setSignedCookie(cookie.name, userId, ctx.context.secret, cookie.attributes)
}

/** A Better Auth plugin with the checks before and after its email endpoints, and the endpoint that confirms an address. */
export function emailLogin(db: () => Db) {
  const tooMany = () => new APIError('TOO_MANY_REQUESTS', { message: 'Too many requests' })
  const refused = () => APIError.from('UNAUTHORIZED', BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD)
  const weak = () => new APIError('BAD_REQUEST', { message: 'The new password does not meet the rule', code: 'WEAK_PASSWORD' })
  const ipOf = (request: Request | undefined) => request ? clientIp(request) : 'unknown'

  /** Counts a hit of the client and one of the address: which of the two refused it, or null when both allowed it. */
  const reserve = async (client: Limit, address: Limit): Promise<'client' | 'address' | null> => {
    if (!(await countHit(db(), client)).counted) return 'client'
    if ((await countHit(db(), address)).counted) return null
    // A blocked address does not use up the client's share.
    await undoHit(db(), client.key)
    return 'address'
  }

  return {
    id: 'email-login',
    endpoints: {
      /**
       * Confirms an address with the token of a mailed link, and signs in. The link only shows who has the mailbox:
       * someone else may have chosen the password of the account it names, and would share the account with its owner
       * once it is confirmed. So the browser must be the one that signed this account up, or the password must come
       * with the token; else the answer asks for it ('password'). Who does not know it sets a new one by a reset.
       */
      confirmEmail: createAuthEndpoint(CONFIRM, {
        method: 'POST', use: [formCsrfMiddleware],
      }, async ctx => {
        const badLink = () => APIError.from('BAD_REQUEST', BASE_ERROR_CODES.INVALID_TOKEN)
        const { token, password } = (ctx.body ?? {}) as { token?: unknown, password?: unknown }
        if (typeof token !== 'string') throw badLink()
        const claims = await verifyJWT<{ email?: unknown, userId?: unknown, updateTo?: unknown }>(token, ctx.context.secret)
        if (typeof claims?.userId !== 'string' || typeof claims.email !== 'string' || claims.updateTo !== undefined) throw badLink()
        const user = await ctx.context.internalAdapter.findUserById(claims.userId)
        if (!user?.id.startsWith(ACCOUNT_PREFIX) || user.email !== claims.email) throw badLink()
        if (user.emailVerified) return ctx.json({ status: 'confirmed' as const })

        if (typeof password === 'string') {
          const ip = ipOf(ctx.request)
          if (await reserve(LIMITS.loginFailIp(ip), LIMITS.loginFailEmail(user.email))) throw refused()
          const account = (await ctx.context.internalAdapter.findAccounts(user.id)).find(({ providerId }) => providerId === 'credential')
          if (!account?.password || !await ctx.context.password.verify({ hash: account.password, password })) throw refused()
          await clearHits(db(), LIMITS.loginFailEmail(user.email).key)
          await undoHit(db(), LIMITS.loginFailIp(ip).key)
        } else if (await ctx.getSignedCookie(signupCookie(ctx).name, ctx.context.secret) !== user.id) {
          return ctx.json({ status: 'password' as const })
        }

        // Another sign-up may have replaced the account since it was read.
        const { count } = await db().authUser.updateMany({ where: { id: user.id }, data: { emailVerified: true } })
        if (count === 0) throw badLink()
        const session = await ctx.context.internalAdapter.createSession(user.id)
        await setSessionCookie(ctx, { session, user: { ...user, emailVerified: true } })
        expireCookie(ctx, signupCookie(ctx))
        return ctx.json({ status: 'signedIn' as const })
      }),
    },
    hooks: {
      before: [{
        matcher: ctx => ctx.path !== undefined && [SIGN_UP, SIGN_IN, RESET_REQUEST, RESEND].includes(ctx.path),
        handler: createAuthMiddleware(async ctx => {
          const body = ctx.body as { email?: unknown, password?: unknown } | undefined
          const email = typeof body?.email === 'string' ? realEmail(body.email) : null
          if (!email) throw APIError.from('BAD_REQUEST', BASE_ERROR_CODES.INVALID_EMAIL)
          const ip = ipOf(ctx.request)

          if (ctx.path === SIGN_IN) {
            // Counted before the password is checked, so that attempts sent together cannot pass the limit; a right
            // password takes it back below.
            if (await reserve(LIMITS.loginFailIp(ip), LIMITS.loginFailEmail(email))) throw refused()
            return { context: { body: { ...body, email } } }
          }

          if (ctx.path === SIGN_UP) {
            // A password Better Auth will refuse must not count, nor replace the account below.
            if (typeof body?.password !== 'string' || passwordProblem(body.password)) {
              throw APIError.from('BAD_REQUEST', BASE_ERROR_CODES.INVALID_PASSWORD)
            }
            if (!(await countHit(db(), LIMITS.signupIp(ip))).counted) throw tooMany()
          }
          const full = await reserve(LIMITS.mailIp(ip), LIMITS.mailTarget(email))
          if (full === 'client') throw tooMany()
          // The address has had its mails of the hour: nothing is done, and the answer does not say so.
          if (full === 'address') {
            if (ctx.path === SIGN_UP) await rememberSignup(ctx)
            return ctx.json({ status: true })
          }
          if (ctx.path === SIGN_UP) {
            // An account whose address was never confirmed may be someone else's attempt: it goes with its password,
            // and with it the link sent for it, which names its user ID.
            await db().authUser.deleteMany({ where: { email, emailVerified: false, id: { startsWith: ACCOUNT_PREFIX } } })
          }
          const context = { body: { ...body, email, name: '' } }
          if (ctx.path !== RESEND) return { context }
          // Better Auth mails the link only to the address of the session, if there is one; a visitor signed in to
          // another account (the shared demo) asks for that of a new one. So it sees no session.
          return { context: { ...context, headers: new Headers({ cookie: '' }) } }
        }),
      }, {
        // Better Auth itself checks only the length of a new password.
        matcher: ctx => ctx.path === RESET || ctx.path === CHANGE,
        handler: createAuthMiddleware(async ctx => {
          const { newPassword, currentPassword } = (ctx.body ?? {}) as { newPassword?: unknown, currentPassword?: unknown }
          if (typeof newPassword !== 'string' || passwordProblem(newPassword)) throw weak()
          if (ctx.path === RESET) return
          if (typeof currentPassword !== 'string') throw APIError.from('BAD_REQUEST', BASE_ERROR_CODES.INVALID_PASSWORD)
          const user = (await getSessionFromCtx(ctx, { disableCookieCache: true }))?.user
          // Better Auth refuses who is not signed in, and an account without a password.
          if (!user || !isEmailAccount(user.id)) return
          // A stolen session must not try passwords without end: a wrong one counts as a failed login, and is counted
          // before the check, as there.
          if (await reserve(LIMITS.loginFailIp(ipOf(ctx.request)), LIMITS.loginFailEmail(user.email))) {
            throw APIError.from('BAD_REQUEST', BASE_ERROR_CODES.INVALID_PASSWORD)
          }
          // The other sessions always end, whatever the request says.
          return { context: { body: { newPassword, currentPassword, revokeOtherSessions: true } } }
        }),
      }],
      after: [{
        // One answer for a new address, one that has an account and one past its limit.
        matcher: ctx => ctx.path === SIGN_UP || ctx.path === RESET_REQUEST,
        handler: createAuthMiddleware(async ctx => {
          const { returned } = ctx.context
          if (isAPIError(returned)) return
          if (ctx.path === SIGN_UP) {
            // For an address that has an account Better Auth answers a made-up user, whose ID is not of this form.
            const id = (returned as { user?: { id?: unknown } } | undefined)?.user?.id
            await rememberSignup(ctx, typeof id === 'string' && id.startsWith(ACCOUNT_PREFIX) ? id : undefined)
          }
          return ctx.json({ status: true })
        }),
      }, {
        matcher: ctx => ctx.path === SIGN_IN,
        handler: createAuthMiddleware(async ctx => {
          const { returned } = ctx.context
          // The password was right, though the address may still have to be confirmed.
          if (isAPIError(returned) && returned.body?.code !== BASE_ERROR_CODES.EMAIL_NOT_VERIFIED.code) return
          const email = realEmail(String((ctx.body as { email?: unknown }).email))
          if (!email) return
          await clearHits(db(), LIMITS.loginFailEmail(email).key)
          await undoHit(db(), LIMITS.loginFailIp(ipOf(ctx.request)).key)
        }),
      }, {
        matcher: ctx => ctx.path === CHANGE,
        handler: createAuthMiddleware(async ctx => {
          const { returned } = ctx.context
          const email = isAPIError(returned) ? undefined : (returned as { user?: { email?: string } } | undefined)?.user?.email
          if (!email) return
          await clearHits(db(), LIMITS.loginFailEmail(email).key)
          await undoHit(db(), LIMITS.loginFailIp(ipOf(ctx.request)).key)
          // Not the token of the new session, which only its HttpOnly cookie holds.
          return ctx.json({ status: true })
        }),
      }],
    },
  } satisfies BetterAuthPlugin
}
