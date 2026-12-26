"use client"
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormField, FormLink, FormMessage, withReturnTo } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { isEmailAccount, passwordProblem } from '@/lib/emailLogin'
import { changePassword, useSession } from '@/lib/session'

// Changes the password of an account of the email login. The settings show its tab only to those; anyone else who opens
// the page is told why there is nothing to change.
export default function PasswordForm() {
  const t = useTranslations('auth')
  const { data: session, status, update } = useSession()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [problems, setProblems] = useState<{ current?: string, next?: string }>({})
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'refused' | 'signedOut' | 'failed'>('idle')

  if (status === 'loading') return <Skeleton className="h-52 max-w-sm" />
  if (!session || state === 'signedOut') return <div className="space-y-4">
    <p className="text-sm">{t('changePassword.signedOut')}</p>
    <p><FormLink href={withReturnTo('/signin', '/settings/password')}>{t('backToSignIn')}</FormLink></p>
  </div>
  if (!isEmailAccount(session.user.id)) return <p className="text-sm">{t('changePassword.otherLogin')}</p>

  const busy = state === 'busy'
  return <form className="max-w-sm space-y-4" method="post" noValidate onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setState('idle')
    const weak = passwordProblem(next)
    setProblems({ current: current ? undefined : t('changePassword.currentMissing'), next: weak ? t('passwordRule') : undefined })
    if (!current || weak) return
    setState('busy')
    try {
      const outcome = await changePassword(current, next)
      setState(outcome)
      if (outcome === 'done') { setCurrent(''); setNext('') }
      if (outcome === 'signedOut') await update()
    } catch { setState('failed') }
  }}>
    <FormField label={t('fields.currentPassword')} name="current-password" type="password" autoComplete="current-password" value={current}
      onChange={setCurrent} error={problems.current} disabled={busy} />
    <FormField label={t('fields.newPassword')} name="new-password" type="password" autoComplete="new-password" value={next}
      onChange={setNext} error={problems.next} hint={t('fields.passwordHint')} disabled={busy} />
    <Button type="submit" size="lg" className="w-full" disabled={busy}>{t('changePassword.submit')}</Button>
    {state === 'done' && <FormMessage kind="done">{t('changePassword.done')}</FormMessage>}
    {state === 'refused' && <FormMessage kind="error">{t('changePassword.refused')}</FormMessage>}
    {state === 'failed' && <FormMessage kind="error">{t('failed')}</FormMessage>}
    <p><FormLink href="/forgot-password">{t('signIn.forgotPassword')}</FormLink></p>
  </form>
}
