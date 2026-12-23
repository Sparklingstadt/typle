"use client"
import { useState } from 'react'
import { LogIn, UserRound } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { FormField, FormLink, FormMessage, ResendVerification, withReturnTo } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { realEmail } from '@/lib/emailLogin'
import { signInDemo, signInWithEmail, signInWithGitHub } from '@/lib/session'

type Failure = 'failed' | 'refused' | 'limited' | 'unverified'

// The sign-in: an address and a password, GitHub, and the shared demo account for visitors who have no account.
export default function SignInForm({ returnTo, email, github, demo, authError }: {
  returnTo: string, email: boolean, github: boolean, demo: boolean, authError: boolean,
}) {
  const t = useTranslations('account')
  const auth = useTranslations('auth')
  const errors = useTranslations('errors')
  const [address, setAddress] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  // A login that could not start, or that Better Auth sent back here, is one message ('failed'); 'refused' does not tell
  // whether the address, the password or a pause after failures is the cause.
  const [failure, setFailure] = useState<Failure | null>(authError ? 'failed' : null)
  // The address whose password was right but which is still to be confirmed: the field may be changed afterwards.
  const [unverified, setUnverified] = useState('')

  /** Goes to the provider; on success the page is gone, so the buttons stay busy. */
  const start = (signIn: (returnTo: string) => Promise<void>) => async () => {
    setBusy(true)
    setFailure(null)
    try { await signIn(returnTo) } catch { setFailure('failed'); setBusy(false) }
  }

  const message = failure && <>
    <FormMessage kind="error">{failure === 'failed' ? t('signInFailed') : failure === 'limited' ? auth('limited') : auth(`signIn.${failure}`)}</FormMessage>
    {failure === 'unverified' && <ResendVerification key={unverified} email={unverified} returnTo={returnTo} />}
  </>

  return <div className="max-w-sm space-y-4">
    {email && <form className="space-y-4" method="post" noValidate onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      // Read from the fields, not from the state: a password manager may have filled them before React ran.
      const values = new FormData(event.currentTarget)
      const typed = { email: String(values.get('email')), password: String(values.get('password')) }
      setAddress(typed.email)
      setPassword(typed.password)
      setFailure(null)
      const email = realEmail(typed.email)
      setProblem(email ? '' : auth('emailFormat'))
      if (!email) return
      setBusy(true)
      try {
        const result = await signInWithEmail(email, typed.password, returnTo)
        if (result === 'signedIn') return
        if (result === 'unverified') setUnverified(email)
        setFailure(result)
      } catch { setFailure('failed') }
      setBusy(false)
    }}>
      <FormField label={auth('fields.email')} name="email" type="email" autoComplete="email" value={address} onChange={setAddress} error={problem} disabled={busy} />
      <FormField label={auth('fields.password')} name="password" type="password" autoComplete="current-password"
        value={password} onChange={setPassword} disabled={busy} />
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{auth('signIn.submit')}</Button>
      {message}
      <p className="flex flex-wrap justify-between gap-x-4 gap-y-1">
        <FormLink href={withReturnTo('/signup', returnTo)}>{auth('signIn.signUp')}</FormLink>
        <FormLink href="/forgot-password">{auth('signIn.forgotPassword')}</FormLink>
      </p>
    </form>}
    {github && <Button size="lg" className="w-full" variant={email ? 'outline' : 'default'} disabled={busy} onClick={start(signInWithGitHub)}>
      <LogIn aria-hidden="true" />{t('signInWithGitHub')}
    </Button>}
    {(email || github) && <p className="text-xs text-muted-foreground">{t('signInNote')}</p>}
    {/* The demo account is shared, and put back every day (src/server/demoReset.ts): the note says so before it is used. */}
    {/* A grey panel sets the shared demo account apart from the other logins. */}
    {demo && <div className="space-y-2 rounded-lg bg-muted p-4">
      <Button size="lg" className="w-full" variant="outline" disabled={busy} onClick={start(signInDemo)}>
        <UserRound aria-hidden="true" />{t('signInDemo')}
      </Button>
      <p className="text-xs text-muted-foreground">{t('demoNote')}</p>
    </div>}
    {!email && !github && !demo && <p className="text-sm text-muted-foreground">{errors('authUnavailable')}</p>}
    {!email && message}
  </div>
}
