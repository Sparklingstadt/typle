import { prisma } from '../../../../server/database'
import { methodNotAllowed } from '../../../../server/response'
import { readLoginSettings } from '../../../../server/settings'
import { answerWeeklyReports, sendWeeklyReports } from '../../../../server/weeklyReportRun'

// /api/weekly-report/send: GET, called by Vercel Cron every day (vercel.json), sends the weekly reports that are due.

/** In seconds. The reports are sent one after another. */
export const maxDuration = 300

export async function GET(request: Request) {
  return answerWeeklyReports(request, () => {
    const settings = readLoginSettings()
    if (!settings) throw new Error('AUTH_URL must be an http(s) URL')
    return sendWeeklyReports({ db: prisma(), origin: settings.origin })
  })
}

const onlyGet = async () => methodNotAllowed(['GET'])

export const HEAD = onlyGet
export const POST = onlyGet
export const PUT = onlyGet
export const PATCH = onlyGet
export const DELETE = onlyGet
// Next.js would answer OPTIONS itself with 204 and every method of this file.
export const OPTIONS = onlyGet
