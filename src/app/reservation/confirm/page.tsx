'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Armchair, CheckCircle2, Calendar, Clock, Users, User, MapPin, Download, ExternalLink, Home, CalendarPlus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Ltr } from '@/components/ui'
import { TicketCard } from '@/components/ui/TicketCard'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { downloadIcs, buildGoogleCalendarUrl } from '@/lib/calendar'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'

function ReservationConfirmContent() {
  const t = useTranslations('reservation')
  const tTable = useTranslations('reservation.table')
  const dt = useDateTime()
  const params = useSearchParams()

  const code = params.get('code') || ''
  const date = params.get('date') || ''
  const time = params.get('time') || ''
  const guests = params.get('guests') || ''
  const name = params.get('name') || ''
  const branch = params.get('branch') || ''
  const status = params.get('status') || ''
  const id = params.get('id') || ''
  // "A-01", or "A-01 + A-02" for tables put together.
  const table = params.get('table') || ''

  // Graceful fallback when arriving without reservation context
  if (!code && !date) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col">
        <Header />
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[var(--card)] rounded-3xl border border-[var(--border)] shadow-xl p-8 text-center">
            <Calendar className="h-12 w-12 text-[var(--fg-subtle)] mx-auto mb-4"/>
            <h1 className="font-[var(--font-display)] text-xl font-bold text-[var(--fg)] mb-2">{t('noReservationFoundTitle')}</h1>
            <p className="text-sm text-[var(--fg-muted)] mb-6">
              {t('noReservationFoundDesc')}
            </p>
            <div className="flex flex-col gap-3">
              <Link href="/reservation"><Button className="w-full">{t('title')}</Button></Link>
              <Link href="/dashboard/reservations"><Button variant="secondary"className="w-full">{t('myReservations')}</Button></Link>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    )
  }

  const calendarEvent = {
    title: `Dinner Reservation at ${branch || 'Samoon'}`,
    date,
    time,
    durationMinutes: 120,
    description: `Confirmation code: ${code} · Guests: ${guests} · Name: ${name}`,
    location: branch || 'Samoon Platform',
    uid: id ? `${id}@samoon` : undefined,
  }

  const googleUrl = buildGoogleCalendarUrl(calendarEvent)

  const handleDownloadIcs = () => {
    downloadIcs(calendarEvent, `reservation-${code || 'samoon'}.ics`)
  }

  const displayDate = dt.day(date, 'dateFull')

  const details = [
    { icon: User, label: t('nameLabel'), value: name },
    { icon: Calendar, label: t('dateLabel'), value: displayDate || date },
    { icon: Clock, label: t('timeLabel'), value: dt.clock(time) },
    { icon: Users, label: t('guests'), value: t('peopleSuffix', { count: Number(guests) || 0 }) },
    ...(branch ? [{ icon: MapPin, label: t('branchLabel'), value: branch }] : []),
    ...(table ? [{ icon: Armchair, label: tTable('heading'), value: tTable('label', { code: table }) }] : []),
  ].filter((d) => d.value)

  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col">
      <Header />
      <div className="flex-1 flex items-center justify-center p-4 pb-16">
        <TicketCard
          className="max-w-3xl"
          icon={CheckCircle2}
          title={status === 'pending' ? t('requestSent') : t('confirmed')}
          description={status === 'pending' ? t('requestSentDesc') : t('lookForwardToSeeing')}
          code={{ label: t('confirmationCode'), value: <Ltr>{code}</Ltr> }}
          rows={details}
          actions={
            <>
              <Link href="/reservation">
                <Button variant="secondary"className="w-full">{t('makeAnotherReservation')}</Button>
              </Link>
              <Link href="/"className="flex items-center justify-center gap-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors">
                <Home className="h-3.5 w-3.5"/> {t('backToHome')}
              </Link>
            </>
          }
        >
          {/* Calendar actions */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--fg)] flex items-center gap-1.5">
              <CalendarPlus className="h-3.5 w-3.5 text-[var(--accent-text)]"/>
              {t('addToCalendar')}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                onClick={handleDownloadIcs}
                className="flex items-center gap-2 w-full px-4 py-2.5 rounded-xl border border-[var(--border)] text-sm text-[var(--fg)] hover:bg-[var(--card-hover)] hover:border-[var(--accent-border)]/50 transition-all text-start"
                aria-label={t('downloadIcsAria')}
              >
                <Download className="h-4 w-4 text-[var(--accent-text)] shrink-0"/>
                {t('downloadIcsFile')}
              </button>
              <a
                href={googleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 w-full px-4 py-2.5 rounded-xl border border-[var(--border)] text-sm text-[var(--fg)] hover:bg-[var(--card-hover)] hover:border-[var(--accent-border)]/50 transition-all"
                aria-label={t('addToGoogleCalendarAria')}
              >
                <ExternalLink className="h-4 w-4 text-[var(--accent-text)] shrink-0"/>
                {t('addToGoogleCalendar')}
              </a>
            </div>
          </div>
        </TicketCard>
      </div>
      <Footer />
    </div>
  )
}

export default function ReservationConfirmPage() {
  return <Suspense><ReservationConfirmContent /></Suspense>
}
