import { useTranslations } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'

// The practice screen while the workspace is read. The same frame as PracticeScreen's <main> and its two columns, so
// the page does not shift when the practice appears.
export default function PracticeLoading() {
  const common = useTranslations('common')
  return <main className="mx-auto my-6 w-11/12 max-w-7xl pb-12 sm:my-8">
    <div role="status" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <span className="sr-only">{common('loading')}</span>
      <div className="grid min-w-0 gap-6">
        <div className="space-y-6 rounded-xl border bg-card p-5 sm:p-8">
          <div className="flex items-center justify-between gap-4"><Skeleton className="h-7 w-1/3" /><Skeleton className="h-9 w-28" /></div>
          <Skeleton className="h-3 w-full" />
          <div className="space-y-3 py-6"><Skeleton className="mx-auto h-10 w-2/3" /><Skeleton className="mx-auto h-5 w-1/3" /></div>
          <Skeleton className="h-12 w-full" />
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-5">
          <Skeleton className="h-5 w-32" />
          {[0, 1, 2].map(key => <Skeleton key={key} className="h-9 w-full" />)}
        </div>
      </div>
      <div className="hidden space-y-3 rounded-xl border bg-card p-3 lg:block">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 5 }, (_, index) => <div key={index} className="space-y-1.5 px-1 py-1.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3.5 w-1/2" /></div>)}
      </div>
    </div>
  </main>
}
