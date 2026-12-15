'use client'

/**
 * Checking a customer's reward code at the counter and marking it used. Lives
 * on the console loyalty page and, behind a button, on the staff order screens.
 */
import { useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import { Ticket } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { refusalCode } from '@/components/appointments/status'
import { useConsoleBranchId, usePermission } from '@/hooks'
import { useLookupCode, useUseCode } from '@/hooks/loyalty'
import { useTenantStore } from '@/stores'
import type { Redemption } from '@/types/loyalty'
import { PhoneLink } from '@/components/ui'
import { cn } from '@/utils'

/** Who may mark a code used (the same list the server checks; cashiers and waiters have orders.manage). */
export function useCanUseCode(): boolean {
  const manage = usePermission('loyalty.manage')
  const orders = usePermission('orders.manage')
  const reservations = usePermission('reservations.manage')
  return manage || orders || reservations
}

export function CodeCheck({ bare = false }: { bare?: boolean }) {
  const t = useTranslations('loyaltyConsole.code')
  const dt = useDateTime()
  const branchId = useConsoleBranchId()
  const lookup = useLookupCode()
  const use = useUseCode()
  const [code, setCode] = useState('')
  const [found, setFound] = useState<Redemption | null>(null)

  const check = (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim()) return
    setFound(null)
    lookup.mutate(code, {
      onSuccess: setFound,
      onError: (err) => toast.error(refusalCode(err) === 'redemption_not_found' ? t('notFound') : t('failed')),
    })
  }
  const markUsed = (row: Redemption) =>
    use.mutate(
      { id: row.id, branchId },
      {
        onSuccess: (next) => {
          setFound(next)
          setCode('')
          toast.success(t('marked'))
        },
        onError: (err) => toast.error(refusalCode(err) === 'redemption_closed' ? t('closed') : t('failed')),
      },
    )

  return (
    <section
      className={cn('space-y-3', !bare && 'rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4')}
      aria-labelledby={bare ? undefined : 'code-check'}
      aria-label={bare ? t('title') : undefined}
    >
      {!bare && (
        <h2 id="code-check" className="flex items-center gap-2 font-semibold text-[var(--fg)]">
          <Ticket className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          {t('title')}
        </h2>
      )}
      <form onSubmit={check} className="flex gap-2">
        <div className="flex-1">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t('placeholder')}
            aria-label={t('title')}
            maxLength={12}
            dir={code ? 'ltr' : undefined}
            className={code ? 'font-mono tracking-widest' : undefined}
            autoComplete="off"
            autoFocus={bare}
          />
        </div>
        <Button type="submit" disabled={!code.trim() || lookup.isPending}>{lookup.isPending ? '…' : t('lookup')}</Button>
      </form>
      {found && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--card-hover)] p-3" data-testid="code-result">
          <div className="min-w-0 flex-1 space-y-0.5 text-sm">
            <p className="font-mono text-lg font-bold tracking-widest text-[var(--fg)]" dir="ltr">{found.code}</p>
            <p className="text-[var(--fg)]">{t('reward')}: <span className="font-medium">{found.reward_name}</span> · {t('points', { count: found.points })}</p>
            <p className="text-[var(--fg-muted)]">
              {t('customer')}: {found.customer_name || '—'}
              {found.customer_phone && <span className="ms-2"><PhoneLink value={found.customer_phone} /></span>}
            </p>
            {found.status === 'used' && found.used_at && (
              <p className="text-[var(--fg-muted)]">
                {t('usedAt', { date: dt.format(found.used_at, 'dateTime') })}
                {found.used_branch_name && ` · ${found.used_branch_name}`}
              </p>
            )}
          </div>
          {found.status === 'issued' ? (
            <Button onClick={() => markUsed(found)} disabled={use.isPending}>{use.isPending ? '…' : t('markUsed')}</Button>
          ) : (
            <span className="rounded-full bg-[var(--card)] px-2.5 py-0.5 text-xs font-medium text-[var(--fg-muted)]">{t(`status.${found.status}`)}</span>
          )}
        </div>
      )}
    </section>
  )
}

/**
 * "Reward code" button for the order screens: opens the code check in a
 * dialog. Hidden for staff who may not use codes, and while the business has
 * the loyalty module off.
 */
export function CodeCheckButton({ className }: { className?: string }) {
  const t = useTranslations('loyaltyConsole.code')
  const allowed = useCanUseCode()
  const moduleOff = useTenantStore((s) => s.featureFlags['loyalty.enabled'] === false)
  const [open, setOpen] = useState(false)
  if (!allowed || moduleOff) return null
  return (
    <>
      <Button variant="secondary" size="sm" className={className} onClick={() => setOpen(true)} data-testid="code-check-button">
        <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
        {t('button')}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('title')} size="md">
        <CodeCheck bare />
      </Modal>
    </>
  )
}
