"use client"
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormField, FormLink, FormMessage, ResendVerification, withReturnTo } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { passwordProblem, realEmail } from '@/lib/emailLogin'
import { signUpWithEmail } from '@/lib/session'

// Signing up: the form of the address and the length of the password are checked here first. The answer is the same for an
// address that has an account already (its mail says so), so the page only says that a mail was sent.
export default function SignUpForm({ returnTo }: { returnTo: string }) {
  const t = useTranslations('auth')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [problems, setProblems] = useState<{ email?: string, password?: string }>({})
  const [failure, setFailure] = useState<'failed' | 'limited' | null>(null)
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  if (sentTo) return <div className="max-w-sm space-y-4">
    <FormMessage kind="done">{t('signUp.sent', { email: sentTo })}</FormMessage>
    <ResendVerification email={sentTo} returnTo={returnTo} />
  </div>

  return <form className="max-w-sm space-y-4" method="post" noValidate onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setFailure(null)
    const address = realEmail(email)
    const short = passwordProblem(password)
    setProblems({ email: address ? undefined : t('emailFormat'), password: short ? t('passwordLength') : undefined })
    if (!address || short) return
    setBusy(true)
    try {
      if (await signUpWithEmail(address, password, returnTo) === 'sent') setSentTo(address)
      else setFailure('limited')
    } catch { setFailure('failed') }
    setBusy(false)
  }}>
    <FormField label={t('fields.email')} name="email" type="email" autoComplete="email" value={email}
      onChange={setEmail} error={problems.email} hint={t('fields.emailHint')} disabled={busy} />
    <FormField label={t('fields.password')} name="password" type="password" autoComplete="new-password" value={password}
      onChange={setPassword} error={problems.password} hint={t('fields.passwordHint')} disabled={busy} />
    <Button type="submit" size="lg" className="w-full" disabled={busy}>{t('signUp.submit')}</Button>
    {failure && <FormMessage kind="error">{t(failure)}</FormMessage>}
    <p><FormLink href={withReturnTo('/signin', returnTo)}>{t('signUp.haveAccount')}</FormLink></p>
  </form>
}
