'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Banknote, Undo2 } from 'lucide-react'
import { Badge, Ltr } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone } from '@/lib/datetime'
import { staffOrderService, type OrderPaymentInput, type OrderRefundInput } from '@/services/staff-order.service'
import type { Order, RefundReason } from '@/types'
import { formatCurrency } from '@/utils'

export const REFUND_REASONS: RefundReason[] = [
  'customer_request', 'wrong_item', 'quality', 'price_correction', 'entry_mistake', 'cancelled', 'other',
]

const field = 'w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]'

const num = (value: string | number | null | undefined) => Number(value ?? 0) || 0

function useRefreshOrder() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['order'] })
    void qc.invalidateQueries({ queryKey: ['admin-orders'] })
  }
}

function PaymentModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const t = useTranslations('orderMoney')
  const refresh = useRefreshOrder()
  const due = num(order.due_amount)
  const first = order.payment_method === 'card' ? 'card' : 'cash'
  const [cash, setCash] = useState(first === 'cash' ? String(due) : '')
  const [card, setCard] = useState(first === 'card' ? String(due) : '')
  const [reference, setReference] = useState('')
  const sum = Math.round((num(cash) + num(card)) * 100) / 100
  const left = Math.round((due - sum) * 100) / 100
  const valid = num(cash) >= 0 && num(card) >= 0 && sum > 0 && left >= 0

  const save = useMutation({
    mutationFn: () => {
      const payments: OrderPaymentInput[] = []
      if (num(cash) > 0) payments.push({ method: 'cash', amount: cash })
      if (num(card) > 0) payments.push({ method: 'card', amount: card, ...(reference.trim() ? { reference: reference.trim() } : {}) })
      return staffOrderService.addPayments(order.id, payments)
    },
    onSuccess: () => { refresh(); onClose() },
  })

  return (
    <Modal open onClose={onClose} title={t('takePayment')} description={t('dueLine', { amount: formatCurrency(due, order.currency) })} size="sm">
      <div className="space-y-4">
        <div>
          <label htmlFor="pay-cash" className="mb-1 block text-sm font-medium">{t('method.cash')}</label>
          <input id="pay-cash" type="number" inputMode="decimal" min={0} step="any" dir="ltr" value={cash} onChange={(e) => setCash(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="pay-card" className="mb-1 block text-sm font-medium">{t('method.card')}</label>
          <input id="pay-card" type="number" inputMode="decimal" min={0} step="any" dir="ltr" value={card} onChange={(e) => setCard(e.target.value)} className={field} />
        </div>
        {num(card) > 0 && (
          <div>
            <label htmlFor="pay-reference" className="mb-1 block text-sm font-medium">{t('reference')}</label>
            <input id="pay-reference" dir="ltr" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} className={field} />
          </div>
        )}
        <p className="text-sm text-[var(--fg-muted)]" aria-live="polite">
          {left < 0
            ? <span className="text-[var(--danger-text)]">{t('tooMuch', { amount: formatCurrency(-left, order.currency) })}</span>
            : left > 0 ? t('leftAfter', { amount: formatCurrency(left, order.currency) }) : t('paidInFull')}
        </p>
        {save.isError && <p role="alert" className="text-sm text-[var(--danger-text)]">{t('payFailed')}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('close')}</Button>
          <Button onClick={() => save.mutate()} disabled={!valid || save.isPending}>{t('savePayment')}</Button>
        </div>
      </div>
    </Modal>
  )
}

type RefundWhat = 'all' | 'items' | 'amount'

function RefundModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const t = useTranslations('orderMoney')
  const refresh = useRefreshOrder()
  const lines = order.items.filter((i) => i.line_id != null && i.quantity > (i.refunded_quantity ?? 0))
  const inPerson = (order.payments ?? []).filter((p) => p.method !== 'wallet' && num(p.amount) > num(p.refunded_amount))
  const cancelled = order.status === 'cancelled'
  const [what, setWhat] = useState<RefundWhat>('all')
  const [qty, setQty] = useState<Record<number, number>>({})
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState<RefundReason | ''>(cancelled ? 'cancelled' : '')
  const [note, setNote] = useState('')
  const [method, setMethod] = useState<'' | 'cash' | 'card'>('')
  const mistake = reason === 'entry_mistake'

  const chosen = Object.entries(qty).filter(([, q]) => q > 0).map(([id, quantity]) => ({ item_id: Number(id), quantity }))
  // A payment recorded by mistake is taken back whole.
  const scope: RefundWhat = mistake ? 'all' : what
  const ready = scope === 'all' || (scope === 'items' ? chosen.length > 0 : num(amount) > 0)
  const input: OrderRefundInput = {
    reason: reason || 'other',
    ...(note.trim() ? { note: note.trim() } : {}),
    ...(scope === 'items' ? { items: chosen } : {}),
    ...(scope === 'amount' ? { amount } : {}),
    ...(method && !mistake ? { method } : {}),
  }
  const preview = useQuery({
    queryKey: ['refund-preview', order.id, order.refunded_amount, scope, chosen, scope === 'amount' ? amount : '', mistake],
    queryFn: () => staffOrderService.previewRefund(order.id, { ...input, note: undefined }),
    enabled: ready,
    retry: false,
    staleTime: 0,
  })
  const save = useMutation({
    mutationFn: () => staffOrderService.refund(order.id, input),
    onSuccess: () => { refresh(); onClose() },
  })
  const noteMissing = reason === 'other' && !note.trim()

  return (
    <Modal open onClose={onClose} title={t('refund')} description={t('refundHint')} size="md">
      <div className="space-y-4">
        <div>
          <label htmlFor="refund-reason" className="mb-1 block text-sm font-medium">{t('reasonLabel')}</label>
          <select id="refund-reason" value={reason} onChange={(e) => setReason(e.target.value as RefundReason)} className={field}>
            <option value="" disabled>{t('chooseReason')}</option>
            {REFUND_REASONS.map((r) => <option key={r} value={r}>{t(`reason.${r}`)}</option>)}
          </select>
          {mistake && <p className="mt-1 text-xs text-[var(--fg-muted)]">{t('mistakeHint')}</p>}
        </div>

        {!mistake && (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">{t('whatLabel')}</legend>
            {(['all', 'items', 'amount'] as const).filter((w) => w !== 'items' || lines.length > 0).map((w) => (
              <label key={w} className="flex items-center gap-2 text-sm">
                <input type="radio" name="refund-what" checked={what === w} onChange={() => setWhat(w)} className="accent-[var(--accent)]" />
                {t(`what.${w}`)}
              </label>
            ))}
          </fieldset>
        )}

        {scope === 'items' && (
          <ul className="space-y-2">
            {lines.map((line) => {
              const max = line.quantity - (line.refunded_quantity ?? 0)
              return (
                <li key={line.line_id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">{line.name}</span>
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <input
                      type="number" inputMode="numeric" min={0} max={max} dir="ltr"
                      aria-label={t('quantityOf', { name: line.name })}
                      value={qty[line.line_id!] ?? 0}
                      onChange={(e) => setQty((q) => ({ ...q, [line.line_id!]: Math.max(0, Math.min(max, Math.trunc(num(e.target.value)))) }))}
                      className={`${field} !w-20`}
                    />
                    <span className="text-[var(--fg-muted)]">{t('ofQuantity', { max })}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {scope === 'amount' && (
          <div>
            <label htmlFor="refund-amount" className="mb-1 block text-sm font-medium">{t('amountLabel')}</label>
            <input id="refund-amount" type="number" inputMode="decimal" min={0} step="any" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} className={field} />
          </div>
        )}

        {inPerson.length > 0 && !mistake && (
          <div>
            <label htmlFor="refund-method" className="mb-1 block text-sm font-medium">{t('methodLabel')}</label>
            <select id="refund-method" value={method} onChange={(e) => setMethod(e.target.value as '' | 'cash' | 'card')} className={field}>
              <option value="">{t('sameMethod')}</option>
              <option value="cash">{t('method.cash')}</option>
              <option value="card">{t('method.card')}</option>
            </select>
          </div>
        )}

        <div>
          <label htmlFor="refund-note" className="mb-1 block text-sm font-medium">{reason === 'other' ? t('noteRequired') : t('note')}</label>
          <textarea id="refund-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </div>

        {!mistake && (
          <p className="flex items-start gap-2 rounded-lg bg-[var(--info-subtle)] px-3 py-2 text-sm text-[var(--info-text)]" data-testid="refund-how">
            {t(order.payment_method === 'wallet' ? 'walletMovesNow' : 'recordOnly')}
          </p>
        )}
        <p className="text-sm font-semibold" aria-live="polite" data-testid="refund-total">
          {ready && preview.data != null && t('refundTotal', { amount: formatCurrency(preview.data, order.currency) })}
        </p>
        {(save.isError || (ready && preview.isError)) && (
          <p role="alert" className="text-sm text-[var(--danger-text)]">{t('refundFailed')}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('close')}</Button>
          <Button variant="destructive" onClick={() => save.mutate()} disabled={!reason || noteMissing || !ready || preview.data == null || save.isPending}>
            {t(order.payment_method === 'wallet' && !mistake ? 'confirmWalletRefund' : 'confirmRefund')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** What was received for an order and what was given back, with the actions the user may take. */
export function OrderMoneySection({ order, canTakePayment, canRefund }: { order: Order; canTakePayment: boolean; canRefund: boolean }) {
  const t = useTranslations('orderMoney')
  const dt = useDateTime()
  const [open, setOpen] = useState<'pay' | 'refund' | null>(null)
  // A server that does not record payments yet answers without these fields.
  if (order.paid_amount == null) return null

  const zone = branchTimeZone(order.time_zone)
  const money = (value: string | number | undefined) => formatCurrency(num(value), order.currency)
  const paid = num(order.paid_amount)
  const refunded = num(order.refunded_amount)
  const due = num(order.due_amount)
  const refundDue = num(order.refund_due_amount)
  const payments = order.payments ?? []
  const refunds = order.refunds ?? []
  const inPerson = order.payment_method === 'cash' || order.payment_method === 'card'

  return (
    <div className="mt-4 space-y-4 border-t pt-4 text-sm" data-testid="order-money">
      {refundDue > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-[var(--warning-subtle)] px-3 py-2 text-[var(--warning-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('refundDue', { amount: money(refundDue) })}
        </p>
      )}
      <dl className="grid grid-cols-3 gap-2 text-center">
        {([['received', paid], [inPerson ? 'refundRecorded' : 'givenBack', refunded], ['due', due]] as const).map(([key, value]) => (
          <div key={key} className="rounded-lg bg-[var(--card-hover)] p-2">
            <dt className="text-xs text-[var(--fg-muted)]">{t(key)}</dt>
            <dd className="mt-0.5 font-semibold">{money(value)}</dd>
          </div>
        ))}
      </dl>

      {payments.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium">{t('payments')}</h3>
          <ul className="divide-y divide-[var(--border)]">
            {payments.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <span>{t(`method.${p.method}`)}</span>{' '}
                  {p.estimated && <Badge variant="secondary">{t('estimated')}</Badge>}
                  <div className="text-xs text-[var(--fg-muted)]">
                    {dt.format(p.paid_at, 'dateTime', zone)}
                    {p.recorded_by_name && <> · {t('by', { name: p.recorded_by_name })}</>}
                    {p.reference && <> · <Ltr>{p.reference}</Ltr></>}
                  </div>
                </div>
                <span className="whitespace-nowrap font-medium">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {refunds.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium">{t('refunds')}</h3>
          <ul className="divide-y divide-[var(--border)]">
            {refunds.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <span>{t(`reason.${r.reason}`)}</span>{' '}
                  {r.estimated && <Badge variant="secondary">{t('estimated')}</Badge>}
                  <div className="text-xs text-[var(--fg-muted)]">
                    {dt.format(r.refunded_at, 'dateTime', zone)}
                    {r.refunded_by_name && <> · {t('by', { name: r.refunded_by_name })}</>}
                  </div>
                  {r.reason === 'entry_mistake'
                    ? <div className="text-xs text-[var(--fg-muted)]">{t('noMoneyMoved')}</div>
                    : r.parts.map((p, i) => (
                      <div key={i} className="text-xs text-[var(--fg-muted)]">
                        {t(p.moved ? 'partMoved' : 'partRecorded', { method: t(`method.${p.method}`), amount: money(p.amount) })}
                      </div>
                    ))}
                  {r.lines.length > 0 && (
                    <div className="text-xs text-[var(--fg-muted)]">{r.lines.map((l) => `${l.name} × ${l.quantity}`).join(' · ')}</div>
                  )}
                  {r.note && <div className="text-xs text-[var(--fg-muted)]">{r.note}</div>}
                </div>
                <span className="whitespace-nowrap font-medium text-[var(--danger-text)]">−{money(r.amount)}</span>
              </li>
            ))}
          </ul>
          {inPerson && refunded > 0 && (
            <p role="note" className="mt-1 rounded-lg bg-[var(--info-subtle)] px-3 py-2 text-xs text-[var(--info-text)]">{t('recordOnly')}</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {canTakePayment && inPerson && due > 0 && order.status !== 'cancelled' && (
          <Button variant="secondary" size="sm" leftIcon={<Banknote className="h-4 w-4" />} onClick={() => setOpen('pay')}>{t('takePayment')}</Button>
        )}
        {canRefund && paid - refunded > 0 && (
          <Button variant="secondary" size="sm" leftIcon={<Undo2 className="h-4 w-4" />} onClick={() => setOpen('refund')}>{t('refund')}</Button>
        )}
      </div>
      {open === 'pay' && <PaymentModal order={order} onClose={() => setOpen(null)} />}
      {open === 'refund' && <RefundModal order={order} onClose={() => setOpen(null)} />}
    </div>
  )
}
