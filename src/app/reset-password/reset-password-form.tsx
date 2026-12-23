"use client"
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormField, FormLink, FormMessage } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { passwordProblem } from '@/lib/emailLogin'
import { resetPassword } from '@/lib/session'

// Sets a new password with the mailed link (/reset-password#token=…). The token is in the fragment, which no server
// receives, and leaves the address bar once it is read, so that it stays in neither the history nor a shared screen.
export default function ResetPasswordForm() {
  const t = useTranslations('auth')
  const token = useRef('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'badLink' | 'failed'>('idle')

  useEffect(() => {
    // Another link opened in the same tab changes only the fragment, so the page is not loaded again.
    const take = () => {
      const found = new URLSearchParams(location.hash.slice(1)).get('token')
      if (!found) return
      token.current = found
      setState('idle')
      history.replaceState(history.state, '', location.pathname + location.search)
    }
    take()
    window.addEventListener('hashchange', take)
    return () => window.removeEventListener('hashchange', take)
  }, [])

  if (state === 'done') return <div className="max-w-sm space-y-4">
    <FormMessage kind="done">{t('resetPassword.done')}</FormMessage>
    <p><FormLink href="/signin">{t('backToSignIn')}</FormLink></p>
  </div>

  const busy = state === 'busy'
  return <form className="max-w-sm space-y-4" method="post" noValidate onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const short = passwordProblem(password)
    setProblem(short ? t('passwordLength') : '')
    if (short) return
    if (!token.current) { setState('badLink'); return }
    setState('busy')
    try { setState(await resetPassword(token.current, password)) } catch { setState('failed') }
  }}>
    <FormField label={t('fields.newPassword')} name="password" type="password" autoComplete="new-password" value={password}
      onChange={setPassword} error={problem} hint={t('fields.passwordHint')} disabled={busy} />
    <Button type="submit" size="lg" className="w-full" disabled={busy}>{t('resetPassword.submit')}</Button>
    {state === 'failed' && <FormMessage kind="error">{t('failed')}</FormMessage>}
    {state === 'badLink' && <>
      <FormMessage kind="error">{t('resetPassword.badLink')}</FormMessage>
      <p><FormLink href="/forgot-password">{t('resetPassword.again')}</FormLink></p>
    </>}
  </form>
}
