import { prisma } from '../../../server/database'
import { answerUnsubscribe } from '../../../server/weeklyReportSettings'

// /api/unsubscribe: the List-Unsubscribe URL of the weekly report mail. answerUnsubscribe answers 405 to the methods it
// does not serve.

const answer = (request: Request) => answerUnsubscribe(request, prisma)

export const GET = answer
export const HEAD = answer
export const POST = answer
export const PUT = answer
export const PATCH = answer
export const DELETE = answer
// Next.js would answer OPTIONS itself with 204 and every method of this file.
export const OPTIONS = answer
