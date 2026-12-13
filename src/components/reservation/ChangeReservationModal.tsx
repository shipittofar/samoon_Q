'use client'

/**
 * The customer changes their own open reservation: day, time, number of
 * guests, table or notes. Times and tables are the free ones for the
 * reservation itself (it never blocks its own time or table); the server
 * checks again and the business is told.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Skeleton } from '@/components/ui'
import { DateField } from '@/components/ui/DateField'
import { ReservationSlotPicker } from '@/components/reservation/ReservationSlotPicker'
import { TableChoice } from '@/components/reservation/TableChoice'
import { useChangeReservation, useChangeSlots, useChangeTables } from '@/hooks/reservation-tables'
import { freeSlotTimes } from '@/lib/reservation-slots'
import { addDays } from '@/lib/calendar-month'
import { branchTimeZone, todayIn } from '@/lib/datetime'
import { changeRefusal, type ReservationChanges } from '@/services/reservation-tables.service'
import type { Reservation } from '@/types'

const MAX_GUESTS = 20

/** Only what differs from the reservation as it is. */
export function reservationChanges(
  reservation: Reservation,
  form: { date: string; time: string; guests: number; tableId: string | null; notes: string },
): ReservationChanges {
  const changes: ReservationChanges = {}
  if (form.date !== reservation.date) changes.date = form.date
  if (form.time !== reservation.time) changes.time = form.time
  if (form.guests !== reservation.guests) changes.guests = form.guests
  const current = reservation.tables ?? []
  if (form.tableId && !(current.length === 1 && current[0].id === form.tableId)) changes.table_id = form.tableId
  if (form.notes !== (reservation.notes ?? '')) changes.notes = form.notes
  return changes
}

export function ChangeReservationModal({ reservation, onClose }: { reservation: Reservation; onClose: () => void }) {
  const t = useTranslations('dashboard.changeReservation')
  const tTable = useTranslations('reservation.table')
  const own = reservation.tables?.length === 1 ? reservation.tables[0].id : null
  const [date, setDate] = useState(reservation.date)
  const [time, setTime] = useState(reservation.time)
  const [guests, setGuests] = useState(reservation.guests)
  const [tableId, setTableId] = useState<string | null>(own)
  const [notes, setNotes] = useState(reservation.notes ?? '')
  const change = useChangeReservation()
  // Today where the branch is, not on the guest's device.
  const today = todayIn(branchTimeZone(reservation.time_zone))

  const { data: slots, isLoading: slotsLoading, isError: slotsError } = useChangeSlots(reservation.id, date, guests)
  const free = useMemo(() => (slots ? freeSlotTimes(slots) : undefined), [slots])
  const { data: tables, isLoading: tablesLoading } = useChangeTables(reservation.id, date, free?.includes(time) ? time : '', guests)

  // The chosen time or table is gone for this day or number of guests.
  useEffect(() => {
    if (free && time && !free.includes(time)) setTime('')
  }, [free, time])
  useEffect(() => {
    if (tableId && tables && !tables.some((table) => table.id === tableId)) setTableId(null)
  }, [tables, tableId])

  const changes = reservationChanges(reservation, { date, time, guests, tableId, notes })
  const nothing = Object.keys(changes).length === 0

  const save = () =>
    change.mutate(
      { id: reservation.id, changes },
      {
        onSuccess: () => {
          toast.success(t('saved'))
          onClose()
        },
        onError: (err) => {
          const code = changeRefusal(err)
          toast.error(code ? t(`refusal.${code}`) : t('failed'))
        },
      },
    )

  return (
    <Modal open onClose={onClose} title={t('title')} description={t('description')} size="lg">
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateField
            id="change-reservation-date"
            label={t('date')}
            required
            value={date}
            min={today}
            max={addDays(today, 60)}
            onChange={(v) => setDate(v)}
            className="h-10 border-[var(--border)]"
          />
          <div>
            <span className="mb-1.5 block text-sm font-medium text-[var(--fg)]">{t('guests')}</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" aria-label={t('fewer')} disabled={guests <= 1} onClick={() => setGuests((g) => g - 1)}>
                <Minus className="h-4 w-4" aria-hidden="true" />
              </Button>
              <span className="min-w-[3ch] text-center text-lg font-semibold text-[var(--fg)]" aria-live="polite" data-testid="change-guests">
                {guests}
              </span>
              <Button size="sm" variant="secondary" aria-label={t('more')} disabled={guests >= MAX_GUESTS} onClick={() => setGuests((g) => g + 1)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>

        <div>
          <span className="mb-2 block text-sm font-medium text-[var(--fg)]">{t('time')}</span>
          {slotsLoading ? (
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-9 w-20 rounded-xl" />)}
            </div>
          ) : slotsError ? (
            <p className="text-sm text-[var(--danger-text)]">{t('slotsFailed')}</p>
          ) : !slots?.length ? (
            <p className="text-sm text-[var(--fg-muted)]">{t('noSlots')}</p>
          ) : (
            <>
              {!free?.length && <p className="mb-2 text-sm text-[var(--fg-muted)]">{t('noFreeSlots')}</p>}
              <ReservationSlotPicker slots={slots} selected={time} onSelect={setTime} />
            </>
          )}
        </div>

        {time && (
          <TableChoice tables={tables} loading={tablesLoading} value={tableId} onChange={setTableId} branchId={reservation.branch_id} />
        )}
        {!time && reservation.tables && reservation.tables.length > 0 && (
          <p className="text-xs text-[var(--fg-muted)]">{tTable('pickTimeFirst')}</p>
        )}

        <Textarea label={t('notes')} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} />

        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>{t('cancel')}</Button>
          <Button size="sm" loading={change.isPending} disabled={nothing || !time} onClick={save}>{t('save')}</Button>
        </div>
      </div>
    </Modal>
  )
}
