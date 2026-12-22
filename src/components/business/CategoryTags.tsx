'use client'

/** The categories of a business or branch under their section titles ("Cuisine", "Fitness Type"). */
import { useCategoryNames } from '@/hooks/useBusinessTypes'
import { groupCategories, type ChosenCategory } from '@/services/business-types.service'
import { cn } from '@/utils'

export function CategoryTags({ categories, titleClassName, className }: {
  categories?: readonly ChosenCategory[]
  titleClassName?: string
  className?: string
}) {
  const named = useCategoryNames()
  const groups = groupCategories(named(categories))
  if (!groups.length) return null
  return (
    <div className={cn('space-y-4', className)}>
      {groups.map(([label, items]) => (
        <div key={label} data-testid="category-tags">
          <p className={cn('mb-2', titleClassName ?? 'text-xs font-semibold uppercase tracking-wider text-[var(--fg-subtle)]')}>{label}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label={label}>
            {items.map((category) => (
              <li key={category.id} className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)]">
                {category.name}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
