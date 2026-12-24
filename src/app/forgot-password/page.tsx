import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PageHeader, PageMain } from '@/components/ui/page-layout'
import ClientMessages from '@/i18n/ClientMessages'
import { emailLoginConfigured } from '@/lib/emailLogin'
import ForgotPasswordForm from './forgot-password-form'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.forgotPassword')
  return { title: t('title'), robots: { index: false, follow: true } }
}

export default async function ForgotPassword() {
  if (!emailLoginConfigured()) notFound()
  const t = await getTranslations('auth.forgotPassword')
  return <PageMain width="narrow">
    <PageHeader title={t('title')} description={t('description')} />
    <ClientMessages namespaces={['auth']}><ForgotPasswordForm /></ClientMessages>
  </PageMain>
}
