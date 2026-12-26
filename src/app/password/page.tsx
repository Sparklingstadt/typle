import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import SectionTabs from '@/components/SectionTabs'
import { PageHeader, PageMain } from '@/components/ui/page-layout'
import ClientMessages from '@/i18n/ClientMessages'
import { emailLoginConfigured } from '@/lib/emailLogin'
import { pageMetadata } from '@/lib/pageMetadata'
import PasswordForm from './password-form'

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata('password', { personal: true })
}

export default async function Password() {
  if (!emailLoginConfigured()) notFound()
  const t = await getTranslations()
  return <PageMain width="narrow">
    <SectionTabs section="settings" />
    <PageHeader title={t('nav.links.password')} description={t('auth.changePassword.description')} />
    <ClientMessages namespaces={['auth']}><PasswordForm /></ClientMessages>
  </PageMain>
}
