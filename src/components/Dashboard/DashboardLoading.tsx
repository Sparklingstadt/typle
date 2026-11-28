import { useTranslations } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'

// The home screen while the workspace is read: the dashboard's heading and buttons, the week's tiles and two sections.
export default function DashboardLoading() {
  const common = useTranslations('common')
  return <div role="status" className="flex flex-col gap-9 lg:gap-12">
    <span className="sr-only">{common('loading')}</span>
    <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div className="space-y-2"><Skeleton className="h-8 w-56 lg:h-9" /><Skeleton className="h-4 w-72 max-w-full" /></div>
      <div className="flex gap-3"><Skeleton className="h-10 w-32" /><Skeleton className="h-10 w-40" /></div>
    </div>
    <Skeleton className="h-28 w-full rounded-xl" />
    <div className="flex flex-col gap-4">
      <div className="space-y-2"><Skeleton className="h-6 w-40" /><Skeleton className="h-4 w-64 max-w-full" /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map(key => <Skeleton key={key} className="h-24 rounded-xl" />)}</div>
    </div>
    <div className="flex flex-col gap-4">
      <div className="space-y-2"><Skeleton className="h-6 w-40" /><Skeleton className="h-4 w-64 max-w-full" /></div>
      <div className="grid gap-4 xl:grid-cols-2">{[0, 1].map(key => <Skeleton key={key} className="h-40 rounded-xl" />)}</div>
    </div>
  </div>
}
