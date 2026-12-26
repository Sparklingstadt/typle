import { useId } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { History, Library, PenLine, type LucideIcon } from 'lucide-react'
import { LinkCard } from '@/components/ui/link-card'

const steps: { key: 'records' | 'catalog' | 'create'; href: string; icon: LucideIcon }[] = [
  { key: 'records', href: '/records', icon: History },
  { key: 'catalog', href: '/packs/catalog', icon: Library },
  { key: 'create', href: '/create', icon: PenLine },
]

/** Where to go from the reader's first practice, on its result; a guest is also told how to keep the records elsewhere. */
export default function NextSteps({ guest }: { guest: boolean }) {
  const t = useTranslations('practice.result.next')
  const id = useId()
  return <nav aria-labelledby={id} className="mt-2 flex flex-col gap-3">
    <h3 id={id} className="font-bold">{t('title')}</h3>
    {/* One column at any width: the practice card is narrow beside the word lists. */}
    <div className="grid gap-2">
      {steps.map(({ key, href, icon }) => <LinkCard key={key} href={href} icon={icon} title={t(`${key}.title`)} text={t(`${key}.text`)} />)}
    </div>
    {guest && <p className="text-[13px] text-muted-foreground">{t.rich('guest', {
      signup: chunks => <Link href="/signup" className="underline underline-offset-3">{chunks}</Link>,
    })}</p>}
  </nav>
}
