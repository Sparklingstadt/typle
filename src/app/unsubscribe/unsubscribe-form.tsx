"use client"
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormLink, FormMessage } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { useLinkToken } from '@/lib/useLinkToken'
import { stopWeeklyReport } from '@/lib/weeklyReportClient'

// Stops the weekly report with the link of its mail (/unsubscribe#token=…), without a login. Only the button does it: a
// mail program may open the link by itself to look at it.
export default function UnsubscribeForm() {
  const t = useTranslations('auth.unsubscribe')
  const [state, setState] = useState<'idle' | 'busy' | 'stopped' | 'badLink' | 'failed'>('idle')
  const token = useLinkToken(() => setState('idle'))

  if (state === 'stopped') return <div className="max-w-sm space-y-4">
    <FormMessage kind="done">{t('done')}</FormMessage>
    <p><FormLink href="/settings/general">{t('settings')}</FormLink></p>
  </div>

  return <div className="max-w-sm space-y-4">
    <Button size="lg" disabled={state === 'busy'} onClick={async () => {
      if (!token.current) { setState('badLink'); return }
      setState('busy')
      try { setState(await stopWeeklyReport(token.current)) } catch { setState('failed') }
    }}>{t('submit')}</Button>
    {(state === 'badLink' || state === 'failed') && <>
      <FormMessage kind="error">{t(state)}</FormMessage>
      <p><FormLink href="/settings/general">{t('settings')}</FormLink></p>
    </>}
  </div>
}
