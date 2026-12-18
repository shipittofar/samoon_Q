'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { Armchair, Calendar, Clock, Users, User, Phone, CheckCircle2, MapPin, AlertCircle, Minus, Plus } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Skeleton, Ltr } from '@/components/ui'
import { useCreateReservation, useDaySlots, useTenantsBranches } from '@/hooks'
import { freeSlotTimes } from '@/lib/reservation-slots'
import { useAuthStore, useBranchStore, useTenantStore } from '@/stores'
import { cn } from '@/utils'
import toast from 'react-hot-toast'
import { useTranslations } from 'next-intl'
import type { Reservation } from '@/types'
import { MapPinOff } from 'lucide-react'
import { resolveReservationPageView } from '@/lib/reservation-page-state'
import { ReservationPlacePicker } from '@/components/reservation/ReservationPlacePicker'
import { ReservationSlotPicker } from '@/components/reservation/ReservationSlotPicker'
import { TableChoice, tableLabel } from '@/components/reservation/TableChoice'
import { WaitlistOffer } from '@/components/reservation/WaitlistOffer'
import { useFreeTables } from '@/hooks/reservation-tables'
import { usePublicFloorPlan } from '@/hooks/floor-plans'
import { AppointmentBooking } from '@/components/appointments/AppointmentBooking'
import { useAppointmentCatalog } from '@/hooks/appointments'
import { BranchPicker } from '@/components/reservation/BranchPicker'
import { BookingStep, type StepState } from '@/components/reservation/BookingStep'
import { DayStrip } from '@/components/reservation/DayStrip'
import { SpecialRequests } from '@/components/reservation/SpecialRequests'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone, todayIn } from '@/lib/datetime'

// Schema messages are `validation` namespace keys (Phase E), resolved via
// `tValidation()` wherever `errors.<field>.message` is rendered below.
const reservationSchema = z.object({
  name: z.string().min(2, 'required'),
  phone_number: z.string().min(10, 'invalid_phone'),
  guests: z.number().min(1).max(20),
  date: z.string().min(1, 'required'),
  time: z.string().min(1, 'required'),
  notes: z.string().optional(),
  branch_id: z.string().min(1, 'required'),
})

type ReservationFormData = z.infer<typeof reservationSchema>

const GUEST_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8]
const MAX_GUESTS = 20

/** The booking steps, in order. */
type Step = 'date' | 'guests' | 'time' | 'space'

/** Server refusals the guest can act on (core/exceptions/reservations.py). */
const REFUSALS = ['reservation_time_unavailable', 'reservation_table_unavailable', 'reservation_already_booked', 'party_size_exceeds_capacity', 'reservations_disabled']

export default function ReservationPage() {
  const router = useRouter()
  const t = useTranslations('reservation')
  const tTable = useTranslations('reservation.table')
  const dt = useDateTime()
  const tValidation = useTranslations('validation')
  const tCommon = useTranslations('common')
  const pathname = usePathname()
  const queryClient = useQueryClient()
  const { user, isAuthenticated, isLoading: authLoading } = useAuthStore()
  const activeBranchId = useBranchStore((s) => s.activeBranch?.id)
  const activeBranchReservationsEnabled = useBranchStore((s) => s.activeBranch?.reservationsEnabled)
  const [confirmed, setConfirmed] = useState<Reservation | null>(null)
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedBranch, setSelectedBranch] = useState(() => activeBranchId ?? '')
  // A table chosen from the free ones; null: the server seats the party at the best one.
  const [tableId, setTableId] = useState<string | null>(null)
  const { mutate: createReservation, isPending: isSubmitting } = useCreateReservation()
  const {
    data: branches,
    isPending: branchesPending,
    isError: branchesError,
    refetch: refetchBranches,
  } = useTenantsBranches()
  const reservationBranches = (branches ?? []).filter((b) => b.reservationsEnabled === true)
  const noBusiness = useTenantStore((s) => s.tenantState !== 'loading' && !s.tenant)
  const pageView = resolveReservationPageView({
    noBusiness,
    branchesPending,
    branchesError,
    activeBranchReservationsEnabled,
    reservationBranchCount: reservationBranches.length,
  })

  const { register, handleSubmit, setValue, getValues, watch, trigger, formState: { errors } } = useForm<ReservationFormData>({
    resolver: zodResolver(reservationSchema),
    defaultValues: { guests: 2, branch_id: activeBranchId ?? '', date: '' },
  })

  useEffect(() => {
    if (activeBranchId) {
      setSelectedBranch(activeBranchId)
      setValue('branch_id', activeBranchId)
    }
  }, [activeBranchId, setValue])

  const watchedGuests = watch('guests')
  const watchedTime = watch('time')
  const { data: slots, isLoading: slotsLoading, isError: slotsError } = useDaySlots(selectedDate, selectedBranch, watchedGuests)
  // Taken and passed times stay in view, greyed out; only these can be picked.
  const freeTimes = useMemo(() => (slots ? freeSlotTimes(slots) : undefined), [slots])
  const { data: freeTables, isLoading: tablesLoading } = useFreeTables(selectedBranch, selectedDate, watchedTime ?? '', watchedGuests)
  // The branch's floor plan, fetched as soon as the branch is known so the place step opens on the map.
  usePublicFloorPlan(selectedBranch || undefined)
  // A salon or clinic with people set up takes appointments, not tables.
  const tAppt = useTranslations('appointments.book')
  const appointmentBranchId = selectedBranch || activeBranchId || ''
  // Bookable days are counted on the branch's calendar, not the visitor's.
  const branchZone = branchTimeZone((branches ?? []).find((b) => b.id === (selectedBranch || activeBranchId))?.timeZone)
  const branchToday = todayIn(branchZone)
  const { data: appointmentCatalog, isLoading: appointmentCatalogLoading } = useAppointmentCatalog(appointmentBranchId || undefined)

  // Signed in: start with the account's own name and phone.
  useEffect(() => {
    if (!user) return
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ')
    if (name && !getValues('name')) setValue('name', name)
    if (user.phone_number && !getValues('phone_number')) setValue('phone_number', user.phone_number)
  }, [user, getValues, setValue])

  // The chosen time is gone for this branch, day or number of guests.
  useEffect(() => {
    if (freeTimes && watchedTime && !freeTimes.includes(watchedTime)) setValue('time', '')
  }, [freeTimes, watchedTime, setValue])

  // The chosen table is no longer free (or no longer suits the party) at the chosen time.
  useEffect(() => {
    if (tableId && (!watchedTime || (freeTables && !freeTables.some((table) => table.id === tableId)))) setTableId(null)
  }, [freeTables, tableId, watchedTime])

  // One step open at a time; null: everything chosen, all steps folded.
  const [step, setStep] = useState<Step | null>('date')
  const [guestsConfirmed, setGuestsConfirmed] = useState(false)
  const [editContact, setEditContact] = useState(false)
  const showSpace = !!watchedTime && (tablesLoading || !!freeTables?.length)
  const missingStep = (): Step => (!selectedDate ? 'date' : !guestsConfirmed ? 'guests' : 'time')
  const stateOf = (s: Step): StepState => {
    if (step === s) return 'open'
    const done = { date: !!selectedDate, guests: guestsConfirmed, time: !!watchedTime, space: true }[s]
    return done ? 'done' : 'waiting'
  }

  // The chosen time went away (another day, party size or branch): open the step that needs an answer.
  useEffect(() => {
    if (step === null && (!selectedDate || !watchedTime)) setStep(!selectedDate ? 'date' : !guestsConfirmed ? 'guests' : 'time')
  }, [step, selectedDate, watchedTime, guestsConfirmed])

  const pickDate = (day: string) => {
    setSelectedDate(day)
    setValue('date', day, { shouldValidate: true })
    setStep(!guestsConfirmed ? 'guests' : !watchedTime ? 'time' : null)
  }
  const pickGuests = (n: number) => {
    setValue('guests', n)
    setGuestsConfirmed(true)
    setStep(!selectedDate ? 'date' : watchedTime ? null : 'time')
  }
  const pickTime = (time: string) => {
    setValue('time', time, { shouldValidate: true })
    setStep('space')
  }
  const chooseBranch = (id: string) => {
    if (id === selectedBranch) return
    setSelectedBranch(id)
    setValue('branch_id', id)
    setStep(missingStep())
  }

  const onSubmit = (data: ReservationFormData) => {
    createReservation({ ...data, ...(tableId ? { table_id: tableId } : {}) }, {
      onSuccess: (res) => {
        toast.success(res.status === 'pending' ? t('requestSentToast') : t('reservationConfirmedToast'))
        const branchName = reservationBranches.find((b) => b.id === data.branch_id)?.name || ''
        const params = new URLSearchParams({
          code: res.confirmation_code ?? '',
          date: res.date,
          time: res.time,
          guests: String(res.guests),
          name: res.name,
          branch: branchName,
          status: res.status,
          id: res.id,
          ...(res.tables?.length ? { table: res.tables.map((table) => table.code).join(' + ') } : {}),
        })
        router.push(`/reservation/confirm?${params.toString()}`)
        setConfirmed(res)
      },
      onError: (err) => {
        const code = (err as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code
        toast.error(code && REFUSALS.includes(code) ? t(`refusal.${code}`) : t('reservationFailed'))
        void queryClient.invalidateQueries({ queryKey: ['available-slots'] })
        void queryClient.invalidateQueries({ queryKey: ['reservation-tables'] })
      },
    })
  }

  if (confirmed) {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <div className="pb-16 flex items-center justify-center min-h-screen">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="max-w-md w-full mx-4 bg-[var(--card)] rounded-3xl border border-[var(--border)] shadow-2xl overflow-hidden"
          >
            <div className="bg-gradient-to-br from-[var(--accent)] to-[var(--accent-active)] p-8 text-center">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2, type: 'spring' }} className="inline-flex items-center justify-center h-20 w-20 rounded-full bg-white/20 mb-4">
                <CheckCircle2 className="h-10 w-10 text-white"/>
              </motion.div>
              <h2 className="font-[var(--font-display)] text-2xl font-bold text-white mb-1">{confirmed.status === 'pending' ? t('requestSent') : t('confirmed')}</h2>
              <p className="text-white/80 text-sm">{confirmed.status === 'pending' ? t('requestSentDesc') : t('lookForwardToSeeing')}</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-[var(--card-hover)] rounded-2xl p-4 text-center">
                <p className="text-xs text-[var(--fg-muted)] uppercase tracking-wider mb-1">{t('confirmationCode')}</p>
                <p className="font-[var(--font-display)] text-2xl font-bold text-[var(--accent-text)]"><Ltr>{confirmed.confirmation_code}</Ltr></p>
              </div>
              <div className="space-y-3 text-sm">
                {[
                  { icon: User, label: t('name'), value: confirmed.name },
                  { icon: Calendar, label: t('date'), value: dt.day(confirmed.date, 'dateFull') },
                  { icon: Clock, label: t('time'), value: dt.clock(confirmed.time) },
                  { icon: Users, label: t('guests'), value: t('peopleSuffix', { count: confirmed.guests }) },
                  ...(confirmed.tables?.length ? [{ icon: Armchair, label: tTable('heading'), value: tableLabel(tTable, confirmed.tables) }] : []),
                ].map(({ icon: Icon, label, value }) => (
                  <div key={label} className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center shrink-0">
                      <Icon className="h-4 w-4 text-[var(--accent-text)]"/>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--fg-muted)]">{label}</p>
                      <p className="font-medium text-[var(--fg)]">{value}</p>
                    </div>
                  </div>
                ))}
              </div>
              <Button className="w-full"onClick={() => setConfirmed(null)}>{t('makeAnotherReservation')}</Button>
            </div>
          </motion.div>
        </div>
        <Footer />
      </div>
    )
  }

  if (appointmentCatalog?.enabled && appointmentBranchId) {
    const otherBranches = (branches ?? []).length > 1 ? branches ?? [] : []
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <div className="pb-16">
          <div className="bg-gradient-to-b from-[var(--accent-subtle)] to-transparent py-12">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
              <h1 className="font-[var(--font-display)] text-4xl sm:text-5xl font-bold text-[var(--fg)] mb-3">{tAppt('title')}</h1>
              <p className="text-[var(--fg-muted)] max-w-lg mx-auto">{tAppt('subtitle')}</p>
            </div>
          </div>
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 space-y-5">
            {otherBranches.length > 0 && (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('chooseBranch')}>
                {otherBranches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    role="radio"
                    aria-checked={b.id === appointmentBranchId}
                    onClick={() => { setSelectedBranch(b.id); setValue('branch_id', b.id) }}
                    className={cn(
                      'min-h-[40px] rounded-xl border px-3 text-sm',
                      b.id === appointmentBranchId ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent-text)]' : 'border-[var(--border)] text-[var(--fg)]',
                    )}
                  >
                    <MapPin className="me-1 inline h-3.5 w-3.5" aria-hidden="true" />
                    {b.name}
                  </button>
                ))}
              </div>
            )}
            <AppointmentBooking key={appointmentBranchId} branchId={appointmentBranchId} timeZone={branchZone} catalog={appointmentCatalog} />
          </div>
        </div>
        <Footer />
      </div>
    )
  }

  if (pageView === 'loading' || appointmentCatalogLoading) {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <div
          className="pb-16"
          role="status"
          aria-busy="true"
          aria-label={t('loadingAria')}
        >
          <div className="bg-gradient-to-b from-[var(--accent-subtle)] to-transparent py-12">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-3">
              <Skeleton className="h-4 w-32 mx-auto" />
              <Skeleton className="h-10 w-72 mx-auto" />
              <Skeleton className="h-4 w-96 max-w-full mx-auto" />
            </div>
          </div>
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 space-y-6">
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-56 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-14 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    )
  }

  // No business chosen (direct visit to /reservation): pick one right here —
  // by name or near the visitor — then book at that branch.
  if (pageView === 'no-business') {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <ReservationPlacePicker />
        <Footer />
      </div>
    )
  }

  if (pageView === 'error') {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <div className="flex flex-col items-center justify-center min-h-screen gap-4 text-center px-4">
          <AlertCircle className="h-12 w-12 text-[var(--danger-text)]"/>
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)]">{t('failedToLoadTitle')}</h2>
          <p className="text-[var(--fg-muted)]">{t('failedToLoadDesc')}</p>
          <Button variant="secondary" onClick={() => { void refetchBranches() }}>{tCommon('retry')}</Button>
        </div>
      </div>
    )
  }

  if (pageView === 'unavailable-branch') {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <div className="flex flex-col items-center justify-center min-h-screen gap-4 text-center px-4">
          <MapPinOff className="h-12 w-12 text-[var(--fg-subtle)]"/>
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)]">{t('reservationsUnavailableTitle')}</h2>
          <p className="text-[var(--fg-muted)]">{t('reservationsUnavailableDesc')}</p>
        </div>
      </div>
    )
  }

  if (pageView === 'unavailable-empty') {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <div className="flex flex-col items-center justify-center min-h-screen gap-4 text-center px-4">
          <MapPinOff className="h-12 w-12 text-[var(--fg-subtle)]"/>
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)]">{t('reservationsUnavailableTitle')}</h2>
          <p className="text-[var(--fg-muted)]">{t('noReservationBranchesDesc')}</p>
        </div>
      </div>
    )
  }

  const stepTitle = (s: Step) => t(`steps.${s}`)
  const chosenTable = freeTables?.find((tb) => tb.id === tableId)
  const tableSummary = chosenTable ? tTable('label', { code: chosenTable.code }) : tTable('any')
  const summaryParts = [
    selectedDate ? dt.day(selectedDate, 'weekdayDay') : null,
    watchedTime ? dt.clock(watchedTime) : null,
    t('peopleSuffix', { count: watchedGuests }),
    watchedTime && freeTables?.length ? tableSummary : null,
  ].filter(Boolean) as string[]
  const ready = !!selectedBranch && !!selectedDate && !!watchedTime
  const notes = watch('notes') ?? ''
  const contactName = watch('name')
  const contactPhone = watch('phone_number')
  const contactOpen = editContact || !!errors.name || !!errors.phone_number || !contactName || !contactPhone
  // The button stays off until everything the booking needs is filled in.
  const complete = ready && isAuthenticated && reservationSchema.shape.name.safeParse(contactName ?? '').success
    && reservationSchema.shape.phone_number.safeParse(contactPhone ?? '').success

  const submitButton = (className?: string) => (
    <Button
      type="submit"
      className={cn('w-full disabled:border-transparent disabled:bg-[var(--card-hover)] disabled:text-[var(--fg-subtle)] disabled:opacity-100 disabled:shadow-none', className)}
      size="lg"
      loading={isSubmitting}
      disabled={!complete}
      leftIcon={<CheckCircle2 className="h-5 w-5" />}
    >
      {isSubmitting ? t('confirmingReservation') : t('confirmReservationButton')}
    </Button>
  )

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Header />
      <div className="pb-28 lg:pb-16">
        <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
          <div className="mb-5">
            <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)] sm:text-3xl">{t('reserveYourTable')}</h1>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">{t('bookPerfectExperience')}</p>
          </div>

          {!authLoading && !isAuthenticated && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <p className="text-sm text-[var(--fg)]">{t('signInToReserve')}</p>
              <Link href={`/login?redirect=${encodeURIComponent(pathname)}`}>
                <Button size="sm">{t('signIn')}</Button>
              </Link>
            </div>
          )}

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-6"
          >
            {/* Branch: its own column on a wide screen (right in Persian, left in English). */}
            <div className="lg:col-start-1 lg:row-start-1">
              <BranchPicker branches={reservationBranches} value={selectedBranch} onChange={chooseBranch} />
            </div>

            {/* The steps: day, guests, time, place. */}
            <div className="space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <BookingStep
                index={1}
                title={stepTitle('date')}
                state={stateOf('date')}
                summary={selectedDate ? dt.day(selectedDate, 'dateFull') : null}
                onOpen={() => setStep('date')}
                testId="step-date"
              >
                <DayStrip today={branchToday} value={selectedDate} maxDays={60} onChange={pickDate} />
                {errors.date && <p className="mt-2 text-xs text-[var(--danger-text)]">{tValidation(errors.date.message)}</p>}
              </BookingStep>

              <BookingStep
                index={2}
                title={stepTitle('guests')}
                state={stateOf('guests')}
                summary={t('peopleSuffix', { count: watchedGuests })}
                onOpen={() => setStep('guests')}
                testId="step-guests"
              >
                <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t('guests')}>
                  {GUEST_OPTIONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={watchedGuests === n}
                      onClick={() => pickGuests(n)}
                      className={cn(
                        'h-11 w-11 rounded-xl border-2 text-sm font-medium transition-all',
                        watchedGuests === n
                          ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'border-[var(--border)] text-[var(--fg)] hover:border-[var(--accent-border)]/60',
                      )}
                    >
                      {n}
                    </button>
                  ))}
                  <div className="flex h-11 items-center gap-1 rounded-xl border-2 border-[var(--border)] px-1">
                    <button
                      type="button"
                      onClick={() => setValue('guests', Math.max(1, watchedGuests - 1))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--card-hover)]"
                      aria-label={t('fewerGuests')}
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-[2.5rem] text-center text-sm font-semibold text-[var(--fg)]" aria-live="polite">{watchedGuests}</span>
                    <button
                      type="button"
                      onClick={() => setValue('guests', Math.min(MAX_GUESTS, watchedGuests + 1))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--card-hover)]"
                      aria-label={t('moreGuestsAria')}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <Button type="button" size="sm" variant="secondary" onClick={() => pickGuests(watchedGuests)}>
                    {t('steps.next')}
                  </Button>
                </div>
              </BookingStep>

              <BookingStep
                index={3}
                title={stepTitle('time')}
                state={stateOf('time')}
                summary={watchedTime ? dt.clock(watchedTime) : null}
                onOpen={() => setStep('time')}
                testId="step-time"
              >
                {slotsLoading ? (
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-9 w-20 rounded-xl" />)}
                  </div>
                ) : slotsError ? (
                  <p className="text-sm text-[var(--danger-text)]">{t('slotsFailed')}</p>
                ) : !slots?.length ? (
                  <p className="text-sm text-[var(--fg-muted)]">{t('noSlots')}</p>
                ) : (
                  <>
                    {!freeTimes?.length && (
                      <p className="mb-3 text-sm text-[var(--fg-muted)]">
                        {t(slots.some((s) => s.status === 'full') ? 'noFreeSlots' : 'noSlots')}
                      </p>
                    )}
                    <ReservationSlotPicker slots={slots} selected={watchedTime} onSelect={pickTime} />
                    <WaitlistOffer
                      key={`${selectedBranch}|${selectedDate}|${watchedGuests}`}
                      branchId={selectedBranch} date={selectedDate} guests={watchedGuests} slots={slots}
                      signedIn={isAuthenticated}
                      getContact={async () => {
                        if (!(await trigger(['name', 'phone_number']))) {
                          setEditContact(true)
                          return null
                        }
                        const { name, phone_number, notes: n } = getValues()
                        return { name, phone: phone_number, notes: n }
                      }}
                    />
                  </>
                )}
                {errors.time && <p className="mt-2 text-xs text-[var(--danger-text)]">{tValidation(errors.time.message)}</p>}
              </BookingStep>

              {showSpace && (
                <BookingStep
                  index={4}
                  title={stepTitle('space')}
                  state={stateOf('space')}
                  summary={tableSummary}
                  onOpen={() => setStep('space')}
                  testId="step-space"
                >
                  <TableChoice tables={freeTables} loading={tablesLoading} value={tableId} onChange={setTableId} branchId={selectedBranch} />
                </BookingStep>
              )}
            </div>

            {/* Who it's for, special requests, and the button: under the branch on a wide screen, after the steps on a phone. */}
            <div className="space-y-3 lg:sticky lg:top-20 lg:col-start-1 lg:row-start-2 lg:self-start">
              <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" aria-label={t('summaryAria')}>
                <div className="hidden lg:block">
                  <p className="text-xs text-[var(--fg-muted)]">{t('summaryTitle')}</p>
                  <p className="mt-0.5 text-sm font-semibold text-[var(--fg)]" data-testid="booking-summary">
                    {ready ? summaryParts.join(' · ') : t('summaryEmpty')}
                  </p>
                </div>

                {contactOpen ? (
                  <div className="space-y-3">
                    <Input label={t('fullName')} required {...register('name')} error={errors.name?.message ? tValidation(errors.name.message) : undefined} leftIcon={<User className="h-3.5 w-3.5" />} />
                    <Input label={t('phone_number')} type="tel" required {...register('phone_number')} error={errors.phone_number?.message ? tValidation(errors.phone_number.message) : undefined} leftIcon={<Phone className="h-3.5 w-3.5" />} />
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 border-[var(--border)] lg:border-t lg:pt-3" data-testid="contact-line">
                    <div className="min-w-0">
                      <p className="text-xs text-[var(--fg-muted)]">{t('bookingFor')}</p>
                      <p className="truncate text-sm text-[var(--fg)]">
                        {contactName} · <Ltr>{contactPhone}</Ltr>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditContact(true)}
                      className="min-h-[36px] shrink-0 rounded-lg px-3 text-sm font-medium text-[var(--accent-text)] hover:bg-[var(--accent-subtle)]"
                    >
                      {t('steps.change')}
                    </button>
                  </div>
                )}

                <SpecialRequests value={notes} onChange={(v) => setValue('notes', v)} />

                {submitButton('hidden lg:flex')}
              </section>
            </div>

            {/* Phone: what's chosen and the button stay at the bottom of the screen. */}
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--card)]/95 px-4 py-3 backdrop-blur lg:hidden" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
              <p className="mb-2 truncate text-center text-xs text-[var(--fg-muted)]" aria-live="polite">
                {ready ? summaryParts.join(' · ') : t('summaryEmpty')}
              </p>
              {submitButton()}
            </div>
          </form>
        </div>
      </div>
      <Footer />
    </div>
  )
}
