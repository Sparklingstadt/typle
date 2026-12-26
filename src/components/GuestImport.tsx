"use client"
import { useId, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Check, HardDriveUpload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useGuestImport } from '@/hooks/useGuestImport'
import { useWordLists } from '@/hooks/useWordLists'

const box = 'mx-4 mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card p-4 text-sm sm:mx-6 lg:mx-8'

/**
 * After a login, offers to add what this browser saved before it to the account. 「あとで」 puts it away for that data;
 * the general settings page keeps offering it until it is imported.
 */
export default function GuestImport() {
  const t = useTranslations('account.importBrowser')
  const common = useTranslations('common')
  const offer = useGuestImport()
  const { error } = useWordLists()
  const pathname = usePathname()
  const router = useRouter()
  const id = useId()
  const [done, setDone] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!offer) return null

  if (done) return <div role="status" className={box}>
    <Check className="size-5 shrink-0 text-green-700 dark:text-green-400" aria-hidden="true" />
    <p className="min-w-0 flex-1">{t('done')}</p>
    <Button variant="ghost" size="icon-sm" aria-label={common('close')} onClick={() => setDone(false)}><X aria-hidden="true" /></Button>
  </div>
  if (offer.answer === 'imported' || (offer.answer === 'later' && pathname !== '/settings/general')) return null

  async function run() {
    setFailed(false)
    const saved = await offer!.run()
    setFailed(!saved)
    setDone(saved)
    // The first-visit tour is for an account without data.
    if (saved && pathname === '/welcome') router.replace('/home')
  }

  return <section aria-labelledby={`${id}-title`} className={box}>
    <HardDriveUpload className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <div className="min-w-0 flex-1 basis-72 space-y-1">
      <h2 id={`${id}-title`} className="font-bold">{t('title')}</h2>
      <p>{t('counts', offer.counts)}</p>
      <p className="text-muted-foreground">{t('description')}</p>
      {failed && <p role="alert" className="text-destructive">{error || t('failed')}</p>}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button disabled={offer.saving} onClick={() => void run()}>{offer.saving ? t('importing') : t('action')}</Button>
      {offer.answer === null && <Button variant="outline" disabled={offer.saving} onClick={offer.later}>{t('later')}</Button>}
    </div>
  </section>
}
