"use client"
import { useEffect } from 'react'
import { useLocale } from 'next-intl'
import { isEmailAccount } from '@/lib/emailLogin'
import { useSession } from '@/lib/session'
import { browserTimeZone, saveWeeklyReport } from '@/lib/weeklyReportClient'

const KEY = 'typle-weekly-report-visit'

/**
 * Tells the server the language and the time zone of an account of the email login, which the weekly report mail needs:
 * once per tab, and again when one of them changes. The first time turns the report on; one turned off stays off. A
 * failure is left to the next page that is loaded.
 */
export default function WeeklyReportVisit() {
  const locale = useLocale()
  const id = useSession().data?.user.id
  useEffect(() => {
    if (!isEmailAccount(id)) return
    const visit = JSON.stringify([id, locale, browserTimeZone()])
    // The storage may be closed to the page: then every load tells it, which changes nothing.
    try { if (sessionStorage.getItem(KEY) === visit) return } catch {}
    saveWeeklyReport().then(() => { try { sessionStorage.setItem(KEY, visit) } catch {} }, () => {})
  }, [id, locale])
  return null
}
