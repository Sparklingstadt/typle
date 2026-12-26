import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PageHeader, PageMain } from '@/components/ui/page-layout'
import ClientMessages from '@/i18n/ClientMessages'
import { emailLoginConfigured } from '@/lib/emailLogin'
import { returnPath } from '@/lib/returnPath'
import SignUpForm from './signup-form'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.signUp')
  return { title: t('title'), robots: { index: false, follow: true } }
}

export default async function SignUp({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  if (!emailLoginConfigured()) notFound()
  const t = await getTranslations('auth.signUp')
  const { returnTo } = await searchParams
  return <PageMain width="narrow">
    <PageHeader title={t('title')} description={t('description')} />
    <ClientMessages namespaces={['auth']}><SignUpForm returnTo={returnPath(returnTo)} /></ClientMessages>
    <p className="mt-6 max-w-sm text-xs text-muted-foreground">{t('weeklyReport')}</p>
  </PageMain>
}
