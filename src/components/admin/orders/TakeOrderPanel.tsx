'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, Search, Trash2, Loader2, CheckCircle2, AlertCircle, UserSearch, X } from 'lucide-react'
import { cn, formatCurrency } from '@/utils'
import { useCategories, useExtraGroups } from '@/hooks'
import { matchesNameOrIngredient } from '@/lib/ingredients'
import { getAssignedExtraGroups, getExtrasForGroup, validateExtraSelections } from '@/lib/product-detail-utils'
import { staffOrderService, type FoundCustomer, type StaffOrderLine } from '@/services/staff-order.service'
import type { Extra, ExtraGroup, MenuItem, Order } from '@/types'
import { ltr } from '@/utils/bidi'

interface CartLine {
  key: string
  item: MenuItem
  quantity: number
  extras: Extra[]
  notes: string
}

export interface TakeOrderPanelProps {
  tenantId: string
  branchId: string
  /** Add to this open order instead of starting a new one. */
  addTo?: { orderId: string; orderNumber?: string; table?: string }
  /** The user may mark the order paid (payments.process). */
  canTakePayment: boolean
}

function errorText(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: unknown } })?.response?.data
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    if (typeof d.detail === 'string') return d.detail
    if (typeof d.message === 'string') return d.message
    const first = Object.values(d)[0]
    if (typeof first === 'string') return first
    if (Array.isArray(first) && typeof first[0] === 'string') return first[0]
  }
  return fallback
}

/** A waiter or cashier takes an order from the branch's own menu, or adds to an open one. */
export function TakeOrderPanel({ tenantId, branchId, addTo, canTakePayment }: TakeOrderPanelProps) {
  const t = useTranslations('takeOrder')
  const qc = useQueryClient()
  const cartRef = useRef<HTMLDivElement>(null)

  const { data: menu = [], isLoading: menuLoading, isError: menuError } = useQuery({
    queryKey: ['staff-order-menu', branchId],
    queryFn: () => staffOrderService.getBranchMenu(branchId),
    enabled: !!branchId,
    staleTime: 60_000,
  })
  const { data: categories = [] } = useCategories(branchId)
  const { data: extraGroups = [] } = useExtraGroups(branchId)
  const tMoney = useTranslations('orderMoney')

  const [category, setCategory] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [picking, setPicking] = useState<MenuItem | null>(null)
  const [pickedExtras, setPickedExtras] = useState<string[]>([])
  const [lines, setLines] = useState<CartLine[]>([])

  const [orderType, setOrderType] = useState<'dine_in' | 'pickup'>('dine_in')
  const [table, setTable] = useState('')
  const [payment, setPayment] = useState<'cash' | 'card'>('cash')
  const [paid, setPaid] = useState(false)
  const [phone, setPhone] = useState('')
  const [customer, setCustomer] = useState<FoundCustomer | null>(null)
  const [lookupMessage, setLookupMessage] = useState<string | null>(null)
  const [guestName, setGuestName] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Order | null>(null)

  const currency = menu[0]?.currency ?? 'IRT'
  const money = (n: number) => formatCurrency(n, currency)

  const usedCategoryIds = useMemo(() => new Set(menu.map((i) => i.category_id)), [menu])
  const shownCategories = categories.filter((c) => usedCategoryIds.has(c.id))
  const shown = useMemo(() => {
    return menu.filter((i) => (category === 'all' || i.category_id === category) && matchesNameOrIngredient(i, search))
  }, [menu, category, search])

  // What the backend charges: the item's discount applies to staff orders too.
  const priceOf = (item: MenuItem) => item.discounted_price ?? item.price
  const lineTotal = (l: CartLine) => (priceOf(l.item) + l.extras.reduce((s, e) => s + Number(e.price || 0), 0)) * l.quantity
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0)
  const count = lines.reduce((s, l) => s + l.quantity, 0)

  // The picked item's options: its groups (with their rules), then loose extras.
  const pickOptions = (picking?.extras ?? []).filter((e) => e.available !== false)
  const pickGroups = getAssignedExtraGroups(extraGroups, picking?.extra_group_ids)
    .map((group) => ({ group, options: getExtrasForGroup(pickOptions, group.id) }))
    .filter((g) => g.options.length > 0)
  const looseExtras = pickOptions.filter((e) => !pickGroups.some((g) => g.group.id === e.group_id))
  const pickCheck = validateExtraSelections(
    pickGroups.map((g) => ({ ...g.group, min_selection: Math.min(g.group.min_selection, g.options.length) })),
    pickOptions.filter((e) => pickedExtras.includes(e.id)),
  )

  function togglePick(extra: Extra, group?: ExtraGroup) {
    setPickedExtras((prev) => {
      if (prev.includes(extra.id)) return prev.filter((id) => id !== extra.id)
      if (!group) return [...prev, extra.id]
      const inGroup = pickOptions.filter((e) => e.group_id === group.id && prev.includes(e.id)).map((e) => e.id)
      if (group.selection_type === 'single') return [...prev.filter((id) => !inGroup.includes(id)), extra.id]
      if (group.max_selection > 0 && inGroup.length >= group.max_selection) return prev
      return [...prev, extra.id]
    })
  }

  function groupRule(group: ExtraGroup): string {
    if (group.selection_type === 'single') return tMoney('chooseOne')
    if (group.min_selection > 0) return tMoney('chooseRange', { min: group.min_selection, max: group.max_selection })
    return tMoney('chooseUpTo', { max: group.max_selection })
  }

  function pickRow(e: Extra, group?: ExtraGroup) {
    return (
      <label key={e.id} className="flex items-center gap-2 text-sm text-[var(--fg)]">
        <input
          type="checkbox"
          checked={pickedExtras.includes(e.id)}
          onChange={() => togglePick(e, group)}
          className={cn('w-4 h-4 accent-[var(--accent)]', group?.selection_type === 'single' && 'rounded-full')}
        />
        <span className="flex-1">{e.name}</span>
        <span className="text-[var(--fg-muted)]">+{money(Number(e.price || 0))}</span>
      </label>
    )
  }

  function addLine(item: MenuItem, extras: Extra[] = []) {
    setError(null)
    setLines((prev) => {
      const sig = extras.map((e) => e.id).sort().join(',')
      const same = prev.find((l) => l.item.id === item.id && l.extras.map((e) => e.id).sort().join(',') === sig && !l.notes)
      if (same) return prev.map((l) => (l === same ? { ...l, quantity: l.quantity + 1 } : l))
      return [...prev, { key: `${item.id}-${sig}-${Date.now()}`, item, quantity: 1, extras, notes: '' }]
    })
  }

  function onItem(item: MenuItem) {
    if (!item.available) return
    const extras = (item.extras ?? []).filter((e) => e.available !== false)
    if (extras.length) {
      setPicking(item)
      setPickedExtras([])
    } else {
      addLine(item)
    }
  }

  function changeQty(key: string, delta: number) {
    setLines((prev) => prev.flatMap((l) => (l.key !== key ? [l] : l.quantity + delta <= 0 ? [] : [{ ...l, quantity: l.quantity + delta }])))
  }

  function setLineNote(key: string, value: string) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, notes: value } : l)))
  }

  const lookup = useMutation({
    mutationFn: () => staffOrderService.findCustomer(tenantId, branchId, phone),
    onSuccess: (found) => {
      setCustomer(found)
      setLookupMessage(found ? null : t('customerNotFound'))
    },
    onError: (err) => setLookupMessage(errorText(err, t('phoneInvalid'))),
  })

  const submit = useMutation({
    mutationFn: () => {
      const items: StaffOrderLine[] = lines.map((l) => ({
        menu_item_id: l.item.id,
        quantity: l.quantity,
        extras: l.extras.map((e) => e.id),
        notes: l.notes.trim(),
      }))
      if (addTo) return staffOrderService.addItems(addTo.orderId, items)
      return staffOrderService.takeOrder(tenantId, branchId, {
        order_type: orderType,
        table_number: orderType === 'dine_in' ? Number(table) : null,
        payment_method: payment,
        paid: canTakePayment && paid,
        customer_id: customer?.id ?? null,
        guest_name: customer ? '' : guestName.trim(),
        notes: notes.trim(),
        items,
      })
    },
    onSuccess: (order) => {
      void qc.invalidateQueries({ queryKey: ['admin-orders'] })
      void qc.invalidateQueries({ queryKey: ['order'] })
      setDone(order)
    },
    onError: (err) => setError(errorText(err, t('submitFailed'))),
  })

  function send() {
    if (!lines.length) return setError(t('cartEmpty'))
    if (!addTo && orderType === 'dine_in' && !(Number(table) >= 1)) return setError(t('tableRequired'))
    setError(null)
    submit.mutate()
  }

  function startOver() {
    setLines([]); setTable(''); setPaid(false); setPhone(''); setCustomer(null); setLookupMessage(null)
    setGuestName(''); setNotes(''); setError(null); setDone(null)
  }

  if (done) {
    return (
      <div className="max-w-lg mx-auto mt-10 p-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] text-center space-y-4" role="status">
        <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--success-text)]" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-[var(--fg)]">
          {addTo ? t('itemsAdded', { number: ltr(done.order_number) }) : t('orderTaken', { number: ltr(done.order_number) })}
        </h2>
        <p className="text-sm text-[var(--fg-muted)]">{t('sentToKitchen')} · {t('totalWithTax', { total: money(Number(done.total)) })}</p>
        <div className="flex gap-2 justify-center flex-wrap">
          <Link href={`/console/orders/${done.id}`} className="px-4 py-2 rounded-xl border border-[var(--border)] text-sm hover:bg-[var(--card-hover)]">
            {t('viewOrder')}
          </Link>
          {addTo ? (
            <Link href="/console/orders" className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium">
              {t('backToOrders')}
            </Link>
          ) : (
            <button type="button" onClick={startOver} className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium">
              {t('newOrder')}
            </button>
          )}
        </div>
      </div>
    )
  }

  const chip = (active: boolean) => cn(
    'px-3 py-1.5 rounded-full text-sm border whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]',
    active ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]' : 'border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
  )
  const input = 'w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]'

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 pb-24 lg:pb-6">
      {/* Menu */}
      <section aria-label={t('menuAria')} className="min-w-0 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-[var(--fg-subtle)]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className={cn(input, 'ps-9')}
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('categoriesAria')}>
          <button type="button" className={chip(category === 'all')} aria-pressed={category === 'all'} onClick={() => setCategory('all')}>{t('allCategories')}</button>
          {shownCategories.map((c) => (
            <button key={c.id} type="button" className={chip(category === c.id)} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.name}</button>
          ))}
        </div>

        {menuLoading ? (
          <div className="flex items-center gap-2 py-10 text-[var(--fg-muted)] text-sm"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />{t('loadingMenu')}</div>
        ) : menuError ? (
          <p className="py-10 text-sm text-[var(--danger-text)]">{t('menuFailed')}</p>
        ) : shown.length === 0 ? (
          <p className="py-10 text-sm text-[var(--fg-muted)]">{menu.length ? t('noMatch') : t('menuEmpty')}</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {shown.map((item) => {
              const inCart = lines.filter((l) => l.item.id === item.id).reduce((s, l) => s + l.quantity, 0)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onItem(item)}
                  disabled={!item.available}
                  aria-label={item.available ? t('addItemAria', { name: item.name }) : t('unavailableAria', { name: item.name })}
                  className="relative text-start rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden hover:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {item.image ? (
                    <img src={item.image} alt="" className="w-full h-24 object-cover" loading="lazy" />
                  ) : (
                    <div className="w-full h-24 bg-[var(--card-hover)]" aria-hidden="true" />
                  )}
                  <div className="p-2.5">
                    <div className="text-sm font-medium text-[var(--fg)] line-clamp-2">{item.name}</div>
                    <div className="text-xs text-[var(--fg-muted)] mt-0.5">{item.available ? money(priceOf(item)) : t('unavailable')}</div>
                  </div>
                  {inCart > 0 && (
                    <span className="absolute top-2 end-2 min-w-6 h-6 px-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold flex items-center justify-center" aria-hidden="true">{inCart}</span>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Cart and order details */}
      <section ref={cartRef} aria-label={t('cartAria')} className="lg:sticky lg:top-4 self-start rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-4">
        <h2 className="text-base font-semibold text-[var(--fg)]">
          {addTo ? t('addingTo', { number: addTo.orderNumber ?? '', table: addTo.table ?? '' }) : t('cartTitle')}
        </h2>

        {lines.length === 0 ? (
          <p className="text-sm text-[var(--fg-muted)]">{t('cartHint')}</p>
        ) : (
          <ul className="space-y-3">
            {lines.map((l) => (
              <li key={l.key} className="border-b border-[var(--border)] pb-3 last:border-0">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-[var(--fg)]">{l.item.name}</div>
                    {l.extras.length > 0 && <div className="text-xs text-[var(--fg-muted)]">+ {l.extras.map((e) => e.name).join('، ')}</div>}
                  </div>
                  <span className="text-sm text-[var(--fg)] whitespace-nowrap">{money(lineTotal(l))}</span>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <button type="button" onClick={() => changeQty(l.key, -1)} aria-label={l.quantity === 1 ? t('removeAria', { name: l.item.name }) : t('lessAria', { name: l.item.name })} className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center hover:bg-[var(--card-hover)]">
                    {l.quantity === 1 ? <Trash2 className="w-4 h-4" aria-hidden="true" /> : <Minus className="w-4 h-4" aria-hidden="true" />}
                  </button>
                  <span className="w-6 text-center text-sm" aria-label={t('quantityAria', { count: l.quantity })}>{l.quantity}</span>
                  <button type="button" onClick={() => changeQty(l.key, 1)} aria-label={t('moreAria', { name: l.item.name })} className="w-8 h-8 rounded-lg border border-[var(--border)] flex items-center justify-center hover:bg-[var(--card-hover)]">
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <input
                    value={l.notes}
                    onChange={(e) => setLineNote(l.key, e.target.value)}
                    placeholder={t('lineNotePlaceholder')}
                    aria-label={t('lineNoteAria', { name: l.item.name })}
                    maxLength={200}
                    className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              </li>
            ))}
          </ul>
        )}

        {!addTo && (
          <div className="space-y-3">
            <div className="flex gap-2" role="group" aria-label={t('orderTypeAria')}>
              <button type="button" className={chip(orderType === 'dine_in')} aria-pressed={orderType === 'dine_in'} onClick={() => setOrderType('dine_in')}>{t('dineIn')}</button>
              <button type="button" className={chip(orderType === 'pickup')} aria-pressed={orderType === 'pickup'} onClick={() => setOrderType('pickup')}>{t('pickup')}</button>
            </div>
            {orderType === 'dine_in' && (
              <div>
                <label htmlFor="take-order-table" className="block text-sm font-medium text-[var(--fg)] mb-1">{t('tableNumber')}</label>
                <input id="take-order-table" type="number" inputMode="numeric" min={1} value={table} onChange={(e) => setTable(e.target.value)} className={cn(input, 'w-28')} />
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="take-order-phone" className="block text-sm font-medium text-[var(--fg)]">{t('customerLabel')}</label>
              {customer ? (
                <div className="flex items-center gap-2 rounded-xl bg-[var(--card-hover)] px-3 py-2 text-sm">
                  <UserSearch className="w-4 h-4 text-[var(--fg-muted)]" aria-hidden="true" />
                  <span className="flex-1">{t('customerFound', { name: customer.name })}</span>
                  <button type="button" onClick={() => { setCustomer(null); setPhone('') }} aria-label={t('clearCustomer')} className="text-[var(--fg-muted)] hover:text-[var(--fg)]">
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex gap-2">
                    <input id="take-order-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setLookupMessage(null) }} placeholder={t('phonePlaceholder')} className={input} />
                    <button type="button" onClick={() => lookup.mutate()} disabled={!phone.trim() || lookup.isPending} className="px-3 rounded-xl border border-[var(--border)] text-sm hover:bg-[var(--card-hover)] disabled:opacity-50 whitespace-nowrap">
                      {lookup.isPending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : t('findCustomer')}
                    </button>
                  </div>
                  {lookupMessage && <p className="text-xs text-[var(--fg-muted)]">{lookupMessage}</p>}
                  <input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder={t('guestNamePlaceholder')} aria-label={t('guestNamePlaceholder')} maxLength={120} className={input} />
                </>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex gap-2" role="group" aria-label={t('paymentAria')}>
                <button type="button" className={chip(payment === 'cash')} aria-pressed={payment === 'cash'} onClick={() => setPayment('cash')}>{t('cash')}</button>
                <button type="button" className={chip(payment === 'card')} aria-pressed={payment === 'card'} onClick={() => setPayment('card')}>{t('card')}</button>
              </div>
              {canTakePayment && (
                <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
                  <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
                  {t('paidNow')}
                </label>
              )}
            </div>

            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('orderNotePlaceholder')} aria-label={t('orderNotePlaceholder')} rows={2} maxLength={500} className={input} />
          </div>
        )}

        <div className="flex justify-between text-sm font-semibold text-[var(--fg)] pt-2 border-t border-[var(--border)]">
          <span>{t('subtotal', { count })}</span>
          <span>{money(subtotal)}</span>
        </div>
        <p className="text-xs text-[var(--fg-muted)]">{t('taxNote')}</p>

        {error && (
          <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--danger-text)]">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />{error}
          </p>
        )}

        <button
          type="button"
          onClick={send}
          disabled={submit.isPending}
          className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-semibold disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          {submit.isPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {addTo ? t('addToOrder') : t('sendToKitchen')}
        </button>
      </section>

      {/* Phones: jump to the cart */}
      {lines.length > 0 && (
        <button
          type="button"
          onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth' })}
          className="lg:hidden fixed bottom-4 inset-x-4 z-20 py-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-semibold shadow-lg"
        >
          {t('reviewOrder', { count, total: money(subtotal) })}
        </button>
      )}

      {/* Extras for the picked item */}
      {picking && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="take-order-extras-title" onClick={() => setPicking(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-[var(--card)] border border-[var(--border)] p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 id="take-order-extras-title" className="text-base font-semibold text-[var(--fg)]">{picking.name}</h3>
            <p className="text-xs text-[var(--fg-muted)]">{t('extrasHint')}</p>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {pickGroups.map(({ group, options }) => (
                <fieldset key={group.id} className="space-y-2">
                  <legend className="text-sm font-medium text-[var(--fg)]">
                    {group.name}{' '}
                    <span className="text-xs font-normal text-[var(--fg-muted)]">
                      {groupRule(group)}{(group.required || group.min_selection > 0) && ` · ${tMoney('requiredGroup')}`}
                    </span>
                  </legend>
                  {options.map((e) => pickRow(e, group))}
                </fieldset>
              ))}
              {looseExtras.map((e) => pickRow(e))}
            </div>
            {!pickCheck.valid && <p className="text-xs text-[var(--warning-text)]" role="status">{tMoney('chooseFrom', { name: pickCheck.message ?? '' })}</p>}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setPicking(null)} className="px-4 py-2 rounded-xl border border-[var(--border)] text-sm">{t('cancel')}</button>
              <button
                type="button"
                autoFocus
                disabled={!pickCheck.valid}
                onClick={() => {
                  addLine(picking, (picking.extras ?? []).filter((e) => pickedExtras.includes(e.id)))
                  setPicking(null)
                }}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium disabled:opacity-50"
              >
                {t('addWithExtras')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
