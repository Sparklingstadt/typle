import { timingSafeEqual } from 'node:crypto'

// The check of the routes that Vercel Cron calls (vercel.json), with `Authorization: Bearer <CRON_SECRET>`.

/** Whether authorization is `Bearer <secret>`, compared in constant time. A blank secret matches nothing. */
export function cronAuthorized(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization) return false
  const given = Buffer.from(authorization)
  const wanted = Buffer.from(`Bearer ${secret}`)
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}
