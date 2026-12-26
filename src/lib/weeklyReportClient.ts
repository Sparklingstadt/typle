import { api } from './api'

// Whether the signed-in account gets the weekly report mail, as the screens ask the server (src/server/weeklyReportSettings.ts).

const PATH = '/api/account/weekly-report'

/** The time zone of this browser, by which the server tells when the reader's week is over. */
export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export async function readWeeklyReport(): Promise<boolean> {
  return (await api<{ enabled: boolean }>(PATH)).enabled
}

/**
 * Tells the server this browser's time zone (and, by its cookie, the language), and turns the report on or off when
 * enabled is given. Resolves with whether the report is on.
 */
export async function saveWeeklyReport(enabled?: boolean): Promise<boolean> {
  return (await api<{ enabled: boolean }>(PATH, { method: 'PUT', body: { timeZone: browserTimeZone(), enabled } })).enabled
}

/** Turns off the report whose mail carried token, without a login. */
export async function stopWeeklyReport(token: string): Promise<'stopped' | 'badLink'> {
  const response = await fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, { method: 'POST', cache: 'no-store' })
  if (response.status === 400) return 'badLink'
  if (!response.ok) throw new Error(`unsubscribe answered ${response.status}`)
  return 'stopped'
}
