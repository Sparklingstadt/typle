import { prisma } from '../../../../server/database'
import { methodNotAllowed } from '../../../../server/response'
import { answerReportSetting } from '../../../../server/weeklyReportSettings'

// /api/account/weekly-report: GET and PUT of whether the signed-in account gets the weekly report mail.

const answer = (request: Request) => answerReportSetting(request, prisma)

export const GET = answer
export const PUT = answer

const onlyThose = async () => methodNotAllowed(['GET', 'PUT'])

export const HEAD = onlyThose
export const POST = onlyThose
export const PATCH = onlyThose
export const DELETE = onlyThose
// Next.js would answer OPTIONS itself with 204 and every method of this file.
export const OPTIONS = onlyThose
