'use client'

/**
 * Choosing a table on the branch's floor plan. Free tables for the chosen
 * time and party are lit and can be picked; the others show where they are
 * but cannot be picked. A radio group: Tab reaches the chosen (or first free)
 * table, arrow keys move between free tables in reading order and pick them.
 * The map zooms gently (wheel over the map, pinch, or the buttons; see useMapZoom).
 */
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { PlanFixture, PlanFloor, PlanTable } from '@/types/floor-plan'
import type { FreeTable } from '@/services/reservation-tables.service'
import { contentBox } from '@/components/floor-plan/LiveFloorCanvas'
import { AreaShape, FixtureShape, FloorBackdrop, TableShape, type TableTone } from '@/components/floor-plan/PlanShapes'
import { cn } from '@/utils'
import { useMapZoom } from './useMapZoom'

const TONE_FREE: TableTone = { fill: 'color-mix(in oklab, var(--accent) 14%, var(--card))', stroke: 'var(--accent)' }
const TONE_CHOSEN: TableTone = { fill: 'var(--accent)', stroke: 'var(--accent)', ink: 'var(--accent-fg)' }
const TONE_TAKEN: TableTone = { fill: 'var(--surface-sunken)', stroke: 'var(--border-strong)' }
/** A free table is tapped anywhere over it and its chairs (cm around the table), so small tables stay easy to hit on a phone. */
const HIT_MARGIN = 60

/** Floors that have tables, and the one to open first: the chosen table's, else the first with a free table. */
export function mapFloors(floors: PlanFloor[], freeIds: Set<string>, chosen: string | null) {
  const shown = floors.filter((f) => f.tables.length > 0)
  const start =
    shown.find((f) => chosen && f.tables.some((t) => t.id === chosen))
    ?? shown.find((f) => f.tables.some((t) => freeIds.has(t.id)))
    ?? shown[0]
  return { shown, start }
}

/** Free tables of a floor in reading order (rows top to bottom, then left to right). */
export function readingOrder(tables: PlanTable[]): PlanTable[] {
  const row = (t: PlanTable) => Math.round(t.y / 100)
  return [...tables].sort((a, b) => row(a) - row(b) || a.x - b.x)
}

export function TableMap({ floors, free, value, onChange, describe }: {
  floors: PlanFloor[]
  /** Tables free for the chosen time and party, best first. */
  free: FreeTable[]
  value: string | null
  onChange: (tableId: string) => void
  /** How a free table is read out (code, seats, where, tags). */
  describe: (table: FreeTable) => string
}) {
  const t = useTranslations('reservation.table')
  const tPlan = useTranslations('console.floorPlan')
  const freeById = useMemo(() => new Map(free.map((f) => [f.id, f])), [free])
  const freeIds = useMemo(() => new Set(freeById.keys()), [freeById])
  const { shown, start } = mapFloors(floors, freeIds, value)
  const [floorId, setFloorId] = useState<string | null>(null)
  const floor = shown.find((f) => f.id === floorId) ?? start
  const refs = useRef(new Map<string, SVGGElement>())
  const frame = useRef<HTMLDivElement>(null)
  const box = useMemo(() => (floor ? contentBox(floor) : { x: 0, y: 0, width: 1, height: 1 }), [floor])
  const zoom = useMapZoom(frame, box, floor?.id ?? '')
  if (!floor) return null

  const order = readingOrder(floor.tables.filter((tb) => freeIds.has(tb.id)))
  const focusable = order.find((tb) => tb.id === value)?.id ?? order[0]?.id
  const fixtureLabel = (f: PlanFixture) => f.label || tPlan(`fixtures.${f.kind}`)
  const zoomButton = 'flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg)] hover:bg-[var(--card-hover)] disabled:opacity-40'

  const move = (e: KeyboardEvent, id: string) => {
    const i = order.findIndex((tb) => tb.id === id)
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      onChange(id)
    } else if (step && order.length) {
      e.preventDefault()
      const next = order[(i + step + order.length) % order.length]
      onChange(next.id)
      refs.current.get(next.id)?.focus()
    }
  }

  return (
    <div className="space-y-2" data-testid="table-map">
      {shown.length > 1 && (
        <div role="tablist" aria-label={t('floors')} className="flex flex-wrap gap-1.5">
          {shown.map((f) => {
            const count = f.tables.filter((tb) => freeIds.has(tb.id)).length
            return (
              <button
                key={f.id} type="button" role="tab" aria-selected={f.id === floor.id} onClick={() => setFloorId(f.id)}
                className={cn(
                  'min-h-[36px] rounded-lg px-3 text-sm',
                  f.id === floor.id
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border border-[var(--border)] text-[var(--fg)] hover:bg-[var(--card-hover)]',
                )}
              >
                {f.name} <span className="opacity-80">· {t('freeCount', { count })}</span>
              </button>
            )
          })}
        </div>
      )}
      <div
        ref={frame}
        className={cn('relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)]', zoom.zoom > 1 && 'cursor-grab active:cursor-grabbing')}
        style={{ touchAction: zoom.zoom > 1 ? 'none' : 'pan-x pan-y' }}
        {...zoom.handlers}
      >
        <div className="absolute end-2 top-2 z-10 flex flex-col rounded-xl border border-[var(--border)] bg-[var(--card)]/90 p-0.5 shadow-sm backdrop-blur" role="group" aria-label={t('zoom.group')}>
          <button type="button" className={zoomButton} onClick={zoom.zoomIn} disabled={!zoom.canZoomIn} aria-label={t('zoom.in')} title={t('zoom.in')}>
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" className={zoomButton} onClick={zoom.zoomOut} disabled={!zoom.canZoomOut} aria-label={t('zoom.out')} title={t('zoom.out')}>
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          {zoom.canZoomOut && (
            <button type="button" className={zoomButton} onClick={zoom.reset} aria-label={t('zoom.reset')} title={t('zoom.reset')}>
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <svg
          viewBox={zoom.viewBox}
          className="block h-auto w-full select-none"
          style={{ maxHeight: '60vh', aspectRatio: `${box.width} / ${box.height}` }}
          role="radiogroup"
          aria-label={t('mapAria', { floor: floor.name })}
        >
          <rect width={floor.width_cm} height={floor.height_cm} fill="var(--bg)" stroke="var(--border-strong)" strokeWidth={3} />
          <FloorBackdrop background={floor.background} onlyPublic />
          {floor.areas.map((a) => <AreaShape key={a.id} area={a} />)}
          {floor.fixtures.map((f) => <FixtureShape key={f.id} fixture={f} label={fixtureLabel(f)} />)}
          {floor.tables.map((table) => {
            const row = freeById.get(table.id)
            if (!row) {
              return (
                <g key={table.id} aria-hidden="true" opacity={0.55} data-testid={`map-taken-${table.code}`}>
                  <TableShape table={table} tone={TONE_TAKEN} />
                </g>
              )
            }
            const chosen = value === table.id
            return (
              <g
                key={table.id}
                ref={(el) => { if (el) refs.current.set(table.id, el); else refs.current.delete(table.id) }}
                role="radio"
                aria-checked={chosen}
                aria-label={describe(row)}
                tabIndex={table.id === focusable ? 0 : -1}
                data-testid={`map-table-${table.code}`}
                className="cursor-pointer outline-none [&:focus-visible>g]:[filter:drop-shadow(0_0_6px_var(--accent))]"
                onClick={() => onChange(table.id)}
                onKeyDown={(e) => move(e, table.id)}
              >
                <title>{describe(row)}</title>
                <rect
                  x={table.x - table.width / 2 - HIT_MARGIN} y={table.y - table.height / 2 - HIT_MARGIN}
                  width={table.width + HIT_MARGIN * 2} height={table.height + HIT_MARGIN * 2}
                  transform={table.rotation ? `rotate(${table.rotation} ${table.x} ${table.y})` : undefined}
                  fill="transparent" data-testid={`map-hit-${table.code}`}
                />
                <TableShape table={table} tone={chosen ? TONE_CHOSEN : TONE_FREE} highlight={chosen} />
              </g>
            )
          })}
        </svg>
      </div>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--fg-muted)]" aria-label={t('legend')}>
        {([['free', TONE_FREE], ['chosen', TONE_CHOSEN], ['taken', TONE_TAKEN]] as const).map(([key, tone]) => (
          <li key={key} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border" style={{ background: tone.fill, borderColor: tone.stroke }} aria-hidden="true" />
            {t(`legendItems.${key}`)}
          </li>
        ))}
      </ul>
    </div>
  )
}
