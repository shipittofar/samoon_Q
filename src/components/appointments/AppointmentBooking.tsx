'use client'

/**
 * Book a salon / clinic appointment: the service, who (a person or anyone
 * free), the day and a free time, then name and phone. Paid at the venue.
 * Used on the booking page and, with a fixed day, from the day route.
 */
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import { CalendarDays, CheckCircle2, Clock, Sparkles, UserRound, Users } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Ltr } from '@/components/ui'
import { TicketCard, ticketButtonClass } from '@/components/ui/TicketCard'
import { useMoney } from '@/hooks/use-money'
import { useAppointmentTimes, useBookAppointment } from '@/hooks/appointments'
import { useAuthStore } from '@/stores'
import { APPOINTMENT_REFUSALS, refusalCode, shiftDay } from './status'
import type { Appointment, AppointmentCatalog } from '@/types/appointment'
import { cn } from '@/utils'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone, todayIn } from '@/lib/datetime'

const ANYONE = ''
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export interface AppointmentBookingProps {
  branchId: string
  catalog: AppointmentCatalog
  initialServiceId?: string
  /** A fixed day (the day route's); otherwise the customer picks one. */
  day?: string
  /** Minutes past midnight the customer can be there: earlier times are hidden, the nearest is picked. */
  fromMin?: number
  onBooked?: (appointment: Appointment) => void
  /** The branch's zone: "today" is the branch's today. Missing means the platform's zone. */
  timeZone?: string
}

const chip = (on: boolean) =>
  cn(
    'inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 text-sm',
    on ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)] text-[var(--fg)] hover:bg-[var(--card-hover)]',
  )

export function AppointmentBooking({ branchId, catalog, initialServiceId, day: fixedDay, fromMin, onBooked, timeZone }: AppointmentBookingProps) {
  const t = useTranslations('appointments.book')
  const tRefusal = useTranslations('appointments.refusal')
  const pathname = usePathname()
  const dt = useDateTime()
  const qc = useQueryClient()
  const { format } = useMoney()
  const { user, isAuthenticated, isLoading: authLoading } = useAuthStore()
  const [serviceId, setServiceId] = useState(initialServiceId && catalog.services.some((s) => s.id === initialServiceId) ? initialServiceId : '')
  const [providerId, setProviderId] = useState(ANYONE)
  const today = useMemo(() => todayIn(branchTimeZone(timeZone)), [timeZone])
  const [day, setDay] = useState(fixedDay ?? today)
  const [time, setTime] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [booked, setBooked] = useState<Appointment | null>(null)
  const { mutate, isPending } = useBookAppointment()

  useEffect(() => {
    if (!user) return
    setName((v) => v || [user.first_name, user.last_name].filter(Boolean).join(' '))
    setPhone((v) => v || user.phone_number || '')
  }, [user])

  const service = catalog.services.find((s) => s.id === serviceId)
  const people = useMemo(
    () => catalog.providers.filter((p) => !serviceId || !p.service_ids.length || p.service_ids.includes(serviceId)),
    [catalog.providers, serviceId],
  )
  useEffect(() => {
    if (providerId && !people.some((p) => p.id === providerId)) setProviderId(ANYONE)
  }, [people, providerId])

  const { data: times, isLoading: timesLoading } = useAppointmentTimes({ branchId, serviceId, date: day, providerId: providerId || undefined })
  const shown = useMemo(() => (times ?? []).filter((f) => fromMin == null || toMin(f.time) >= fromMin - 5), [times, fromMin])
  useEffect(() => {
    setTime((cur) => {
      if (cur && shown.some((f) => f.time === cur)) return cur
      return fromMin != null && shown.length ? shown[0].time : ''
    })
  }, [shown, fromMin])

  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => shiftDay(today, i)), [today])
  const dayLabel = (iso: string) => {
    if (iso === today) return t('today')
    if (iso === shiftDay(today, 1)) return t('tomorrow')
    return dt.day(iso, 'weekdayDay')
  }
  const nameOf = (id: string) => catalog.providers.find((p) => p.id === id)?.name ?? ''

  const ready = service && time && name.trim().length >= 2 && phone.trim().length >= 6

  const submit = () => {
    if (!ready) return
    mutate(
      {
        branch_id: branchId, service_id: serviceId, provider_id: providerId || null, date: day, time,
        guest_name: name.trim(), guest_phone: phone.trim(), notes: notes.trim(),
      },
      {
        onSuccess: (a) => {
          toast.success(a.status === 'pending' ? t('requestSentToast') : t('bookedToast'))
          setBooked(a)
          onBooked?.(a)
        },
        onError: (err) => {
          const code = refusalCode(err)
          toast.error(code && (APPOINTMENT_REFUSALS as readonly string[]).includes(code) ? tRefusal(code) : t('failed'))
          setTime('')
          void qc.invalidateQueries({ queryKey: ['appointment-times'] })
        },
      },
    )
  }

  if (booked && !onBooked) {
    return (
      <TicketCard
        testId="appointment-booked"
        headingLevel={2}
        tone={booked.status === 'pending' ? 'accent' : 'success'}
        icon={CheckCircle2}
        title={booked.status === 'pending' ? t('requestSent') : t('booked')}
        description={t('bookedLine', { service: booked.service_name, person: booked.provider_name, date: dt.day(booked.local_date), time: dt.clock(booked.local_time) })}
        code={{ label: t('codeLabel'), value: <Ltr>{booked.code}</Ltr> }}
        qrValue={booked.code}
        rows={[
          { icon: CalendarDays, label: `${t('day')} · ${t('time')}`, value: `${dt.day(booked.local_date)} · ${dt.clock(booked.local_time)}`, wide: true },
          { icon: Sparkles, label: t('service'), value: booked.service_name },
          { icon: UserRound, label: t('who'), value: booked.provider_name },
        ]}
        actions={
          <>
            <Link href="/dashboard/appointments"><Button variant="secondary" className={ticketButtonClass}>{t('myAppointments')}</Button></Link>
            <Button className="h-11 w-full" onClick={() => { setBooked(null); setTime('') }}>{t('bookAnother')}</Button>
          </>
        }
      >
        <p className="text-sm text-[var(--fg-muted)]">{t('payThere')}</p>
      </TicketCard>
    )
  }

  return (
    <div className="space-y-5" data-testid="appointment-booking">
      {!authLoading && !isAuthenticated && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <p className="text-sm text-[var(--fg)]">{t('signInToBook')}</p>
          <Link href={`/login?redirect=${encodeURIComponent(pathname)}`}><Button size="sm">{t('signIn')}</Button></Link>
        </div>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-[var(--fg)]">{t('service')}</h3>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t('service')}>
          {catalog.services.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={serviceId === s.id}
              disabled={!s.available}
              onClick={() => setServiceId(s.id)}
              className={cn(
                'flex items-start justify-between gap-3 rounded-2xl border p-3 text-start disabled:opacity-50',
                serviceId === s.id ? 'border-[var(--accent)] bg-[var(--accent-subtle)]' : 'border-[var(--border)] hover:bg-[var(--card-hover)]',
              )}
            >
              <span className="min-w-0">
                <span className="block font-medium text-[var(--fg)]">{s.name}</span>
                <span className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)]">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {t('minutes', { count: s.duration_minutes })}
                </span>
              </span>
              <span className="shrink-0 text-sm text-[var(--fg)]">
                {s.price_is_starting ? t('from', { price: format(s.price, s.currency) }) : format(s.price, s.currency)}
              </span>
            </button>
          ))}
        </div>
      </section>

      {service && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-[var(--fg)]">{t('who')}</h3>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('who')}>
            <button type="button" role="radio" aria-checked={providerId === ANYONE} onClick={() => setProviderId(ANYONE)} className={chip(providerId === ANYONE)}>
              <Users className="h-4 w-4" aria-hidden="true" />
              {t('anyone')}
            </button>
            {people.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={providerId === p.id} onClick={() => setProviderId(p.id)} className={chip(providerId === p.id)}>
                <UserRound className="h-4 w-4" aria-hidden="true" />
                {p.name}
                {p.title && <span className="text-xs opacity-80">· {p.title}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {service && !fixedDay && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-[var(--fg)]">{t('day')}</h3>
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label={t('day')}>
            {days.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={day === d} onClick={() => setDay(d)} className={cn(chip(day === d), 'shrink-0')}>
                {dayLabel(d)}
              </button>
            ))}
          </div>
        </section>
      )}

      {service && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-[var(--fg)]">{t('time')}</h3>
          {timesLoading ? (
            <p className="py-2 text-sm text-[var(--fg-muted)]">…</p>
          ) : shown.length === 0 ? (
            <p className="rounded-xl bg-[var(--warning-subtle)] px-3 py-2 text-sm text-[var(--warning-text)]" data-testid="appointment-no-times">{t('noTimes')}</p>
          ) : (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('time')}>
              {shown.map((f) => (
                <button key={f.time} type="button" role="radio" aria-checked={time === f.time} onClick={() => setTime(f.time)} className={chip(time === f.time)}>
                  {dt.clock(f.time)}
                </button>
              ))}
            </div>
          )}
          {time && providerId === ANYONE && (
            <p className="text-xs text-[var(--fg-muted)]">
              {t('anyoneFree', { names: (shown.find((f) => f.time === time)?.provider_ids ?? []).map(nameOf).filter(Boolean).join('، ') })}
            </p>
          )}
        </section>
      )}

      {service && time && (
        <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="text-[var(--fg)]">{t('name')}</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={255} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-[var(--fg)]">{t('phone')}</span>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" dir="ltr" maxLength={32} />
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="text-[var(--fg)]">{t('notes')}</span>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} placeholder={t('notesPlaceholder')} />
          </label>
          <p className="text-xs text-[var(--fg-muted)]">{catalog.auto_confirm ? t('payThere') : t('needsConfirming')}</p>
          <Button className="w-full" size="lg" disabled={!ready || isPending || !isAuthenticated} onClick={submit} data-testid="appointment-submit">
            {isPending ? '…' : t('submit', { time, service: service.name })}
          </Button>
        </section>
      )}
    </div>
  )
}
