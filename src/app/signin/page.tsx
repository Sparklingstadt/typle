import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import TypingDemo from '@/components/SignIn/TypingDemo'
import { PageMain } from '@/components/ui/page-layout'
import ClientMessages from '@/i18n/ClientMessages'
import { demoConfigured } from '@/lib/demoLogin'
import { emailLoginConfigured } from '@/lib/emailLogin'
import { githubConfigured } from '@/lib/githubLogin'
import { returnPath } from '@/lib/returnPath'
import SignInForm from './signin-form'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('account')
  // A page of no content of its own: kept out of the search results.
  return { title: t('signIn'), robots: { index: false, follow: true } }
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const t = await getTranslations('account')
  const params = await searchParams
  const returnTo = returnPath(params.returnTo)
  const email = emailLoginConfigured()
  const github = githubConfigured()
  const demo = demoConfigured()
  const words = (['word1', 'word2', 'word3'] as const).map(key => ({
    input: t(`typingDemo.${key}.input`), meaning: t(`typingDemo.${key}.meaning`),
  }))
  return <PageMain width="narrow">
    <TypingDemo words={words} />
    <header className="mb-6">
      <h1 className="text-2xl font-bold">{t('signIn')}</h1>
    </header>
    {/* Better Auth sends a login that failed on its side here with ?error=<code> (errorCallbackURL, onAPIError.errorURL): every code is the one message. */}
    <ClientMessages namespaces={['auth']}>
      <SignInForm returnTo={returnTo} email={email} github={github} demo={demo} authError={params.error !== undefined} />
    </ClientMessages>
  </PageMain>
}
