import { defaultLocale, isLocale } from '../i18n/config'
import { ACCOUNT_PREFIX, emailLoginConfigured } from '../lib/emailLogin'
import { followed } from '../lib/packs/catalog'
import { addDaysTo, lastEndedWeek, weeklyReport, zonedDay, type WeeklyReport } from '../lib/weeklyReport'
import { decodeDocument } from '../lib/workspaceDocument'
import { cronAuthorized } from './cron'
import type { Db } from './database'
import { countHit, LIMITS, undoHit } from './limits'
import { MailRefused, sendMail } from './mail'
import { reportFailure } from './report'
import { methodNotAllowed, refuse, reply } from './response'
import { weeklyReportMail } from './weeklyReportMail'
import { readWorkspace } from './workspace'

// Sending the weekly reports, every day at 22:00 UTC (vercel.json's cron calls GET /api/weekly-report/send), which is
// Monday morning in Japan. Each run mails the latest week that is over where the reader is, to those who have not had it:
// so the time zones behind Japan, the mails over the day's cap and those Resend refused are left to the next day's run.

/** What a run did: mails sent, weeks without practice, accounts that failed, and whether some were left for the next run. */
export type RunResult = { sent: number, empty: number, failed: number, left: boolean }

/** How long a run begins with new accounts: under the route's maxDuration (300 s), with time to finish the one it is at. */
const BUDGET_MS = 240_000

/** The report of an account's saved data; null when nothing was practised in the week. */
async function reportOf(db: Db, owner: string, week: string, timeZone: string): Promise<WeeklyReport | null> {
  const saved = await readWorkspace(db, owner)
  if (!saved) return null
  // As the app reads it: a followed pack is saved without its words.
  const { lists } = followed(decodeDocument({ lists: saved.lists, packs: saved.packs, devices: saved.devices, interests: saved.interests ?? undefined }))
  return weeklyReport(lists, week, timeZone)
}

export async function sendWeeklyReports({ db, origin, send = sendMail, now = new Date(), budgetMs = BUDGET_MS }: {
  db: Db, origin: string, send?: typeof sendMail, now?: Date, budgetMs?: number,
}): Promise<RunResult> {
  const until = Date.now() + budgetMs
  const result: RunResult = { sent: 0, empty: 0, failed: 0, left: false }
  const day = now.toISOString().slice(0, 10)
  const scope = process.env.TYPLE_MAIL_CAP_SCOPE ?? ''
  const weekly = LIMITS.weeklyDaily(scope, day), daily = LIMITS.mailDaily(scope, day)

  // No time zone is more than a day ahead of UTC, so no week that is over anywhere starts later than this.
  const latest = addDaysTo(zonedDay(now, 'UTC'), -6)
  const rows = await db.weeklyReportSetting.findMany({
    where: { enabled: true, lastWeek: { lt: latest }, ownerId: { startsWith: ACCOUNT_PREFIX }, user: { emailVerified: true } },
    orderBy: [{ lastWeek: 'asc' }, { createdAt: 'asc' }],
    include: { user: { select: { email: true } } },
  })
  for (const { ownerId, lastWeek, timeZone, locale, stopToken, user } of rows) {
    try {
      const week = lastEndedWeek(now, timeZone)
      if (week <= lastWeek) continue
      if (Date.now() >= until) { result.left = true; break }
      /** Moves the account from one week to another, unless another run did or the report was turned off. */
      const move = async (from: string, to: string) =>
        (await db.weeklyReportSetting.updateMany({ where: { ownerId, enabled: true, lastWeek: from }, data: { lastWeek: to } })).count > 0

      const report = await reportOf(db, ownerId, week, timeZone)
      if (!report) {
        if (await move(lastWeek, week)) result.empty++
        continue
      }
      const mail = weeklyReportMail(report, isLocale(locale) ? locale : defaultLocale, {
        home: `${origin}/home`, stop: `${origin}/unsubscribe#token=${stopToken}`, oneClick: `${origin}/api/unsubscribe?token=${stopToken}`,
      })
      if (!(await countHit(db, weekly, now)).counted) { result.left = true; break }
      if (!(await countHit(db, daily, now)).counted) {
        await undoHit(db, weekly.key, now)
        result.left = true
        break
      }
      // Taken before the mail goes, so that two runs at once cannot both send it.
      if (!await move(lastWeek, week)) {
        await undoHit(db, weekly.key, now)
        await undoHit(db, daily.key, now)
        continue
      }
      try {
        await send(user.email, mail)
        result.sent++
      } catch (error) {
        // Not sent for certain: the next day's run tries again. After any other failure it may have arrived, and a week
        // that is missing once is better than one that comes twice.
        if (error instanceof MailRefused) await move(week, lastWeek)
        throw error
      }
    } catch (error) {
      result.failed++
      // Only the kind of error: its message may quote the account's data.
      console.error('weekly report: a report was not sent:', error instanceof MailRefused ? error.message : error instanceof Error ? error.name : 'unknown')
      if (error instanceof MailRefused && error.status === 429) { result.left = true; break }
    }
  }
  return result
}

/**
 * GET /api/weekly-report/send, which Vercel Cron calls with `Authorization: Bearer <CRON_SECRET>`: 401 without that
 * secret, 404 where the app sends no mail, else the run and what it did.
 */
export async function answerWeeklyReports(request: Request, run: () => Promise<RunResult>,
  env: Record<string, string | undefined> = process.env): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(['GET'])
  if (!cronAuthorized(request.headers.get('authorization'), env.CRON_SECRET)) return refuse(401, 'loginRequired')
  if (!emailLoginConfigured(env)) return refuse(404, 'notFound')
  try {
    return reply(200, await run())
  } catch (error) {
    reportFailure(request, error, 'weeklyReport.send')
    return refuse(503, 'databaseUnavailable')
  }
}
