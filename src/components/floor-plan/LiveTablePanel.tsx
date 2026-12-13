'use client'

/**
 * The selected table on the live floor: who is there or coming, what staff can
 * do next (seat, no-show, finish, move to other tables), its open orders, and
 * seating walk-in guests when it is free for long enough.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import { Armchair, Clock, ExternalLink, Footprints, Phone, ReceiptText, Users } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { QuantityStepper } from '@/components/ui/QuantityStepper'
import { ReservationActions } from '@/components/admin/ReservationActions'
import { TablePickerModal } from '@/components/admin/ReservationTables'
import { usePermission } from '@/hooks'
import { useSeatWalkIn } from '@/hooks/floor-live'
import { apiErrorMessage } from '@/services/superadmin.service'
import { asReservation, walkInRoom, type LiveFloor, type LiveReservation, type LiveTable } from '@/services/floor-live.service'
import type { PlanTable } from '@/types/floor-plan'
import { STATE_TONE, toneFor } from './LiveFloorCanvas'

const MAX_GUESTS = 50

export function guestName(r: Pick<LiveReservation, 'guest_name' | 'source'>, walkIn: string): string {
  return r.guest_name || (r.source === 'walk_in' ? walkIn : '—')
}

export function ReservationCard({ r, branchId, canManage }: { r: LiveReservation; branchId: string; canManage: boolean }) {
  const t = useTranslations('console.floorLive')
  const dt = useDateTime()
  const [moving, setMoving] = useState(false)
  const reservation = asReservation(r, branchId)
  return (
    <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-sunken)] p-3" data-testid="live-reservation">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[var(--fg)]">{guestName(r, t('walkIn'))}</span>
        {r.source === 'walk_in' && r.guest_name && (
          <span className="rounded-full bg-[var(--card)] px-2 py-0.5 text-xs text-[var(--fg-muted)]">{t('walkIn')}</span>
        )}
        {r.status === 'pending' && (
          <span className="rounded-full bg-[var(--info-subtle)] px-2 py-0.5 text-xs text-[var(--info-text)]">{t('pending')}</span>
        )}
        {r.late && (
          <span className="rounded-full bg-[var(--danger-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--danger-text)]">{t('late')}</span>
        )}
      </div>
      <dl className="grid gap-1.5 text-sm text-[var(--fg-secondary)]">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
          <dt className="sr-only">{t('guests')}</dt>
          <dd>{t('guestCount', { count: r.party_size })}</dd>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
          <dt className="sr-only">{t('when')}</dt>
          <dd dir="ltr">{dt.clock(r.time)}–{dt.clock(r.ends)}</dd>
        </div>
        {r.guest_phone && (
          <div className="flex items-center gap-2">
            <Phone className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
            <dt className="sr-only">{t('phone')}</dt>
            <dd><a href={`tel:${r.guest_phone}`} dir="ltr" className="hover:underline">{r.guest_phone}</a></dd>
          </div>
        )}
        {r.table_codes.length > 1 && (
          <div className="flex items-center gap-2">
            <Armchair className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
            <dt className="sr-only">{t('tables')}</dt>
            <dd>{r.table_codes.join(' + ')}</dd>
          </div>
        )}
      </dl>
      {r.notes && <p className="rounded-md bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--fg)]">{r.notes}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <ReservationActions reservation={reservation} />
        {canManage && (
          <Button size="sm" variant="ghost" onClick={() => setMoving(true)}>{t('move')}</Button>
        )}
        <Link
          href={`/console/reservations/${r.id}`}
          className="inline-flex min-h-[32px] items-center gap-1 px-2 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]"
        >
          {t('openReservation')}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
      {moving && <TablePickerModal reservation={reservation} onClose={() => setMoving(false)} />}
    </div>
  )
}

function WalkInForm({ table, branchId }: { table: PlanTable; branchId: string }) {
  const t = useTranslations('console.floorLive')
  const seat = useSeatWalkIn(branchId)
  const [guests, setGuests] = useState(Math.min(2, table.max_party))
  const [name, setName] = useState('')
  const submit = () =>
    seat.mutate(
      { tableIds: [table.id], guests, name: name.trim() },
      {
        onSuccess: () => {
          toast.success(t('walkInSeated', { code: table.code }))
          setName('')
        },
        onError: (err) => toast.error(apiErrorMessage(err, t('walkInFailed'))),
      },
    )
  return (
    <form
      className="space-y-3 rounded-lg border border-dashed border-[var(--border-strong)] p-3"
      onSubmit={(e) => { e.preventDefault(); submit() }}
      data-testid="walk-in-form"
    >
      <div className="flex items-center gap-2 font-medium text-[var(--fg)]">
        <Footprints className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
        {t('walkInTitle')}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-[var(--fg-secondary)]" id={`walk-in-guests-${table.id}`}>{t('guests')}</span>
        <QuantityStepper
          value={guests} onChange={setGuests} min={1} max={MAX_GUESTS} size="sm"
          decreaseLabel={t('fewer')} increaseLabel={t('more')}
        />
      </div>
      {guests > table.seats && (
        <p className="text-xs text-[var(--warning-text)]" role="status">{t('moreThanSeats', { seats: table.seats })}</p>
      )}
      <Input label={t('nameOptional')} value={name} maxLength={255} onChange={(e) => setName(e.target.value)} id={`walk-in-name-${table.id}`} />
      <Button type="submit" size="sm" className="w-full" loading={seat.isPending}>{t('seatNow')}</Button>
    </form>
  )
}

export function LiveTablePanel({ table, live, floor, branchId, areaName }: {
  table: PlanTable
  live: LiveTable | undefined
  floor: LiveFloor
  branchId: string
  areaName: string
}) {
  const t = useTranslations('console.floorLive')
  const dt = useDateTime()
  const canManage = usePermission('reservations.manage')
  const state = live?.state ?? 'free'
  const tone = toneFor(live) ?? STATE_TONE.free
  const room = live ? walkInRoom(floor, live) : 'ok'
  const coming = live?.state === 'reserved' ? live.reservation : live?.next

  return (
    <section aria-labelledby="live-table-title" className="space-y-4" data-testid="live-table-panel">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="live-table-title" className="text-xl font-semibold text-[var(--fg)]">
            {table.code}{table.name ? ` · ${table.name}` : ''}
          </h2>
          <span
            className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
            style={{ borderColor: tone.stroke, background: tone.fill, color: 'var(--fg)' }}
            data-testid="live-table-state"
          >
            {live?.reservation?.late && state === 'due' ? t('states.late') : t(`states.${state}`)}
          </span>
        </div>
        <p className="text-sm text-[var(--fg-muted)]">
          {t('seats', { count: table.seats })}{areaName ? ` · ${areaName}` : ''}
          {!table.bookable ? ` · ${t('notOnline')}` : ''}
        </p>
      </header>

      {live?.reservation && <ReservationCard r={live.reservation} branchId={branchId} canManage={canManage} />}
      {state === 'seated' && !live?.reservation && (
        <p className="text-sm text-[var(--fg-secondary)]">{t('seatedByOrder')}</p>
      )}

      {live && live.orders.open > 0 && (
        <Link
          href="/console/orders"
          className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm text-[var(--fg)] hover:bg-[var(--surface-sunken)]"
          data-testid="live-table-orders"
        >
          <ReceiptText className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
          <span>{t('openOrders', { count: live.orders.open })}</span>
          {live.orders.ready > 0 && (
            <span className="ms-auto rounded-full bg-[var(--warning-subtle)] px-2 py-0.5 text-xs text-[var(--warning-text)]">
              {t('readyOrders', { count: live.orders.ready })}
            </span>
          )}
        </Link>
      )}

      {live?.next && (
        <p className="text-sm text-[var(--fg-secondary)]" data-testid="live-table-next">
          {t('next', { time: dt.clock(live.next.time), name: guestName(live.next, t('walkIn')), count: live.next.party_size })}
        </p>
      )}

      {canManage && room === 'ok' && <WalkInForm key={table.id} table={table} branchId={branchId} />}
      {canManage && room === 'too_soon' && coming && (
        <p className="text-sm text-[var(--fg-muted)]" data-testid="walk-in-too-soon">{t('tooSoon', { time: dt.clock(coming.time) })}</p>
      )}
    </section>
  )
}
