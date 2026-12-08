'use client'

/**
 * "Add to my day route" on a business page (screen 2): the customer picks
 * this exact branch for today's route. Shows "In today's route" once added.
 */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Route } from 'lucide-react'
import { useDayPlanStore, type PickedPlace } from '@/stores/day-plan-store'
import { MAX_TASKS } from '@/lib/planner/plan'
import { cn } from '@/utils'

export function AddToRouteButton({ place, className }: { place: PickedPlace; className?: string }) {
  const t = useTranslations('planner')
  const added = useDayPlanStore((s) => s.tasks.some((x) => x.branchId === place.branchId))
  const full = useDayPlanStore((s) => s.tasks.length >= MAX_TASKS)
  const addPlace = useDayPlanStore((s) => s.addPlace)
  // The saved route lives on the device: render the resting state until mounted.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const isAdded = mounted && added

  return (
    <button
      type="button"
      data-testid="add-to-route"
      disabled={isAdded || (mounted && full)}
      onClick={() => addPlace(place)}
      title={mounted && full && !added ? t('routeFull', { max: MAX_TASKS }) : undefined}
      className={cn(
        'inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium transition-colors',
        isAdded
          ? 'border-[var(--success-border,var(--border))] text-[var(--success-text)]'
          : 'border-[var(--border)] text-[var(--fg)] hover:bg-[var(--card-hover)] disabled:opacity-50',
        className,
      )}
    >
      {isAdded ? <Check className="h-4 w-4" aria-hidden="true" /> : <Route className="h-4 w-4" aria-hidden="true" />}
      {isAdded ? t('inTodaysRoute') : t('addToRoute')}
    </button>
  )
}
