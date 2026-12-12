'use client'

/**
 * The floor plan tables a reservation holds, and staff seating it elsewhere:
 * one table, several put together for a large party (tables not offered online
 * too), or none. A table another reservation holds at that time can't be
 * chosen; the server checks again.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Armchair, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { usePermission } from '@/hooks'
import { useReservationTableOptions, useSetReservationTables } from '@/hooks/reservation-tables'
import { changeRefusal, type TableOption } from '@/services/reservation-tables.service'
import { floorPlanErrorCode } from '@/services/floor-plan.service'
import type { Reservation } from '@/types'
import { cn } from '@/utils'

const OPEN_STATUSES: Reservation['status'][] = ['pending', 'confirmed', 'seated']

/** Chosen tables' seats against the party: enough, or how many are short. */
export function seatsShort(options: TableOption[], chosen: Set<string>, guests: number): number {
  const seats = options.filter((o) => chosen.has(o.id)).reduce((sum, o) => sum + o.seats, 0)
  return Math.max(0, guests - seats)
}

export function TablePickerModal({ reservation, onClose }: { reservation: Reservation; onClose: () => void }) {
  const t = useTranslations('console.reservationTables')
  const { data: options, isLoading, isError, refetch } = useReservationTableOptions(reservation.id)
  const save = useSetReservationTables()
  const [chosen, setChosen] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (options && chosen === null) setChosen(new Set(options.filter((o) => o.selected).map((o) => o.id)))
  }, [options, chosen])
  const floors = useMemo(() => {
    const groups = new Map<string, { name: string; rows: TableOption[] }>()
    for (const o of options ?? []) {
      const group = groups.get(o.floor_id) ?? { name: o.floor_name, rows: [] }
      group.rows.push(o)
      groups.set(o.floor_id, group)
    }
    return [...groups.values()]
  }, [options])

  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev ?? [])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const submit = () =>
    save.mutate(
      { id: reservation.id, tableIds: [...(chosen ?? [])] },
      {
        onSuccess: () => {
          toast.success(t('saved'))
          onClose()
        },
        onError: (err) => {
          const code = changeRefusal(err) ?? floorPlanErrorCode(err)
          toast.error(code === 'reservation_table_unavailable' ? t('taken') : code === 'table_not_found' ? t('gone') : t('failed'))
          void refetch()
        },
      },
    )

  const short = options && chosen ? seatsShort(options, chosen, reservation.guests) : 0

  return (
    <Modal open onClose={onClose} title={t('title')} description={t('description', { count: reservation.guests })} size="lg">
      {isLoading || chosen === null ? (
        isError ? (
          <div className="space-y-3 text-center">
            <p className="text-sm text-[var(--fg-muted)]">{t('loadFailed')}</p>
            <Button size="sm" variant="secondary" onClick={() => refetch()}>{t('retry')}</Button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--fg-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('loading')}
          </div>
        )
      ) : !options?.length ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('noPlan')}</p>
      ) : (
        <div className="space-y-4">
          {floors.map((floor) => (
            <fieldset key={floor.name} className="space-y-2">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">{floor.name}</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {floor.rows.map((o) => {
                  const on = chosen.has(o.id)
                  const blocked = !o.free && !on
                  return (
                    <label
                      key={o.id}
                      data-testid={`table-option-${o.code}`}
                      className={cn(
                        'flex min-h-[52px] items-start gap-3 rounded-lg border px-3 py-2 text-sm',
                        on ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)]' : 'border-[var(--border)]',
                        blocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                      )}
                    >
                      <input type="checkbox" className="mt-1" checked={on} disabled={blocked} onChange={() => toggle(o.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[var(--fg)]" dir="ltr">{o.code}</span>
                          <span className="text-xs text-[var(--fg-muted)]">{t('seats', { count: o.seats })}</span>
                        </span>
                        {(o.name || o.area_name) && (
                          <span className="block truncate text-xs text-[var(--fg-muted)]">{[o.name, o.area_name].filter(Boolean).join(' · ')}</span>
                        )}
                        <span className="mt-1 flex flex-wrap gap-1">
                          {!o.free && !o.selected && <Badge variant="danger">{t('busy')}</Badge>}
                          {!o.suits && <Badge variant="secondary">{t('partyRange', { min: o.min_party, max: o.max_party })}</Badge>}
                          {!o.bookable && <Badge variant="info">{t('notOnline')}</Badge>}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          ))}
          {chosen.size > 0 && short > 0 && (
            <p className="text-sm text-[var(--warning-text)]" role="status">{t('short', { count: short })}</p>
          )}
          {chosen.size === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('noneChosen')}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>{t('cancel')}</Button>
            <Button size="sm" loading={save.isPending} onClick={submit}>{t('save')}</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

export function ReservationTables({ reservation }: { reservation: Reservation }) {
  const t = useTranslations('console.reservationTables')
  const canManage = usePermission('reservations.manage')
  const [open, setOpen] = useState(false)
  const tables = reservation.tables ?? []
  const editable = canManage && OPEN_STATUSES.includes(reservation.status)

  return (
    <div className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <Armchair className="h-4 w-4 shrink-0 text-[var(--fg-subtle)]" aria-hidden="true" />
      <span className="w-32 shrink-0 text-[var(--fg-muted)]">{t('label')}</span>
      <span className="font-medium" data-testid="reservation-table-codes" dir="ltr">
        {tables.length ? tables.map((table) => table.code).join(' + ') : <span className="text-[var(--fg-muted)]" dir="auto">{t('none')}</span>}
      </span>
      {editable && (
        <Button size="sm" variant="secondary" className="ms-auto" onClick={() => setOpen(true)}>
          {tables.length ? t('change') : t('choose')}
        </Button>
      )}
      {open && <TablePickerModal reservation={reservation} onClose={() => setOpen(false)} />}
    </div>
  )
}
