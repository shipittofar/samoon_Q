import { getTranslations } from 'next-intl/server'
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton'

export default async function MenuLoading() {
  const t = await getTranslations('menu')
  return (
    <div className="min-h-screen bg-[var(--bg)]" role="status" aria-busy="true" aria-label={t('loadingMenuAria')}>
      {/* Header placeholder */}
      <div className="h-16 bg-[var(--card)] border-b border-[var(--border)]" aria-hidden="true" />

      {/* One-row bar: search, categories, filters */}
      <div className="bg-[var(--card)] border-b border-[var(--border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2">
          <Skeleton className="h-11 w-11 rounded-full shrink-0" />
          <div className="flex min-w-0 flex-1 gap-2 overflow-hidden">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-28 rounded-full shrink-0" />
            ))}
          </div>
          <Skeleton className="h-11 w-11 rounded-full shrink-0" />
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Food card grid */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonCard key={i} showImage bodyLines={2} showAction />
          ))}
        </div>
      </div>
    </div>
  )
}
