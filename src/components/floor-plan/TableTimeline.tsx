'use client'

/**
 * A branch's day table by table: one row per table, the hours across, and a
 * bar for each reservation over the time it holds the table, so staff see the
 * gaps between bookings at a glance. Bars are buttons; picking one opens it.
 * In right-to-left languages the hours run from right to left.
 */
import { useMemo } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import { wallClockIn } from '@/lib/datetime'
import type { FloorTimeline, LiveReservation } from '@/services/floor-live.service'
import type { PlanFloor } from '@/types/floor-plan'
import { STATE_TONE } from './LiveFloorCanvas'
import { guestName } from './LiveTablePanel'

const HOUR_MS = 3_600_000
const HOUR_PX = 88
const ROW_PX = 48
const LABEL_PX = 120

/** A calendar day ``n`` days from ``day`` (YYYY-MM-DD), whatever the zone. */
export function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** What a booking is doing; picks its colour and the legend's words. */
export type BookingKind = 'upcoming' | 'due' | 'late' | 'seated' | 'done' | 'noShow'
export const BOOKING_KINDS: readonly BookingKind[] = ['upcoming', 'due', 'late', 'seated', 'done', 'noShow']

const DONE_TONE = { fill: 'var(--surface-sunken)', stroke: 'var(--border-strong)' }
export const KIND_TONE: Record<BookingKind, { fill: string; stroke: string }> = {
  upcoming: STATE_TONE.reserved,
  due: STATE_TONE.due,
  late: { fill: 'var(--danger-subtle)', stroke: 'var(--danger)' },
  seated: STATE_TONE.seated,
  done: DONE_TONE,
  noShow: DONE_TONE,
}

export function bookingKind(b: Pick<LiveReservation, 'status' | 'late' | 'starts_at'>, nowMs: number): BookingKind {
  if (b.status === 'seated') return 'seated'
  if (b.status === 'completed') return 'done'
  if (b.status === 'no_show') return 'noShow'
  if (b.late) return 'late'
  return Date.parse(b.starts_at) <= nowMs ? 'due' : 'upcoming'
}

/** Bookings of one row put in lanes so overlapping ones (guests staying past their time) sit apart. */
export function lanesOf(bookings: LiveReservation[]): { booking: LiveReservation; lane: number }[] {
  const ends: number[] = []
  return [...bookings]
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((booking) => {
      const start = Date.parse(booking.starts_at)
      let lane = ends.findIndex((end) => end <= start)
      if (lane < 0) lane = ends.length
      ends[lane] = Date.parse(booking.ends_at)
      return { booking, lane }
    })
}

interface Props {
  timeline: FloorTimeline
  /** The plan's floors that have tables, in order. */
  floors: PlanFloor[]
  selectedId: string | null
  onSelect: (booking: LiveReservation) => void
}

export function TableTimeline({ timeline, floors, selectedId, onSelect }: Props) {
  const t = useTranslations('console.floorLive')
  const dt = useDateTime()
  const format = useFormatter()
  const start = Date.parse(timeline.start)
  const end = Date.parse(timeline.end)
  const now = Date.parse(timeline.now)
  const hours = Math.max(1, Math.round((end - start) / HOUR_MS))
  const width = hours * HOUR_PX
  const at = (ms: number) => Math.min(width, Math.max(0, ((ms - start) / HOUR_MS) * HOUR_PX))

  const byTable = useMemo(() => new Map(timeline.tables.map((row) => [row.id, row.bookings])), [timeline])
  const ticks = useMemo(() => Array.from({ length: hours }, (_, i) => {
    const { minutes } = wallClockIn(timeline.zone, new Date(start + i * HOUR_MS))
    const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
    return dt.clock(`${hh}:${String(minutes % 60).padStart(2, '0')}`)
  }), [hours, start, timeline.zone, dt])
  const empty = timeline.tables.every((row) => !row.bookings.length) && !timeline.unplaced.length
  const showNow = now >= start && now <= end

  const describe = (b: LiveReservation, kind: BookingKind) => [
    guestName(b, t('walkIn')),
    `${dt.clock(b.time)}–${dt.clock(b.ends)}`,
    t('guestCount', { count: b.party_size }),
    t(`timeline.kinds.${kind}`),
    ...(b.table_codes.length > 1 ? [b.table_codes.join(' + ')] : []),
  ].join(', ')

  return (
    <div className="space-y-3">
      {(timeline.closed || empty) && (
        <p className="text-sm text-[var(--fg-muted)]" data-testid="timeline-note">
          {timeline.closed ? t('timeline.closed') : t('timeline.empty')}
        </p>
      )}
      <div
        role="region" aria-label={t('timeline.aria', { date: dt.day(timeline.date, 'dateFull') })} tabIndex={0}
        className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        data-testid="table-timeline"
      >
        <div className="relative" style={{ width: LABEL_PX + width }}>
          <div className="flex border-b border-[var(--border)]" aria-hidden="true">
            <div className="sticky z-20 shrink-0 bg-[var(--card)]" style={{ width: LABEL_PX, insetInlineStart: 0 }} />
            {ticks.map((label, i) => (
              <div
                key={i} className="shrink-0 border-s border-[var(--border)] px-1.5 py-1.5 text-xs text-[var(--fg-muted)]"
                style={{ width: HOUR_PX }}
              >
                {label}
              </div>
            ))}
          </div>

          {floors.map((floor) => (
            <div key={floor.id} role="group" aria-label={floors.length > 1 ? floor.name : undefined}>
              {floors.length > 1 && (
                <div className="border-b border-[var(--border)] bg-[var(--surface-sunken)]">
                  <div
                    className="sticky px-3 py-1 text-xs font-semibold text-[var(--fg-secondary)]"
                    style={{ insetInlineStart: 0, width: 'max-content' }}
                  >
                    {floor.name}
                  </div>
                </div>
              )}
              {floor.tables.map((table) => {
                const placed = lanesOf(byTable.get(table.id) ?? [])
                const lanes = Math.max(1, ...placed.map((p) => p.lane + 1))
                const laneHeight = (ROW_PX - 8) / lanes
                return (
                  <div
                    key={table.id} role="group" aria-label={t('tableAria', { code: table.code, seats: table.seats })}
                    className="flex border-b border-[var(--border)] last:border-b-0" data-testid={`timeline-row-${table.code}`}
                  >
                    <div
                      className="sticky z-10 flex shrink-0 flex-col justify-center border-e border-[var(--border)] bg-[var(--card)] px-3"
                      style={{ width: LABEL_PX, insetInlineStart: 0, height: ROW_PX }}
                    >
                      <span className="truncate text-sm font-semibold text-[var(--fg)]" dir="auto">{table.code}</span>
                      <span className="text-xs text-[var(--fg-muted)]">{t('seats', { count: table.seats })}</span>
                    </div>
                    <div className="relative shrink-0" style={{ width, height: ROW_PX }}>
                      {ticks.map((_, i) => (
                        <span
                          key={i} aria-hidden="true" className="absolute inset-y-0 border-s border-[var(--border)] opacity-60"
                          style={{ insetInlineStart: i * HOUR_PX }}
                        />
                      ))}
                      {placed.map(({ booking, lane }) => {
                        const kind = bookingKind(booking, now)
                        const tone = KIND_TONE[kind]
                        const x0 = at(Date.parse(booking.starts_at))
                        const x1 = at(Date.parse(booking.ends_at))
                        const label = describe(booking, kind)
                        const chosen = booking.id === selectedId
                        return (
                          <button
                            key={booking.id} type="button" aria-label={label} title={label} aria-pressed={chosen}
                            onClick={() => onSelect(booking)}
                            data-testid={`timeline-booking-${booking.id}`} data-kind={kind}
                            className={`absolute flex items-center gap-1 overflow-hidden rounded-md border-2 px-1.5 text-start text-xs text-[var(--fg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${kind === 'noShow' ? 'border-dashed line-through' : ''} ${chosen ? 'ring-2 ring-[var(--fg)] ring-offset-1 ring-offset-[var(--card)]' : ''}`}
                            style={{
                              insetInlineStart: x0 + 1, width: Math.max(10, x1 - x0 - 2),
                              top: 4 + lane * laneHeight, height: laneHeight - 2,
                              background: tone.fill, borderColor: tone.stroke,
                            }}
                          >
                            <span className="truncate font-medium">{guestName(booking, t('walkIn'))}</span>
                            <span className="shrink-0 text-[var(--fg-muted)]">{format.number(booking.party_size)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          ))}

          {showNow && (
            <div
              aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-[5] w-0.5 bg-[var(--danger)]"
              style={{ insetInlineStart: LABEL_PX + at(now) }} data-testid="timeline-now"
            />
          )}
        </div>
      </div>

      <ul className="flex flex-wrap gap-2" aria-label={t('timeline.legend')}>
        {BOOKING_KINDS.map((kind) => (
          <li key={kind} className="flex items-center gap-2 text-xs text-[var(--fg-secondary)]">
            <span
              aria-hidden="true" className={`h-3 w-5 rounded border-2 ${kind === 'noShow' ? 'border-dashed' : ''}`}
              style={{ background: KIND_TONE[kind].fill, borderColor: KIND_TONE[kind].stroke }}
            />
            {t(`timeline.kinds.${kind}`)}
          </li>
        ))}
        {showNow && (
          <li className="flex items-center gap-2 text-xs text-[var(--fg-secondary)]">
            <span aria-hidden="true" className="h-3 w-0.5 bg-[var(--danger)]" />
            {t('timeline.now')}
          </li>
        )}
      </ul>
    </div>
  )
}
