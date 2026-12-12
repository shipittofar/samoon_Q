'use client'

/** What can be put on a floor: tables by size, single seats, fixed things, areas. */
import type { Dispatch } from 'react'
import { useTranslations } from 'next-intl'
import { Square } from 'lucide-react'
import { useFloorPlanDefaults } from '@/hooks/floor-plans'
import { TABLE_PRESETS, type EditorAction } from '@/lib/floor-plan/editor'
import { TableShape } from './PlanShapes'

const tile = 'flex flex-col items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 text-[11px] text-[var(--fg-secondary)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-subtle)] disabled:opacity-50'

export function Palette({ dispatch, disabled }: { dispatch: Dispatch<EditorAction>; disabled: boolean }) {
  const t = useTranslations('console.floorPlan')
  const { fixture_kinds: fixtureKinds } = useFloorPlanDefaults()
  return (
    <div className="grid gap-4 lg:grid-cols-[auto_1fr] xl:grid-cols-1">
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">{t('addTables')}</h3>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8 lg:grid-cols-4 xl:grid-cols-4">
          {TABLE_PRESETS.map((p, i) => {
            const label = p.kind === 'seat' ? t('presetSeat') : t('presetTable', { seats: p.seats, shape: t(`shapes.${p.shape}`) })
            const span = Math.max(p.width, p.height) + 90
            return (
              <button key={i} type="button" className={tile} disabled={disabled} title={label} aria-label={label}
                onClick={() => dispatch({ type: 'addTable', preset: p })}>
                <svg viewBox={`${-span / 2} ${-span / 2} ${span} ${span}`} className="h-10 w-10" aria-hidden="true">
                  <TableShape table={{
                    id: '', area_id: null, code: '', name: '', min_party: 1, max_party: p.seats, bookable: true, tags: [],
                    x: 0, y: 0, rotation: 0, ...p,
                  }} />
                </svg>
                <span>{p.kind === 'seat' ? t('kinds.seat') : p.seats}</span>
              </button>
            )
          })}
        </div>
      </section>
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">{t('addFixtures')}</h3>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-2">
          {fixtureKinds.map((kind) => (
            <button key={kind} type="button" disabled={disabled}
              className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-start text-xs text-[var(--fg-secondary)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-subtle)] disabled:opacity-50"
              onClick={() => dispatch({ type: 'addFixture', fixture: kind })}>
              {t(`fixtures.${kind}`)}
            </button>
          ))}
        </div>
      </section>
      <button type="button" disabled={disabled}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed lg:col-span-2 xl:col-span-1 border-[var(--border-strong)] px-2 py-2 text-xs text-[var(--fg-secondary)] hover:border-[var(--accent-border)] disabled:opacity-50"
        onClick={() => dispatch({ type: 'addArea', name: t('newArea') })}>
        <Square className="h-4 w-4" aria-hidden="true" /> {t('addArea')}
      </button>
    </div>
  )
}
