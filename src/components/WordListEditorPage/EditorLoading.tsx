import { useTranslations } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'

// The word list and pack editors while the workspace is read: a heading, labelled fields and the two buttons.
export default function EditorLoading() {
  const common = useTranslations('common')
  return <div role="status" className="pb-16">
    <span className="sr-only">{common('loading')}</span>
    <div className="mb-6 space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-80 max-w-full" /></div>
    <div className="space-y-5">
      {[0, 1, 2].map(key => <div key={key} className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-10 w-full" /></div>)}
      <Skeleton className="h-40 w-full" />
    </div>
    <div className="mt-6 flex justify-end gap-2"><Skeleton className="h-10 w-28" /><Skeleton className="h-10 w-24" /></div>
  </div>
}
