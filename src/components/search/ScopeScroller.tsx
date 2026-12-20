'use client'

import { type ReactNode } from 'react'
import { ChipRail } from './ChipRail'
import { FilterChip } from './FilterChip'

export interface ScopeItem {
  id: string
  label: string
}

interface ScopeScrollerProps {
  items: ScopeItem[]
  selected: string
  onChange: (id: string) => void
  ariaLabel: string
  /** Chips before the business types (quick toggles such as "Open now"). */
  leading?: ReactNode
  trailing?: ReactNode
}

export function ScopeScroller({
  items,
  selected,
  onChange,
  ariaLabel,
  leading,
  trailing,
}: ScopeScrollerProps) {
  return (
    <ChipRail role="list" aria-label={ariaLabel}>
      {leading}
      {items.map((item) => (
        <div key={item.id || 'all'} role="listitem" className="snap-start">
          <FilterChip selected={selected === item.id} onClick={() => onChange(item.id)}>
            {item.label}
          </FilterChip>
        </div>
      ))}
      {trailing}
    </ChipRail>
  )
}
