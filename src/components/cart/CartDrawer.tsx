'use client'

import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Trash2, Tag, ShoppingBag, ArrowRight } from 'lucide-react'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { useCartStore, useCartItemCount, useDineInStore } from '@/stores'
import { useValidateDiscount } from '@/hooks'
import { useCheckoutAuthGate } from '@/hooks/use-checkout-auth-gate'
import { AuthModal } from '@/components/auth/AuthModal'
import { Drawer } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { QuantityStepper } from '@/components/ui/QuantityStepper'
import { Divider } from '@/components/ui'
import { useMoney } from '@/hooks/use-money'
import { useCartBranchRefresh } from '@/hooks/useCartBranchRefresh'
import { getActiveCartContext, isActiveCartCheckoutEnabled, resolveCartMenuUrl } from '@/lib/active-cart'
import toast from 'react-hot-toast'
import { useTranslations } from 'next-intl'
import type { CartItem } from '@/types'
import { isFeatureLocked } from '@/config/locked-features'
import { ltr } from '@/utils/bidi'

function CartItemRow({ item }: { item: CartItem }) {
  const t = useTranslations('cart')
  const { updateQuantity, removeItem } = useCartStore()
  const money = useMoney()
  const lineMoney = money.cartLine(item)
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="flex gap-3 py-4 border-b border-[var(--border)] last:border-0"
    >
      <div className="relative h-16 w-16 rounded-xl overflow-hidden shrink-0 bg-[var(--card-hover)]">
        <Image src={item.menu_item.image} alt={item.menu_item.name} fill className="object-cover"sizes="64px"/>
      </div>
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-medium text-[var(--fg)] truncate">{item.menu_item.name}</h4>
        {item.extras.length > 0 && (
          <p className="text-xs text-[var(--fg-muted)] truncate">
            + {item.extras.map((e) => e.name).join(', ')}
          </p>
        )}
        {item.notes && (
          <p className="text-xs text-[var(--fg-subtle)] italic truncate">&quot;{item.notes}&quot;</p>
        )}
        <div className="flex items-center justify-between mt-2">
          <QuantityStepper
            size="sm"
            value={item.quantity}
            onChange={(q) => updateQuantity(item.id, q)}
            decreaseLabel={t('decreaseQuantity')}
            increaseLabel={t('increaseQuantity')}
          />
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[var(--fg)]">
              {money.formatIn(lineMoney.amount, lineMoney.currency)}
            </span>
            <button
              onClick={() => removeItem(item.id)}
              className="p-1 text-[var(--fg-subtle)] hover:text-[var(--danger-text)] transition-colors rounded-lg hover:bg-[var(--danger-subtle)]"
              aria-label={t('removeItemAria')}
            >
              <Trash2 className="h-3.5 w-3.5"/>
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

export function CartDrawer() {
  const t = useTranslations('cart')
  const tCommon = useTranslations('common')
  const tNotifications = useTranslations('notifications')
  const { items, isOpen, setOpen, discountCode, discountAmount, setDiscount, clearCart, getSubtotal, getTax, getServiceCharge, getTotal, ownership } = useCartStore()
  useCartBranchRefresh()
  const { mutate: validateDiscount, isPending: validating } = useValidateDiscount()
  const [codeInput, setCodeInput] = useState(discountCode || '')
  const router = useRouter()
  const pathname = usePathname()
  const {
    authModalOpen,
    isAuthenticated,
    requestCheckout,
    handleAuthSuccess,
    handleAuthClose,
  } = useCheckoutAuthGate()
  const cartOwnership = getActiveCartContext(items, ownership)
  const orderingEnabled = isActiveCartCheckoutEnabled(cartOwnership)

  // The drawer lives above the pages, so leaving a page does not unmount it:
  // close it on every navigation (checkout, links, browser back).
  const lastPathname = useRef(pathname)
  useEffect(() => {
    if (lastPathname.current === pathname) return
    lastPathname.current = pathname
    setOpen(false)
  }, [pathname, setOpen])

  const handleBrowseMenu = () => {
    setOpen(false)
    router.push(resolveCartMenuUrl(cartOwnership))
  }

  const subtotal = getSubtotal()
  const tax = getTax()
  // A table scanned at this branch makes it a dine-in order; else the type is chosen at checkout.
  const scannedTableBranchId = useDineInStore((s) => s.tableBranchId)
  const orderType = scannedTableBranchId && scannedTableBranchId === cartOwnership?.branchId ? 'dine_in' : undefined
  const serviceCharge = getServiceCharge(orderType)
  const total = getTotal(orderType)
  const money = useMoney()
  const tCurrency = useTranslations('currencyDisplay')
  // Lines, subtotal, tax… in the visitor's currency; `charged` is the real amount.
  const summary = money.cartSummary(items, { subtotal, total, discount: discountAmount, tax, serviceCharge })

  const handleApplyCode = () => {
    if (!codeInput.trim()) return
    validateDiscount(
      { code: codeInput.trim(), subtotal },
      {
        onSuccess: (res) => {
          if (res.valid) {
            setDiscount(codeInput.trim(), res.discount_amount)
            toast.success(tNotifications('discountApplied', { amount: money.format(res.discount_amount, summary.sourceCurrency) }))
          } else {
            toast.error(res.message || t('invalidCode'))
          }
        },
        onError: () => toast.error(t('validateCodeFailed')),
      },
    )
  }

  const handleProceedToCheckout = () => {
    if (pathname === '/checkout') {
      setOpen(false)
      return
    }
    // Guests sign in on top of the cart; signed-in customers leave now, so the
    // cart must not wait for the checkout page to load.
    if (isAuthenticated) setOpen(false)
    requestCheckout('/checkout')
  }

  return (
    <>
    <Drawer open={isOpen} onClose={() => setOpen(false)} title={t('title')} side="end" size="md" closeLabel={tCommon('close')}>
      <div className="flex flex-col h-full">
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-4">
            <div className="h-20 w-20 rounded-full bg-[var(--card-hover)] flex items-center justify-center">
              <ShoppingBag className="h-8 w-8 text-[var(--fg-subtle)]"/>
            </div>
            <div>
              <h3 className="font-semibold text-[var(--fg)] mb-1">{t('empty')}</h3>
              <p className="text-sm text-[var(--fg-muted)]">{t('emptyDesc')}</p>
            </div>
            <Button onClick={handleBrowseMenu} variant="outline">
              {t('browseMenu')}
            </Button>
          </div>
        ) : (
          <>
            {/* Items */}
            <div className="flex-1 overflow-y-auto px-4 scrollbar-thin">
              {cartOwnership && (cartOwnership.tenantName || cartOwnership.branchName) && (
                <p className="pt-4 pb-1 text-xs font-medium text-[var(--fg-muted)]">
                  {t('originLabel', {
                    tenant: cartOwnership.tenantName || cartOwnership.tenantSlug || '—',
                    branch: cartOwnership.branchName || cartOwnership.branchSlug || '—',
                  })}
                </p>
              )}
              <AnimatePresence mode="popLayout" initial={false}>
                {items.map((item) => (
                  <CartItemRow key={item.id} item={item} />
                ))}
              </AnimatePresence>
            </div>

            {/* Summary */}
            <div className="border-t border-[var(--border)] p-4 space-y-4 bg-[var(--card)]">
              {/* Discount Code (hidden while promotions are parked: no code can apply yet) */}
              {!isFeatureLocked('promotions') && <div className="flex gap-2">
                <Input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder={t('discountCodePlaceholder')}
                  leftIcon={<Tag className="h-3.5 w-3.5"/>}
                  className="flex-1 h-9 text-xs"
                  onKeyDown={(e) => e.key === 'Enter' && handleApplyCode()}
                />
                <Button variant="secondary"size="sm"onClick={handleApplyCode} loading={validating}>
                  {t('applyCode')}
                </Button>
              </div>}

              {/* Totals */}
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-[var(--fg-muted)]">
                  <span>{t('subtotal')}</span>
                  <span>{summary.subtotal}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-[var(--success-text)]">
                    <span>{t('discountLabel', { code: ltr(discountCode) })}</span>
                    <span>−{summary.discount}</span>
                  </div>
                )}
                {tax > 0 && (
                  <div className="flex justify-between text-[var(--fg-muted)]">
                    <span>{t('tax')}</span>
                    <span>{summary.tax}</span>
                  </div>
                )}
                {serviceCharge > 0 && (
                  <div className="flex justify-between text-[var(--fg-muted)]">
                    <span>{t('serviceCharge')}</span>
                    <span>{summary.serviceCharge}</span>
                  </div>
                )}
                <Divider />
                <div className="flex justify-between font-bold text-[var(--fg)] text-base">
                  <span>{t('total')}</span>
                  <span>{summary.total}</span>
                </div>
                {summary.converted && (
                  <p className="text-xs text-[var(--fg-muted)]">
                    {tCurrency('chargedNote', { currency: summary.sourceCurrency, amount: summary.charged })}
                  </p>
                )}
              </div>

              {/* Checkout CTA */}
              {orderingEnabled && (
              <Button
                type="button"
                className="w-full"
                size="lg"
                rightIcon={<ArrowRight className="h-4 w-4"/>}
                data-testid="cart-checkout-cta"
                onClick={handleProceedToCheckout}
              >
                {t('checkout')}
              </Button>
              )}
              <button
                onClick={clearCart}
                className="w-full text-xs text-[var(--fg-subtle)] hover:text-[var(--danger-text)] transition-colors py-1"
              >
                {t('clearCart')}
              </button>
            </div>
          </>
        )}
      </div>
    </Drawer>
    <AuthModal
      open={authModalOpen}
      onClose={handleAuthClose}
      onSuccess={() => {
        setOpen(false)
        handleAuthSuccess()
      }}
    />
    </>
  )
}

// ── Floating Cart Button ───────────────────────────────────────────────────────
export function FloatingCart() {
  const t = useTranslations('cart')
  const { setOpen, isOpen, getTotal, getSubtotal, items: floatingItems } = useCartStore()
  const pathname = usePathname()
  const floatingMoney = useMoney()
  const count = useCartItemCount()
  // Checkout already shows the order, and the bar would cover its pay button.
  const visible = count > 0 && !isOpen && !pathname?.startsWith('/checkout')

  return (
    // Placed by flex, not by md:end-*: the dev CSS pipeline drops logical
    // utilities that carry a breakpoint, which pinned the bar to the wrong edge.
    <div className="pointer-events-none fixed bottom-6 start-4 end-4 z-30 flex justify-end">
    <AnimatePresence>
      {visible && (
        <motion.button
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          onClick={() => setOpen(true)}
          className="pointer-events-auto w-full md:w-auto bg-[var(--accent)] text-[var(--accent-fg)] rounded-2xl shadow-[var(--shadow-brand)] flex items-center justify-between md:justify-center gap-4 px-5 py-3.5 md:py-3 hover:bg-[var(--accent-hover)] transition-colors active:scale-[0.98]"
          aria-label={t('viewCartAria', { count })}
        >
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <ShoppingBag className="h-5 w-5"/>
              <span className="absolute -top-1 -end-1 h-4 min-w-4 rounded-full bg-[var(--card)] text-[var(--accent-text)] text-[10px] font-bold flex items-center justify-center px-0.5">
                {count}
              </span>
            </div>
            <span className="font-medium text-sm">{t('viewCart')}</span>
          </div>
          <span className="font-bold text-sm">{floatingMoney.cartSummary(floatingItems, { subtotal: getSubtotal(), total: getTotal() }).total}</span>
        </motion.button>
      )}
    </AnimatePresence>
    </div>
  )
}
