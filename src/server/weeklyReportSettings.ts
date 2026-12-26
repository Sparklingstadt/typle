import type { Locale } from '../i18n/config'
import { emailLoginConfigured, isEmailAccount } from '../lib/emailLogin'
import { isTimeZone, lastEndedWeek } from '../lib/weeklyReport'
import { signedIn, type ReadSession } from './account'
import type { Db } from './database'
import { mailLocale } from './mail'
import { reportFailure } from './report'
import { jsonContent, sameOrigin } from './request'
import { methodNotAllowed, refuse, reply } from './response'
import { readLoginSettings, type LoginSettings } from './settings'

// Who gets the weekly report mail: /api/account/weekly-report for the signed-in account and /api/unsubscribe for the link
// of the mail. The report is on by default for the accounts of the email login, the only ones with a real address. It
// needs their time zone, so the row is made when the app is opened (a PUT without enabled); one turned off stays off.

/**
 * Saves the language and the time zone of owner, and enabled when it is given; the answer is whether the report is on.
 * A new row, or one turned on again, starts with the week of now: those that have ended count as done, and one that was
 * sent is never made undone. timeZone is null for a browser that cannot name its own: the saved one is kept, or UTC is
 * taken. One statement, so that two visits at once make one row.
 */
export async function saveReportSetting(db: Db, owner: string, { enabled, locale, timeZone }: { enabled?: boolean, locale: Locale, timeZone: string | null },
  now = new Date()): Promise<{ enabled: boolean }> {
  const week = lastEndedWeek(now, timeZone ?? 'UTC')
  const wanted = enabled ?? null
  const [row] = await db.$queryRaw<{ enabled: boolean }[]>`
    INSERT INTO typle_weekly_reports AS r (owner_id, enabled, locale, time_zone, last_week)
    VALUES (${owner}, COALESCE(${wanted}::boolean, true), ${locale}, ${timeZone ?? 'UTC'}, ${week})
    ON CONFLICT (owner_id) DO UPDATE SET
      enabled = COALESCE(${wanted}::boolean, r.enabled), locale = EXCLUDED.locale, time_zone = COALESCE(${timeZone}::text, r.time_zone),
      last_week = CASE WHEN ${wanted}::boolean AND NOT r.enabled THEN GREATEST(r.last_week, EXCLUDED.last_week) ELSE r.last_week END
    RETURNING r.enabled`
  return row
}

/** Turns off the report whose mail carried token; an unknown one changes nothing. */
export async function stopReports(db: Db, token: string): Promise<void> {
  await db.weeklyReportSetting.updateMany({ where: { stopToken: token }, data: { enabled: false } })
}

/**
 * The body of a PUT: exactly timeZone, and enabled when it is to change. null when it is anything else. A time zone the
 * server does not know is null when enabled is given: turning the report off must work in every browser.
 */
async function readChange(request: Request): Promise<{ timeZone: string | null, enabled?: boolean } | null> {
  let body: unknown
  try { body = await request.json() } catch { return null }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const { timeZone, enabled, ...rest } = body as Record<string, unknown>
  if (Object.keys(rest).length || typeof timeZone !== 'string' || (enabled !== undefined && typeof enabled !== 'boolean')) return null
  if (isTimeZone(timeZone)) return { timeZone, enabled }
  return enabled === undefined ? null : { timeZone: null, enabled }
}

/**
 * /api/account/weekly-report: GET reads whether the signed-in account gets the report, PUT saves the time zone and the
 * language of the screen, and enabled when it is given. 404 where the app sends no mail, 403 for the other logins.
 */
export async function answerReportSetting(request: Request, open: () => Db, settings: () => LoginSettings | null = readLoginSettings,
  read?: ReadSession): Promise<Response> {
  if (!emailLoginConfigured()) return refuse(404, 'notFound')
  const login = settings()
  if (!login) return refuse(503, 'authUnavailable')
  const write = request.method === 'PUT'
  if (write && (!sameOrigin(request, login.origin) || !jsonContent(request))) return refuse(403, 'forbiddenRequest')
  const session = await signedIn(request, read)
  if ('refusal' in session) return session.refusal
  const owner = session.user.sub
  if (!isEmailAccount(owner)) return refuse(403, 'forbiddenRequest')
  const change = write ? await readChange(request) : null
  if (write && !change) return refuse(400, 'invalidWorkspace')
  try {
    if (change) return reply(200, await saveReportSetting(open(), owner, { ...change, locale: mailLocale(request) }))
    const row = await open().weeklyReportSetting.findUnique({ where: { ownerId: owner }, select: { enabled: true } })
    return reply(200, { enabled: row?.enabled ?? true })
  } catch (error) {
    reportFailure(request, error, 'weeklyReport.setting')
    return refuse(503, 'databaseUnavailable')
  }
}

const TOKEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/**
 * /api/unsubscribe?token=…, the List-Unsubscribe URL of the mail. A mail program POSTs to it by itself (RFC 8058), so it
 * asks for neither the app's Origin nor a session: the token is the permission, and all it can do is stop these mails.
 * GET, which a program may send only to look at a link, changes nothing and leads to the page with the button.
 */
export async function answerUnsubscribe(request: Request, open: () => Db): Promise<Response> {
  if (!emailLoginConfigured()) return refuse(404, 'notFound')
  if (request.method !== 'GET' && request.method !== 'POST') return methodNotAllowed(['GET', 'POST'])
  const token = new URL(request.url).searchParams.get('token') ?? ''
  if (!TOKEN.test(token)) return refuse(400, 'forbiddenRequest')
  const headers = { 'Cache-Control': 'private, no-store' }
  if (request.method === 'GET') return new Response(null, { status: 303, headers: { ...headers, Location: `/unsubscribe#token=${token}` } })
  try {
    await stopReports(open(), token)
  } catch (error) {
    reportFailure(request, error, 'weeklyReport.unsubscribe')
    return refuse(503, 'databaseUnavailable')
  }
  return new Response(null, { status: 200, headers })
}
