"use client"
import { useEffect, useId, useState } from 'react'
import { Mail } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { IconTile } from '@/components/ui/icon-tile'
import { Switch } from '@/components/ui/switch'
import { isEmailAccount } from '@/lib/emailLogin'
import { useSession } from '@/lib/session'
import { readWeeklyReport, saveWeeklyReport } from '@/lib/weeklyReportClient'

/** The weekly report mail on or off, for an account of the email login: the others have no address to send it to. */
export default function WeeklyReportSettings() {
  const id = useSession().data?.user.id
  // By account, so that one that signs in after another does not see the other's setting.
  return isEmailAccount(id) ? <WeeklyReportSwitch key={id} /> : null
}

function WeeklyReportSwitch() {
  const t = useTranslations('settings.weeklyReport')
  const id = useId()
  // null until the server has told it.
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<'loadFailed' | 'failed' | null>(null)

  useEffect(() => {
    let current = true
    readWeeklyReport().then(value => { if (current) setEnabled(value) }, () => { if (current) setFailure('loadFailed') })
    return () => { current = false }
  }, [])

  const change = async (next: boolean) => {
    const before = enabled
    setEnabled(next)
    setBusy(true)
    setFailure(null)
    try { setEnabled(await saveWeeklyReport(next)) } catch { setEnabled(before); setFailure('failed') }
    setBusy(false)
  }

  return <section aria-labelledby={`${id}-heading`} className="rounded-xl border bg-card p-4 sm:p-5">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 sm:gap-x-4">
      <IconTile icon={Mail} />
      <div className="min-w-0 space-y-1">
        <h2 id={`${id}-heading`} className="font-bold">{t('heading')}</h2>
        <p id={`${id}-description`} className="text-sm text-muted-foreground">{t('description')}</p>
      </div>
    </div>
    <div className="mt-4 flex items-center gap-3 rounded-lg border px-3 py-2.5 sm:ml-14">
      <label htmlFor={`${id}-switch`} className="min-w-0 flex-1 cursor-pointer">
        <span className="block font-medium">{t('label')}</span>
        <span id={`${id}-hint`} className="block text-xs text-muted-foreground">{t('hint')}</span>
      </label>
      <Switch id={`${id}-switch`} checked={enabled ?? false} disabled={enabled === null || busy}
        aria-describedby={`${id}-hint ${id}-description`} onCheckedChange={checked => void change(checked)} />
    </div>
    {failure && <p role="alert" className="mt-3 text-[13px] text-destructive sm:pl-14">{t(failure)}</p>}
  </section>
}
