"use client"
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { FormMessage, withReturnTo } from '@/components/AccountForm'
import { Button } from '@/components/ui/button'
import { useSession } from '@/lib/session'

// The first opening of the link signs in; a later one (a mail scanner may have been first) finds the address confirmed
// and signs nobody in, so the page leads to the sign-in then.
export default function VerifiedMessage({ returnTo, badLink }: { returnTo: string, badLink: boolean }) {
  const t = useTranslations('auth')
  const { status } = useSession()
  const signIn = <Button asChild size="lg"><Link href={withReturnTo('/signin', returnTo)}>{t('backToSignIn')}</Link></Button>
  if (badLink) return <div className="max-w-sm space-y-4">
    <FormMessage kind="error">{t('verified.badLink')}</FormMessage>
    <p className="text-sm">{t('verified.badLinkHint')}</p>
    {signIn}
  </div>
  if (status === 'loading') return null
  const signedIn = status === 'authenticated'
  return <div className="max-w-sm space-y-4">
    <FormMessage kind="done">{t(signedIn ? 'verified.signedIn' : 'verified.signedOut')}</FormMessage>
    {signedIn ? <Button asChild size="lg"><Link href={returnTo}>{t('verified.continue')}</Link></Button> : signIn}
  </div>
}
