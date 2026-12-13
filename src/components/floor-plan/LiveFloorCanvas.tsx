'use client'

/**
 * One floor of the live view, drawn to scale and fitted to its box: each
 * table coloured by its state, with its party, time or seats under the code,
 * and a badge for open orders. Tables are buttons (click, Enter or Space).
 */
import type { KeyboardEvent } from 'react'
import { useDateTime } from '@/i18n/hooks'
import type { PlanFixture, PlanFloor, PlanTable } from '@/types/floor-plan'
import type { LiveTable, LiveTableState } from '@/services/floor-live.service'
import { AreaShape, FixtureShape, FloorBackdrop, TableShape, type TableTone } from './PlanShapes'

export const STATE_TONE: Record<LiveTableState, TableTone> = {
  free: { fill: 'var(--success-subtle)', stroke: 'var(--success)' },
  reserved: { fill: 'var(--info-subtle)', stroke: 'var(--info)' },
  due: { fill: 'var(--warning-subtle)', stroke: 'var(--warning)' },
  seated: { fill: 'var(--accent-subtle)', stroke: 'var(--accent)' },
}
const LATE_TONE: TableTone = { fill: 'var(--danger-subtle)', stroke: 'var(--danger)' }

export function toneFor(live: LiveTable | undefined): TableTone | undefined {
  if (!live) return undefined
  return live.state === 'due' && live.reservation?.late ? LATE_TONE : STATE_TONE[live.state]
}

/** Room around the drawn things, in cm (chairs stand outside a table's shape). */
const MARGIN = 80

/**
 * The part of the floor that has something on it, so a few tables on a large
 * floor are not drawn tiny (a turned shape is counted by its diagonal).
 */
export function contentBox(floor: PlanFloor): { x: number; y: number; width: number; height: number } {
  const shapes = [...floor.tables, ...floor.fixtures, ...floor.areas.map((a) => ({ ...a, rotation: 0 }))]
  if (!shapes.length) return { x: 0, y: 0, width: floor.width_cm, height: floor.height_cm }
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const s of shapes) {
    const half = s.rotation % 180 ? Math.hypot(s.width, s.height) / 2 : 0
    const hw = half || s.width / 2
    const hh = half || s.height / 2
    x0 = Math.min(x0, s.x - hw); x1 = Math.max(x1, s.x + hw)
    y0 = Math.min(y0, s.y - hh); y1 = Math.max(y1, s.y + hh)
  }
  const x = Math.max(0, x0 - MARGIN)
  const y = Math.max(0, y0 - MARGIN)
  return {
    x, y,
    width: Math.min(floor.width_cm, x1 + MARGIN) - x,
    height: Math.min(floor.height_cm, y1 + MARGIN) - y,
  }
}

/** What a table shows under its code: guests at it, the time they come, or its seats. */
export function captionFor(table: PlanTable, live: LiveTable | undefined, clock: (hhmm: string) => string = (c) => c): string {
  const r = live?.reservation
  if (live?.state === 'seated' && r) return `${r.party_size}/${table.seats}`
  if ((live?.state === 'due' || live?.state === 'reserved') && r) return clock(r.time)
  return `${table.seats}`
}

export function LiveFloorCanvas({ floor, live, selectedId, onSelect, fixtureLabel, tableLabel }: {
  floor: PlanFloor
  live: Map<string, LiveTable>
  selectedId: string | null
  onSelect: (tableId: string) => void
  fixtureLabel: (f: PlanFixture) => string
  /** The table's accessible name, with its state. */
  tableLabel: (t: PlanTable, live: LiveTable | undefined) => string
}) {
  const dt = useDateTime()
  const press = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect(id)
    }
  }
  const box = contentBox(floor)
  const badge = Math.max(16, Math.min(30, box.width / 50))

  return (
    <svg
      viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      style={{ maxHeight: '75vh' }}
      className="block h-auto w-full select-none rounded-lg shadow-sm"
      data-testid="live-floor-canvas"
    >
      <rect width={floor.width_cm} height={floor.height_cm} fill="var(--bg)" stroke="var(--border-strong)" strokeWidth={3} />
      <FloorBackdrop background={floor.background} onlyPublic />
      {floor.areas.map((a) => <AreaShape key={a.id} area={a} />)}
      {floor.fixtures.map((f) => <FixtureShape key={f.id} fixture={f} label={fixtureLabel(f)} />)}
      {floor.tables.map((t) => {
        const state = live.get(t.id)
        const orders = state?.orders.open ?? 0
        const selected = selectedId === t.id
        return (
          <g
            key={t.id}
            role="button"
            tabIndex={0}
            aria-label={tableLabel(t, state)}
            aria-pressed={selected}
            data-testid={`live-table-${t.code}`}
            data-state={state?.state ?? 'free'}
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => press(e, t.id)}
            className="cursor-pointer outline-none focus-visible:[&>g]:opacity-80"
          >
            <TableShape table={t} highlight={selected} tone={toneFor(state)} caption={captionFor(t, state, dt.clock)} />
            {orders > 0 && (
              <g transform={`translate(${t.x + t.width / 2} ${t.y - t.height / 2})`} style={{ pointerEvents: 'none' }}>
                <circle r={badge} fill={state?.orders.ready ? 'var(--warning)' : 'var(--fg)'} />
                <text textAnchor="middle" dominantBaseline="central" fontSize={badge * 1.1} fontWeight={700}
                  fill={state?.orders.ready ? 'var(--warning-fg)' : 'var(--bg)'}>
                  {orders}
                </text>
              </g>
            )}
            {selected && (
              <rect
                transform={`translate(${t.x} ${t.y}) rotate(${t.rotation})`}
                x={-t.width / 2 - 14} y={-t.height / 2 - 14} width={t.width + 28} height={t.height + 28} rx={14}
                fill="none" stroke="var(--accent)" strokeWidth={4} strokeDasharray="12 8" style={{ pointerEvents: 'none' }}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}
