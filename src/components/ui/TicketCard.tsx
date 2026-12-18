'use client'

/**
 * The ticket every "done" screen uses: a booked table, a placed order, a
 * booked appointment, a failed order. Two parts with a torn line between:
 *   the stub    the message (icon, title, a line), in the screen's colour
 *   the receipt the details as label … value lines, then extra bits, then buttons
 * In Persian and Arabic the stub sits on the left and the receipt on the right;
 * in English they swap (the CSS follows the page's direction). On phones the
 * stub is on top. The stub comes first in the page, so readers hear the
 * message before the details. Styles: .ticket in globals.css.
 */
import { type ReactNode } from 'react'
import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/utils'

export type TicketTone = 'accent' | 'success' | 'danger'

export interface TicketRow {
  icon?: LucideIcon
  label: string
  value: ReactNode
}

export interface TicketCardProps {
  tone?: TicketTone
  icon: LucideIcon
  title: ReactNode
  description?: ReactNode
  /** h1 on a page of its own, h2 inside another page. */
  headingLevel?: 1 | 2
  /** The big code at the top of the receipt (confirmation code, order number). */
  code?: { label: string; value: ReactNode }
  rows?: TicketRow[]
  /** Anything else on the receipt, under the lines (order tracker, calendar). */
  children?: ReactNode
  /** Buttons at the bottom of the receipt. */
  actions?: ReactNode
  className?: string
  testId?: string
}

const TONES: Record<TicketTone, string> = {
  accent: 'bg-gradient-to-br from-[var(--accent)] to-[var(--accent-active)] text-[var(--accent-fg)]',
  success: 'bg-[var(--success)] text-[var(--success-fg)]',
  danger: 'bg-[var(--danger)] text-[var(--danger-fg)]',
}

export function TicketCard({
  tone = 'accent',
  icon: Icon,
  title,
  description,
  headingLevel = 1,
  code,
  rows = [],
  children,
  actions,
  className,
  testId,
}: TicketCardProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  const shown = rows.filter((r) => r.value !== '' && r.value != null)

  return (
    <motion.div
      initial={{ scale: 0.94, opacity: 0 }}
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
          className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-current/15"
        >
          <Icon className="h-8 w-8" aria-hidden="true" />
        </motion.div>
        <Heading className="font-[var(--font-display)] text-2xl font-bold leading-tight">{title}</Heading>
        {description && <p className="text-sm leading-relaxed opacity-85">{description}</p>}
        <span className="ticket-barcode" aria-hidden="true" />
      </div>

      <div className="ticket-receipt">
        {code && (
          <div className="ticket-code">
            <p className="text-xs uppercase tracking-wider text-[var(--fg-muted)]">{code.label}</p>
            <p className="font-[var(--font-display)] text-2xl font-bold tracking-widest text-[var(--accent-text)]">{code.value}</p>
          </div>
        )}
        {shown.length > 0 && (
          <dl className="ticket-lines">
            {shown.map(({ icon: RowIcon, label, value }) => (
              <div key={label} className="ticket-line">
                <dt className="flex items-center gap-2 text-[var(--fg-muted)]">
                  {RowIcon && <RowIcon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />}
                  {label}
                </dt>
                <dd className="text-end font-medium text-[var(--fg)]">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {children}
        {actions && <div className="ticket-actions">{actions}</div>}
      </div>
    </motion.div>
  )
}
