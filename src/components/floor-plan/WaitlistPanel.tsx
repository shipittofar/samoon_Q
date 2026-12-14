'use client'

/**
 * The branch's waitlist beside the live floor: who is waiting, in order, and
 * the tables that fit each now (or at the time online guests wanted). Staff
 * add guests at the door, call them when their table is ready, seat them, or
 * book a freed table for online guests. Nothing happens without staff.
 */
import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { BellRing, Globe, ListPlus, Phone, UserRoundX } from 'lucide-react'
import { Skeleton, Ltr } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { QuantityStepper } from '@/components/ui/QuantityStepper'
import { usePermission } from '@/hooks'
import { useBranchWaitlist, useWaitlistActions, type WaitlistAction } from '@/hooks/waitlist'
import { useDateTime } from '@/i18n/hooks'
import { apiErrorMessage } from '@/services/superadmin.service'
import {
  bookableAhead, seatableNow, type BranchWaitlist, type ConsoleWaitlistEntry,
} from '@/services/waitlist.service'

const MAX_GUESTS = 50

const minutesSince = (from: string, now: string) => Math.max(0, Math.floor((Date.parse(now) - Date.parse(from)) / 60_000))

function AddForm({ branchId, onDone }: { branchId: string; onDone: () => void }) {
  const t = useTranslations('console.waitlist')
  const { add } = useWaitlistActions(branchId)
  const [guests, setGuests] = useState(2)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const submit = () =>
    add.mutate(
      { guests, name: name.trim(), phone: phone.trim() },
      {
        onSuccess: () => {
          toast.success(t('added'))
          onDone()
        },
        onError: (err) => toast.error(apiErrorMessage(err, t('failed'))),
      },
    )
  return (
    <form
      className="space-y-3 rounded-lg border border-dashed border-[var(--border-strong)] p-3"
      onSubmit={(e) => { e.preventDefault(); submit() }}
      data-testid="waitlist-add-form"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-[var(--fg-secondary)]">{t('guests')}</span>
        <QuantityStepper
          value={guests} onChange={setGuests} min={1} max={MAX_GUESTS} size="sm"
          decreaseLabel={t('fewer')} increaseLabel={t('more')}
        />
      </div>
      <Input label={t('nameOptional')} value={name} maxLength={255} onChange={(e) => setName(e.target.value)} />
      <Input label={t('phoneOptional')} type="tel" dir="ltr" value={phone} maxLength={32} onChange={(e) => setPhone(e.target.value)} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="flex-1" loading={add.isPending}>{t('add')}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>{t('cancel')}</Button>
      </div>
    </form>
  )
}

function Entry({ entry, list, branchId, canManage, place }: {
  entry: ConsoleWaitlistEntry
  list: BranchWaitlist
  branchId: string
  canManage: boolean
  place: number
}) {
  const t = useTranslations('console.waitlist')
  const dt = useDateTime()
  const format = useFormatter()
  const { act } = useWaitlistActions(branchId)
  const [chosen, setChosen] = useState<string | null>(null)
  const table = entry.fits.find((f) => f.id === chosen) ?? entry.fits[0]
  const now = seatableNow(entry, list.now)
  const ahead = bookableAhead(entry, list.now)
  const name = entry.guest_name || t('guestsNoName')
  const run = (action: WaitlistAction, done: string) =>
    act.mutate(action, {
      onSuccess: () => toast.success(done),
      onError: (err) => toast.error(apiErrorMessage(err, t('failed'))),
    })

  return (
    <li
      className={`space-y-2.5 rounded-lg border p-3 text-sm ${entry.status === 'called'
        ? 'border-[var(--info)] bg-[var(--info-subtle)]'
        : 'border-[var(--border)]'}`}
      data-testid={`waitlist-entry-${entry.id}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--surface-sunken)] text-xs font-semibold text-[var(--fg-secondary)]" aria-hidden="true">
          {format.number(place)}
        </span>
        <span className="font-semibold text-[var(--fg)]">{name}</span>
        <span className="text-[var(--fg-muted)]">{t('guestCount', { count: entry.party_size })}</span>
        {entry.source === 'online' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--card)] px-2 py-0.5 text-xs text-[var(--fg-secondary)]">
            <Globe className="h-3 w-3" aria-hidden="true" />
            {entry.wanted_time ? t('onlineFor', { time: dt.clock(entry.wanted_time) }) : t('online')}
          </span>
        )}
      </div>
      <p className="text-xs text-[var(--fg-muted)]">
        {entry.status === 'called' && entry.called_at
          ? t(entry.called_table_code ? 'calledAt' : 'called', {
            minutes: minutesSince(entry.called_at, list.now), table: entry.called_table_code,
          })
          : t('waitingFor', { minutes: minutesSince(entry.created_at, list.now) })}
        {entry.guest_phone && (
          <>
            {' · '}
            <a href={`tel:${entry.guest_phone}`} className="inline-flex items-center gap-1 hover:underline">
              <Phone className="h-3 w-3" aria-hidden="true" />
              <Ltr>{entry.guest_phone}</Ltr>
            </a>
          </>
        )}
      </p>
      {entry.notes && <p className="rounded-md bg-[var(--surface-sunken)] px-2 py-1 text-xs text-[var(--fg)]">{entry.notes}</p>}

      {entry.fits.length ? (
        <div role="radiogroup" aria-label={t(now ? 'fitsNow' : 'fitsThen')} className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[var(--fg-secondary)]">{t(now ? 'fitsNow' : 'fitsThen')}</span>
          {entry.fits.map((f) => (
            <button
              key={f.id} type="button" role="radio" aria-checked={f.id === table?.id} disabled={!canManage}
              onClick={() => setChosen(f.id)}
              className={`min-h-[28px] rounded-md border px-2 text-xs ${f.id === table?.id
                ? 'border-[var(--success)] bg-[var(--success-subtle)] font-semibold text-[var(--fg)]'
                : 'border-[var(--border)] text-[var(--fg-secondary)] hover:bg-[var(--surface-sunken)]'}`}
            >
              {f.code} · {format.number(f.seats)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-[var(--fg-muted)]">{t('noFit')}</p>
      )}

      {canManage && (
        <div className="flex flex-wrap gap-1.5">
          {now && entry.status === 'waiting' && (
            <Button
              size="sm" variant="secondary" leftIcon={<BellRing className="h-3.5 w-3.5" />} disabled={act.isPending}
              onClick={() => run({ kind: 'call', id: entry.id, tableId: table?.id }, t('calledToast', { name }))}
            >
              {t('call')}
            </Button>
          )}
          {now && table && (
            <Button
              size="sm" disabled={act.isPending}
              onClick={() => run({ kind: 'seat', id: entry.id, tableIds: [table.id] }, t('seatedToast', { name, table: table.code }))}
            >
              {t('seatAt', { table: table.code })}
            </Button>
          )}
          {ahead && table && (
            <Button
              size="sm" variant={now ? 'secondary' : 'default'} disabled={act.isPending}
              onClick={() => run({ kind: 'book', id: entry.id, tableId: table.id }, t('bookedToast', { name, table: table.code }))}
            >
              {t('bookAt', { table: table.code, time: dt.clock(entry.wanted_time) })}
            </Button>
          )}
          <Button
            size="sm" variant="ghost" leftIcon={<UserRoundX className="h-3.5 w-3.5" />} disabled={act.isPending}
            onClick={() => run({ kind: 'remove', id: entry.id }, t('removedToast', { name }))}
          >
            {t('remove')}
          </Button>
        </div>
      )}
    </li>
  )
}

export function WaitlistPanel({ branchId }: { branchId: string }) {
  const t = useTranslations('console.waitlist')
  const format = useFormatter()
  const canManage = usePermission('reservations.manage')
  const list = useBranchWaitlist(branchId)
  const [adding, setAdding] = useState(false)
  const entries = list.data?.entries ?? []
  // The first guests who can sit now at a free table: the floor's next move.
  // The first guest still waiting (not yet called) whom a free table suits now.
  const ready = entries.find((e) => e.status === 'waiting' && e.fits.length && list.data && seatableNow(e, list.data.now))
  const done = list.data?.done ?? {}
  const doneParts = (['seated', 'booked', 'left'] as const)
    .filter((s) => done[s])
    .map((s) => t(`done.${s}`, { count: done[s] ?? 0 }))

  return (
    <section aria-labelledby="waitlist-title" className="space-y-3" data-testid="waitlist">
      <div className="flex items-center justify-between gap-2">
        <h2 id="waitlist-title" className="flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
          {t('title')}
          {entries.length > 0 && (
            <span className="rounded-full bg-[var(--accent-subtle)] px-2 py-0.5 text-xs text-[var(--accent-text)]" data-testid="waitlist-count">
              {format.number(entries.length)}
            </span>
          )}
        </h2>
        {canManage && !adding && (
          <Button size="sm" variant="secondary" leftIcon={<ListPlus className="h-4 w-4" />} onClick={() => setAdding(true)}>
            {t('addGuests')}
          </Button>
        )}
      </div>

      {adding && <AddForm branchId={branchId} onDone={() => setAdding(false)} />}

      {list.isError ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[var(--fg-muted)]">{t('loadFailed')}</span>
          <Button size="sm" variant="ghost" onClick={() => list.refetch()}>{t('retry')}</Button>
        </div>
      ) : !list.data ? (
        <Skeleton className="h-24 w-full" />
      ) : !entries.length ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('empty')}</p>
      ) : (
        <>
          {ready && (
            <p role="status" className="rounded-lg bg-[var(--success-subtle)] px-3 py-2 text-sm text-[var(--fg)]" data-testid="waitlist-ready">
              {t('ready', { name: ready.guest_name || t('guestsNoName'), table: ready.fits[0].code })}
            </p>
          )}
          <ol className="space-y-2">
            {entries.map((entry, i) => (
              <Entry key={entry.id} entry={entry} list={list.data} branchId={branchId} canManage={canManage} place={i + 1} />
            ))}
          </ol>
        </>
      )}
      {doneParts.length > 0 && <p className="text-xs text-[var(--fg-muted)]">{doneParts.join(' · ')}</p>}
    </section>
  )
}
