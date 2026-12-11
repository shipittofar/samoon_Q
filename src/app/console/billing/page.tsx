'use client'

/**
 * Service credit — prepaid money a business spends on platform services
 * (AI menu scans for now). Top it up through a payment gateway, or move part
 * of the business's income into it. The owner and staff with billing.manage.
 */
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Wallet } from 'lucide-react'
import { Card } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { ErrorBox, selectClass } from '@/components/superadmin/shared'
import { Notice } from '@/components/menu/MenuScanButton'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import { formatMoney } from '@/lib/currency'
import { creditService, scanError, type CreditOverview } from '@/services/menu-scan.service'
import { goToGateway } from '@/services/wallet.service'
import { useDateTime } from '@/i18n/hooks'

const KINDS = ['topup', 'service_fee', 'credit_transfer', 'reversal']

export default function BillingPage() {
  const dt = useDateTime()
  const t = useTranslations('menuScan.billing')
  const locale = useLocale()
  const tenantId = useConsoleTenantId()
  const params = useSearchParams()
  const [data, setData] = useState<CreditOverview | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    if (!tenantId) return
    setFailed(false)
    creditService.overview(tenantId).then(setData).catch(() => setFailed(true))
  }, [tenantId])
  useEffect(load, [load])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Wallet className="h-6 w-6" aria-hidden="true" />{t('title')}</h1>
        <p className="mt-1 text-[var(--fg-muted)]">{t('subtitle')}</p>
      </div>
      {params.get('topup') && <Notice tone="info">{t('returned')}</Notice>}
      {failed && <ErrorBox message={t('loadError')} onRetry={load} />}
      {data && tenantId && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.balances.map((b) => (
              <Card key={b.currency} padding="sm">
                <p className="text-xs text-[var(--fg-muted)]">{t('credit')} · {b.currency}</p>
                <p className="text-2xl font-semibold tabular-nums">{formatMoney(b.credit, b.currency, locale)}</p>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">{t('income', { amount: formatMoney(b.available, b.currency, locale) })}</p>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <TopUpCard tenantId={tenantId} data={data} />
            <TransferCard tenantId={tenantId} data={data} onDone={load} />
          </div>
          <Card padding="sm">
            <h2 className="mb-3 font-semibold">{t('history')}</h2>
            {data.entries.length === 0 ? (
              <p className="text-sm text-[var(--fg-muted)]">{t('noHistory')}</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {data.entries.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate">{KINDS.includes(e.kind) ? t(`kinds.${e.kind}`) : e.description}</p>
                      <p className="text-xs text-[var(--fg-muted)]">{dt.format(e.createdAt)}</p>
                    </div>
                    <span className={`tabular-nums ${Number(e.amount) < 0 ? 'text-[var(--danger-text)]' : 'text-[var(--success-text)]'}`} dir="ltr">
                      {Number(e.amount) > 0 ? '+' : ''}{formatMoney(e.amount, e.currency, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

function TopUpCard({ tenantId, data }: { tenantId: string; data: CreditOverview }) {
  const t = useTranslations('menuScan.billing')
  const bank = data.topupOptions.bank
  const [provider, setProvider] = useState(bank.providers[0] ?? '')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!bank.providers.length) {
    return (
      <Card padding="sm">
        <h2 className="mb-2 font-semibold">{t('topUpTitle')}</h2>
        <p className="text-sm text-[var(--fg-muted)]">{t('noGateway')}</p>
      </Card>
    )
  }
  return (
    <Card padding="sm">
      <h2 className="mb-1 font-semibold">{t('topUpTitle')}</h2>
      <p className="mb-3 text-sm text-[var(--fg-muted)]">{t('topUpHint', { min: bank.min, max: bank.max, currency: bank.currency })}</p>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            const res = await creditService.topUp(tenantId, { method: 'bank', provider, amount })
            if (res.redirect) goToGateway(res.redirect)
          } catch (err) {
            setError(scanError(err).detail || t('error'))
            setBusy(false)
          }
        }}
      >
        {bank.providers.length > 1 && (
          <select className={selectClass} value={provider} onChange={(e) => setProvider(e.target.value)} aria-label={t('gateway')}>
            {bank.providers.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
        <Input label={`${t('amount')} (${bank.currency})`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" disabled={busy || !amount}>{busy ? t('redirecting') : t('pay')}</Button>
      </form>
    </Card>
  )
}

function TransferCard({ tenantId, data, onDone }: { tenantId: string; data: CreditOverview; onDone: () => void }) {
  const t = useTranslations('menuScan.billing')
  const locale = useLocale()
  const [currency, setCurrency] = useState(data.balances[0]?.currency ?? 'IRT')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  const available = data.balances.find((b) => b.currency === currency)?.available ?? '0'

  return (
    <Card padding="sm">
      <h2 className="mb-1 font-semibold">{t('transferTitle')}</h2>
      <p className="mb-3 text-sm text-[var(--fg-muted)]">{t('transferHint', { amount: formatMoney(available, currency, locale) })}</p>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setMessage(null)
          try {
            await creditService.transfer(tenantId, { currency, amount, requestId: crypto.randomUUID() })
            setAmount('')
            setMessage({ tone: 'info', text: t('transferDone') })
            onDone()
          } catch (err) {
            const e2 = scanError(err)
            setMessage({ tone: 'error', text: e2.code === 'not_enough_income' ? t('notEnoughIncome') : e2.detail || t('error') })
          } finally {
            setBusy(false)
          }
        }}
      >
        {data.balances.length > 1 && (
          <select className={selectClass} value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label={t('currency')}>
            {data.balances.map((b) => <option key={b.currency} value={b.currency}>{b.currency}</option>)}
          </select>
        )}
        <Input label={`${t('amount')} (${currency})`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <Button type="submit" variant="secondary" disabled={busy || !amount || Number(available) <= 0}>{t('transfer')}</Button>
      </form>
    </Card>
  )
}
