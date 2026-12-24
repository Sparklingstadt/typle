"use client"
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { FormField, FormLink, FormMessage, withReturnTo } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { confirmEmail, useSession } from '@/lib/session'

type State = 'loading' | 'signedIn' | 'password' | 'confirmed' | 'badLink' | 'failed'

// Confirms the address with the token in the fragment, which no server receives in a URL. The browser that signed up is
// signed in at once; any other is asked for the password, since someone else may have signed the address up (see
// confirmEmail in src/server/emailLogin.ts).
export default function VerifiedMessage({ returnTo }: { returnTo: string }) {
  const t = useTranslations('auth')
  const { update } = useSession()
  const token = useRef('')
  const [state, setState] = useState<State>('loading')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  // Why the password did not confirm the address.
  const [failure, setFailure] = useState<'refused' | 'failed' | null>(null)

  useEffect(() => {
    let current = 0
    const open = async () => {
      const id = ++current
      token.current = new URLSearchParams(location.hash.slice(1)).get('token') ?? ''
      setState('loading')
      let result: State
      try {
        const answer = token.current ? await confirmEmail(token.current) : 'badLink'
        result = answer === 'refused' ? 'failed' : answer
      } catch { result = 'failed' }
      if (id !== current) return
      if (result === 'signedIn') await update()
      setState(result)
    }
    void open()
    // Another link opened in the same tab changes only the fragment, so the page is not loaded again.
    window.addEventListener('hashchange', open)
    return () => { current = -1; window.removeEventListener('hashchange', open) }
  }, [update])

  const signIn = <Button asChild size="lg"><Link href={withReturnTo('/signin', returnTo)}>{t('backToSignIn')}</Link></Button>
  if (state === 'loading') return null
  if (state === 'password') return <form className="max-w-sm space-y-4" method="post" noValidate onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    const typed = String(new FormData(event.currentTarget).get('password'))
    setPassword(typed)
    setFailure(null)
    setBusy(true)
    try {
      const result = await confirmEmail(token.current, typed)
      if (result === 'signedIn') await update()
      if (result === 'refused' || result === 'password') setFailure('refused')
      else setState(result)
    } catch { setFailure('failed') }
    setBusy(false)
  }}>
    <p className="text-sm">{t('verified.password')}</p>
    <FormField label={t('fields.password')} name="password" type="password" autoComplete="current-password"
      value={password} onChange={setPassword} disabled={busy} />
    <Button type="submit" size="lg" className="w-full" disabled={busy}>{t('verified.submit')}</Button>
    {failure && <FormMessage kind="error">{t(failure === 'refused' ? 'verified.refused' : 'failed')}</FormMessage>}
    <p className="text-sm text-muted-foreground">{t('verified.unknown')}</p>
    <p><FormLink href="/forgot-password">{t('signIn.forgotPassword')}</FormLink></p>
  </form>
  if (state === 'signedIn') return <div className="max-w-sm space-y-4">
    <FormMessage kind="done">{t('verified.signedIn')}</FormMessage>
    <Button asChild size="lg"><Link href={returnTo}>{t('verified.continue')}</Link></Button>
  </div>
  return <div className="max-w-sm space-y-4">
    {state === 'confirmed' && <FormMessage kind="done">{t('verified.signedOut')}</FormMessage>}
    {state === 'failed' && <FormMessage kind="error">{t('failed')}</FormMessage>}
    {state === 'badLink' && <>
      <FormMessage kind="error">{t('verified.badLink')}</FormMessage>
      <p className="text-sm">{t('verified.badLinkHint')}</p>
    </>}
    {signIn}
  </div>
}
