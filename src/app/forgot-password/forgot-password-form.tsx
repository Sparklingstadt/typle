"use client"
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormField, FormLink, FormMessage } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { realEmail } from '@/lib/emailLogin'
import { requestPasswordReset } from '@/lib/session'

// Asks for the link that sets a new password. The answer does not tell whether the address has an account.
export default function ForgotPasswordForm() {
  const t = useTranslations('auth')
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState('')
  const [failure, setFailure] = useState<'failed' | 'limited' | null>(null)
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  if (sentTo) return <div className="max-w-sm space-y-4">
    <FormMessage kind="done">{t('forgotPassword.sent', { email: sentTo })}</FormMessage>
    <p><FormLink href="/signin">{t('backToSignIn')}</FormLink></p>
  </div>

  return <form className="max-w-sm space-y-4" method="post" noValidate onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setFailure(null)
    const address = realEmail(email)
    setProblem(address ? '' : t('emailFormat'))
    if (!address) return
    setBusy(true)
    try {
      if (await requestPasswordReset(address) === 'sent') setSentTo(address)
      else setFailure('limited')
    } catch { setFailure('failed') }
    setBusy(false)
  }}>
    <FormField label={t('fields.email')} name="email" type="email" autoComplete="email" value={email}
      onChange={setEmail} error={problem} disabled={busy} />
    <Button type="submit" size="lg" className="w-full" disabled={busy}>{t('forgotPassword.submit')}</Button>
    {failure && <FormMessage kind="error">{t(failure)}</FormMessage>}
    <p><FormLink href="/signin">{t('backToSignIn')}</FormLink></p>
  </form>
}
