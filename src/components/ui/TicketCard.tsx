'use client'

/**
 * The ticket every "done" screen uses: a booked table, a placed order, a
 * booked appointment, a failed order. Two parts with a torn line between:
 *   the stub    the message (icon, title, a line) and a QR code of the
 *               confirmation code, in the screen's colour
 *   the receipt the code, the details as tiles, extra bits, then buttons
 * Wide and short, so the page fits without scrolling. In Persian and Arabic
 * the stub sits on the left and the receipt on the right; in English they
 * swap (the CSS follows the page's direction). On phones the stub is on top.
 * The stub comes first in the page, so readers hear the message before the
 * details. Styles: .ticket in globals.css.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import QRCode from 'qrcode'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/utils'

export type TicketTone = 'accent' | 'success' | 'danger'

export interface TicketRow {
  icon?: LucideIcon
  label: string
  value: ReactNode
  /** Take two tiles' width (a long value, such as date and time). */
  wide?: boolean
}

export interface TicketCardProps {
  tone?: TicketTone
  icon: LucideIcon
  title: ReactNode
  description?: ReactNode
  /** h1 on a page of its own, h2 inside another page. */
  headingLevel?: 1 | 2
  /** The code at the top of the receipt (confirmation code, order number). */
  code?: { label: string; value: ReactNode }
  /** Text the stub's QR code holds, normally the confirmation code. No QR when empty. */
  qrValue?: string
  /** A small chip beside the code (status). */
  badge?: ReactNode
  rows?: TicketRow[]
  /** Anything else on the receipt, under the tiles (order items, tracker). */
  children?: ReactNode
  /** Buttons at the bottom of the receipt, laid out in one row. */
  actions?: ReactNode
  /** A quiet link under the buttons (back to home). */
  footer?: ReactNode
  className?: string
  testId?: string
}

/**
 * A secondary button on the receipt: tinted fill and a firm border so it
 * reads as a button against the card, label always on one line. Give it to
 * plain <a>/<button> elements, or as className on <Button variant="secondary">.
 */
export const ticketButtonClass =
  'inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--card-hover)] px-4 text-sm font-medium text-[var(--fg)] shadow-sm transition-all hover:border-[var(--accent-border)] hover:bg-[var(--accent-subtle)] active:scale-[0.98]'

const TONES: Record<TicketTone, string> = {
  accent: 'bg-gradient-to-br from-[var(--accent)] to-[var(--accent-active)] text-[var(--accent-fg)]',
  success: 'bg-[var(--success)] text-[var(--success-fg)]',
  danger: 'bg-[var(--danger)] text-[var(--danger-fg)]',
}

/** The QR code as an SVG data URL; empty until it is made, or if it fails. */
function useQrSrc(value?: string) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let live = true
    if (!value) { setSrc(''); return }
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })
      .then((svg) => { if (live) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`) })
      .catch(() => { if (live) setSrc('') })
    return () => { live = false }
  }, [value])
  return src
}

export function TicketCard({
  tone = 'accent',
  icon: Icon,
  title,
  description,
  headingLevel = 1,
  code,
  qrValue,
  badge,
  rows = [],
  children,
  actions,
  footer,
  className,
  testId,
}: TicketCardProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  const shown = rows.filter((r) => r.value !== '' && r.value != null)
  const qrSrc = useQrSrc(qrValue)

  return (
    <motion.div
      initial={{ scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', damping: 20, stiffness: 200 }}
      className={cn('ticket', className)}
      data-testid={testId}
    >
      <div className={cn('ticket-stub', TONES[tone])}>
        <span className="ticket-notch ticket-notch-a" aria-hidden="true" />
        <span className="ticket-notch ticket-notch-b" aria-hidden="true" />
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.2, type: 'spring', stiffness: 300 }}
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-current/15"
        >
          <Icon className="h-6 w-6" aria-hidden="true" />
        </motion.div>
        <Heading className="font-[var(--font-display)] text-xl font-bold leading-tight">{title}</Heading>
        {description && <p className="text-xs leading-relaxed opacity-85">{description}</p>}
        {qrValue && (
          <div className="ticket-qr" data-testid="ticket-qr">
            {qrSrc && (
              // eslint-disable-next-line @next/next/no-img-element -- a generated data URL, nothing to optimise
              <img src={qrSrc} alt="" width={96} height={96} />
            )}
          </div>
        )}
      </div>

      <div className="ticket-receipt">
        {(code || badge) && (
          <div className="ticket-code">
            {code && (
              <div>
                <p className="text-xs text-[var(--fg-muted)]">{code.label}</p>
                <p className="font-[var(--font-display)] text-xl font-bold tracking-widest text-[var(--accent-text)]">{code.value}</p>
              </div>
            )}
            {badge}
          </div>
        )}
        {shown.length > 0 && (
          <dl className="ticket-tiles">
            {shown.map(({ icon: RowIcon, label, value, wide }) => (
              <div key={label} className={cn('ticket-tile', wide && 'ticket-tile-wide')}>
                {RowIcon && <RowIcon className="h-[18px] w-[18px] shrink-0 text-[var(--accent-text)]" aria-hidden="true" />}
                <div className="min-w-0">
                  <dt className="text-xs text-[var(--fg-muted)]">{label}</dt>
                  <dd className="text-sm font-medium text-[var(--fg)]">{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        )}
        {children}
        {actions && <div className="ticket-actions">{actions}</div>}
        {footer}
      </div>
    </motion.div>
  )
}
