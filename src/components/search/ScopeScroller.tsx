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
  trailing?: ReactNode
}

export function ScopeScroller({
  items,
  selected,
  onChange,
  ariaLabel,
  trailing,
}: ScopeScrollerProps) {
  return (
    <ChipRail role="list" aria-label={ariaLabel}>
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
