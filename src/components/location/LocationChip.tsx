'use client'

/**
 * LocationChip — Phase L2. "📍 Near you: Tehran · ±30 m" with one tap to fix
 * it. Mounts the single live-location watcher (useUserLocation({ watch: true })).
 */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, ChevronDown, Crosshair, MapPin } from 'lucide-react'
import { cn } from '@/utils'
import { useUserLocation } from '@/hooks/location'
import { describeAccuracy } from '@/lib/location/evaluate'
import { LocationPickerModal } from './LocationPickerModal'

export function LocationChip({
  className,
  variant = 'chip',
  buttonClassName,
  iconClassName,
  compact = false,
}: {
  className?: string
  /** One short line: "Use my location" as an icon button, no permission note (the picker explains it). */
  compact?: boolean
  /** 'icon': one round button (floating Discover map controls); the label becomes its accessible name. */
  variant?: 'chip' | 'icon'
  buttonClassName?: string
  iconClassName?: string
}) {
  const t = useTranslations('location')
  const loc = useUserLocation({ watch: true })
  const [open, setOpen] = useState(false)
  const [autoLocate, setAutoLocate] = useState(false)
  const { location, status, pending } = loc

  // A doubtful fix opens the confirmation map once, automatically — only when
  // a question newly appears, not for every reading while it is pending.
  const hasPending = pending !== null
  const [wasPending, setWasPending] = useState(false)
  useEffect(() => {
    if (hasPending && !wasPending) setOpen(true)
    setWasPending(hasPending)
  }, [hasPending, wasPending])

  const accuracy = describeAccuracy(location.source === 'gps' ? location.accuracyM : null)
  const place = location.area && location.city
    ? t('placeWithArea', { area: location.area, city: location.city })
    : location.city

  let label: string
  if (location.source === 'gps') label = place ? t('nearYouIn', { place }) : t('nearYou')
  else if (location.source === 'manual') label = place ? t('chosenIn', { place }) : t('chosenLocation')
  else if (location.source === 'address') label = place ? t('fromAddressIn', { place }) : t('fromAddress')
  else label = t('defaultArea')

  // Always offer it (also after a denial — the customer may have re-allowed it).
  const canUseDevice = status !== 'disabled' && status !== 'unsupported'

  const picker = (
    <LocationPickerModal
      open={open}
      onClose={() => {
        setOpen(false)
        // Closing an open question = "not now": stop asking this session.
        if (loc.pending) loc.dismissPending()
      }}
      loc={loc}
      autoLocate={autoLocate}
    />
  )

  if (variant === 'icon') {
    const name = pending ? t('confirmNeeded') : label
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setAutoLocate(false)
            setOpen(true)
          }}
          className={cn(
            'inline-flex items-center justify-center rounded-full border shadow-md transition-colors',
            pending
              ? 'border-[var(--warning-border,var(--border))] bg-[var(--warning-subtle)] text-[var(--warning-text)]'
              : 'border-[var(--border)] bg-[var(--card)] text-[var(--accent-text)] hover:bg-[var(--card-hover)]',
            buttonClassName,
            className,
          )}
          aria-label={`${t('changeLocationAria')}: ${name}`}
          title={name}
          data-testid="location-chip"
          data-location-source={location.source}
        >
          {pending
            ? <AlertTriangle className={cn('h-4 w-4', iconClassName)} aria-hidden="true" />
            : <MapPin className={cn('h-4 w-4', iconClassName)} aria-hidden="true" />}
        </button>
        {picker}
      </>
    )
  }

  return (
    <div className={cn('flex items-center gap-2 text-sm', compact ? 'min-w-0' : 'flex-wrap', className)} data-testid="location-chip" data-location-source={location.source}>
      <button
        type="button"
        onClick={() => {
          setAutoLocate(false)
          setOpen(true)
        }}
        className={cn(
          'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 transition-colors',
          pending
            ? 'border-[var(--warning-border,var(--border))] bg-[var(--warning-subtle)] text-[var(--warning-text)]'
            : 'border-[var(--border)] bg-[var(--card)] text-[var(--fg)] hover:bg-[var(--card-hover)]',
        )}
        aria-label={t('changeLocationAria')}
      >
        {pending ? <AlertTriangle className="h-4 w-4" aria-hidden="true" /> : <MapPin className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />}
        <span className={cn('truncate', compact ? 'max-w-[45vw] sm:max-w-[40ch]' : 'max-w-[60vw]')}>{pending ? t('confirmNeeded') : label}</span>
        {accuracy && !pending && (
          <span className="text-xs text-[var(--fg-muted)]">{t(`accuracy_${accuracy.unit}`, { value: accuracy.value })}</span>
        )}
        <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
      </button>

      {location.source !== 'gps' && canUseDevice && (
        <button
          type="button"
          onClick={() => {
            // Open the picker and ask the device right away: the customer sees
            // the result (or why it failed) and can retry.
            setAutoLocate(true)
            setOpen(true)
          }}
          className={cn(
            'inline-flex min-h-[36px] items-center text-[var(--accent-text)]',
            compact
              ? 'min-w-[36px] justify-center rounded-full border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)]'
              : 'gap-1 rounded-full px-2 py-1.5 hover:underline',
          )}
          aria-label={compact ? t('useMyLocation') : undefined}
          title={compact ? (status === 'denied' ? `${t('useMyLocation')} — ${t('permissionDenied')}` : t('useMyLocation')) : undefined}
        >
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          {!compact && t('useMyLocation')}
        </button>
      )}
      {!compact && status === 'denied' && location.source !== 'manual' && (
        <span className="text-xs text-[var(--fg-muted)]">{t('permissionDenied')}</span>
      )}

      {picker}
    </div>
  )
}
