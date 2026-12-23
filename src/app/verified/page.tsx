import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PageMain } from '@/components/ui/page-layout'
import ClientMessages from '@/i18n/ClientMessages'
import { emailLoginConfigured } from '@/lib/emailLogin'
import { returnPath } from '@/lib/returnPath'
import VerifiedMessage from './verified-message'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.verified')
  return { title: t('title'), robots: { index: false, follow: true } }
}

// Where the link of a confirmation mail leads (GET /api/auth/verify-email redirects here, with ?error=<code> when the
// link cannot be used).
export default async function Verified({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  if (!emailLoginConfigured()) notFound()
  const t = await getTranslations('auth.verified')
  const { returnTo, error } = await searchParams
  return <PageMain width="narrow">
    <header className="mb-6"><h1 className="text-2xl font-bold">{t('title')}</h1></header>
    <ClientMessages namespaces={['auth']}><VerifiedMessage returnTo={returnPath(returnTo)} badLink={error !== undefined} /></ClientMessages>
  </PageMain>
}
