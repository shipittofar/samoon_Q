'use client'

/**
 * Pieces of the table stats page: the plan shaded by how much of the opening
 * hours each table was taken (one hue, light to dark, with the share written
 * on it), arrivals by hour of the day, and the full numbers as a table.
 */
import { useMemo, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import type { PlanFixture, PlanFloor } from '@/types/floor-plan'
import type { TableStatRow, TableStats } from '@/services/table-stats.service'
import { contentBox } from './LiveFloorCanvas'
import { AreaShape, FixtureShape, FloorBackdrop, TableShape, type TableTone } from './PlanShapes'

/** One hue for magnitude: the brand accent mixed into the card, stronger as it fills up. */
export function heatTone(occupancy: number): TableTone {
  const share = Math.round(8 + 72 * Math.max(0, Math.min(1, occupancy)))
  return { fill: `color-mix(in oklab, var(--accent) ${share}%, var(--card))`, stroke: 'var(--accent)' }
}

export function StatsFloor({ floor, rows, fixtureLabel }: {
  floor: PlanFloor
  rows: Map<string, TableStatRow>
  fixtureLabel: (f: PlanFixture) => string
}) {
  const t = useTranslations('console.tableStats')
  const format = useFormatter()
  const box = contentBox(floor)
  return (
    <svg
      viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      className="block h-auto w-full select-none rounded-lg"
      style={{ maxHeight: '60vh' }}
      role="group"
      aria-label={t('planAria', { floor: floor.name })}
      data-testid="stats-floor"
    >
      <rect width={floor.width_cm} height={floor.height_cm} fill="var(--bg)" stroke="var(--border-strong)" strokeWidth={3} />
      <FloorBackdrop background={floor.background} onlyPublic />
      {floor.areas.map((a) => <AreaShape key={a.id} area={a} />)}
      {floor.fixtures.map((f) => <FixtureShape key={f.id} fixture={f} label={fixtureLabel(f)} />)}
      {floor.tables.map((table) => {
        const row = rows.get(table.id)
        const share = format.number(row?.occupancy ?? 0, { style: 'percent', maximumFractionDigits: 0 })
        const label = t('tableAria', { code: table.code, share, visits: row?.visits ?? 0 })
        return (
          <g key={table.id} role="img" aria-label={label} data-testid={`stats-table-${table.code}`}>
            <title>{label}</title>
            <TableShape table={table} tone={heatTone(row?.occupancy ?? 0)} caption={share} />
          </g>
        )
      })}
    </svg>
  )
}

/** The legend of the plan's shading: 0% to 100%. */
export function HeatScale() {
  const t = useTranslations('console.tableStats')
  const format = useFormatter()
  return (
    <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]" aria-hidden="true">
      <span>{format.number(0, { style: 'percent' })}</span>
      <span
        // Light end beside 0% in both directions.
        className="h-2.5 w-32 rounded-full border border-[var(--border)] rtl:-scale-x-100"
        style={{ background: `linear-gradient(to right, ${heatTone(0).fill}, ${heatTone(1).fill})` }}
      />
      <span>{format.number(1, { style: 'percent' })}</span>
      <span className="ms-1">{t('scale')}</span>
    </div>
  )
}

/** Hours from the first to the last with arrivals, empty ones included. */
export function hourSpan(hours: TableStats['hours']): TableStats['hours'] {
  if (!hours.length) return []
  const by = new Map(hours.map((h) => [h.hour, h]))
  const first = Math.min(...hours.map((h) => h.hour))
  const last = Math.max(...hours.map((h) => h.hour))
  return Array.from({ length: last - first + 1 }, (_, i) => by.get(first + i) ?? { hour: first + i, visits: 0, guests: 0 })
}

export function HourBars({ hours }: { hours: TableStats['hours'] }) {
  const t = useTranslations('console.tableStats')
  const [active, setActive] = useState<number | null>(null)
  const span = hourSpan(hours)
  const top = Math.max(1, ...span.map((h) => h.guests))
  if (!span.length) return <p className="text-sm text-[var(--fg-muted)]">{t('noArrivals')}</p>
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    <div className="space-y-1" data-testid="hour-bars">
      <div className="relative flex h-40 items-end gap-[2px] border-b border-[var(--border-strong)]" dir="ltr">
        {span.map((h) => {
          const tip = t('hourTip', { hour: `${pad(h.hour)}:00`, visits: h.visits, guests: h.guests })
          return (
            <button
              key={h.hour}
              type="button"
              className="group relative flex h-full flex-1 items-end justify-center outline-none"
              aria-label={tip}
              onMouseEnter={() => setActive(h.hour)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(h.hour)}
              onBlur={() => setActive(null)}
            >
              <span
                className="block w-full max-w-[28px] rounded-t-[4px] bg-[var(--accent)] transition-opacity group-hover:opacity-80 group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)]"
                style={{ height: `${(h.guests / top) * 100}%`, minHeight: h.guests ? 2 : 0 }}
              />
              {active === h.hour && (
                <span
                  role="tooltip"
                  className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--fg)] shadow-md"
                >
                  {tip}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="flex gap-[2px] text-[10px] text-[var(--fg-muted)]" dir="ltr" aria-hidden="true">
        {span.map((h, i) => (
          <span key={h.hour} className="flex-1 text-center">{i % 2 === 0 ? pad(h.hour) : ''}</span>
        ))}
      </div>
    </div>
  )
}

type SortKey = 'code' | 'visits' | 'guests' | 'turns_per_day' | 'occupancy' | 'seat_fill' | 'no_shows'
const COLUMNS: SortKey[] = ['code', 'visits', 'guests', 'turns_per_day', 'occupancy', 'seat_fill', 'no_shows']

export function sortRows(rows: TableStatRow[], key: SortKey, down: boolean): TableStatRow[] {
  const sign = down ? -1 : 1
  return [...rows].sort((a, b) =>
    key === 'code' ? sign * a.code.localeCompare(b.code, undefined, { numeric: true }) : sign * (a[key] - b[key])
      || a.code.localeCompare(b.code, undefined, { numeric: true }))
}

export function StatsTable({ rows }: { rows: TableStatRow[] }) {
  const t = useTranslations('console.tableStats')
  const format = useFormatter()
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: 'occupancy', down: true })
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.down), [rows, sort])
  const pct = (v: number) => format.number(v, { style: 'percent', maximumFractionDigits: 0 })
  const by = (key: SortKey) => setSort((s) => ({ key, down: s.key === key ? !s.down : key !== 'code' }))
  return (
    <div className="card-table-frame overflow-x-auto rounded-xl border border-[var(--border)]">
      <table className="card-table w-full min-w-[640px] text-sm" data-testid="stats-table">
        <caption className="sr-only">{t('tableCaption')}</caption>
        <thead className="bg-[var(--surface-sunken)] text-[var(--fg-secondary)]">
          <tr>
            {COLUMNS.map((key) => (
              <th
                key={key}
                scope="col"
                data-card="sort"
                className="px-3 py-2 text-start font-medium"
                aria-sort={sort.key === key ? (sort.down ? 'descending' : 'ascending') : 'none'}
              >
                <button type="button" className="hover:text-[var(--fg)]" onClick={() => by(key)}>
                  {t(`columns.${key}`)}
                  {sort.key === key && <span aria-hidden="true"> {sort.down ? '↓' : '↑'}</span>}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id} className="border-t border-[var(--border)]">
              <th scope="row" data-card="title" className="px-3 py-2 text-start font-semibold text-[var(--fg)]">
                {r.code}
                <span className="block text-xs font-normal text-[var(--fg-muted)]">
                  {t('seats', { count: r.seats })}{r.floor_name ? ` · ${r.floor_name}` : ''}
                </span>
              </th>
              <td data-label={t('columns.visits')} className="px-3 py-2 tabular-nums text-[var(--fg)]">{format.number(r.visits)}</td>
              <td data-label={t('columns.guests')} className="px-3 py-2 tabular-nums text-[var(--fg)]">{format.number(r.guests)}</td>
              <td data-label={t('columns.turns_per_day')} className="px-3 py-2 tabular-nums text-[var(--fg)]">{format.number(r.turns_per_day, { maximumFractionDigits: 1 })}</td>
              <td data-label={t('columns.occupancy')} className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="w-10 tabular-nums text-[var(--fg)]">{pct(r.occupancy)}</span>
                  <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-sunken)]" aria-hidden="true">
                    <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${r.occupancy * 100}%` }} />
                  </span>
                </div>
              </td>
              <td data-label={t('columns.seat_fill')} className="px-3 py-2 tabular-nums text-[var(--fg)]">{r.visits ? pct(r.seat_fill) : '—'}</td>
              <td data-label={t('columns.no_shows')} className="px-3 py-2 tabular-nums text-[var(--fg)]">{format.number(r.no_shows)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
