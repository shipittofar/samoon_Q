'use client'

/**
 * Console menu — "Menu from photo": take or choose photos of a printed menu,
 * see what the scan costs (free photos, credit), then start it. The AI reads
 * the photos in the background; the review screen opens right away.
 * Shown only to users who may change the menu (menu.manage).
 */
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Camera, ImagePlus, Loader2, ScanText, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { usePermission } from '@/hooks'
import { uploadService } from '@/services/upload.service'
import {
  menuScanService,
  scanError,
  SCAN_CLOSED,
  type MenuScan,
  type ScanQuote,
  type ScanStatusInfo,
} from '@/services/menu-scan.service'

const ACCEPT = 'image/jpeg,image/png,image/webp'

export function MenuScanButton({ branchId, tenantId }: { branchId: string; tenantId?: string }) {
  const t = useTranslations('menuScan')
  const canManage = usePermission('menu.manage')
  const [open, setOpen] = useState(false)
  if (!canManage) return null
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<ScanText className="h-4 w-4" />}
        onClick={() => setOpen(true)}
        disabled={!branchId || !tenantId}
      >
        {t('button')}
      </Button>
      {open && tenantId && (
        <MenuScanDialog branchId={branchId} tenantId={tenantId} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

function MenuScanDialog({ branchId, tenantId, onClose }: { branchId: string; tenantId: string; onClose: () => void }) {
  const t = useTranslations('menuScan')
  const router = useRouter()
  const [status, setStatus] = useState<ScanStatusInfo | null>(null)
  const [openScans, setOpenScans] = useState<MenuScan[]>([])
  const [files, setFiles] = useState<File[]>([])
  const [quote, setQuote] = useState<ScanQuote | null>(null)
  const [busy, setBusy] = useState<'' | 'upload' | 'start'>('')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLInputElement>(null)
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  useEffect(() => {
    menuScanService.status(branchId).then(setStatus).catch((e) => setError(scanError(e)))
    menuScanService
      .list(branchId)
      .then((r) => setOpenScans(r.results.filter((s) => !SCAN_CLOSED.includes(s.status))))
      .catch(() => undefined)
  }, [branchId])

  useEffect(() => {
    if (!files.length) {
      setQuote(null)
      return
    }
    let live = true
    menuScanService.quote(branchId, files.length).then((q) => live && setQuote(q)).catch(() => undefined)
    return () => {
      live = false
    }
  }, [branchId, files.length])

  const maxPages = status?.max_pages ?? 10
  const add = (list: FileList | null) => {
    if (!list) return
    setError(null)
    setFiles((prev) => [...prev, ...Array.from(list).filter((f) => ACCEPT.includes(f.type))].slice(0, maxPages))
  }

  const blocked = status ? !status.enabled || !status.countryCode || status.open >= status.max_open : true
  const shortOfCredit = quote ? Number(quote.amount) > 0 && Number(quote.credit) < Number(quote.amount) : false

  const start = async () => {
    if (!files.length) return
    setError(null)
    setBusy('upload')
    setProgress(0)
    try {
      const ids: string[] = []
      for (const file of files) {
        const asset = await uploadService.uploadFile({ file, purpose: 'menu_scan', tenantId, branchId })
        ids.push(String(asset.assetId))
        setProgress(ids.length)
      }
      setBusy('start')
      const scan = await menuScanService.create(branchId, ids)
      router.push(`/console/menu/scan/${scan.id}`)
    } catch (e) {
      setError(scanError(e))
      setBusy('')
    }
  }

  return (
    <Modal open onClose={busy ? () => undefined : onClose} title={t('title')} description={t('subtitle')} size="lg">
      <div className="space-y-4">
        {status && <Allowance status={status} />}

        {status && !status.countryCode && <Notice tone="warn">{t('needCountry')}</Notice>}
        {status && !status.enabled && <Notice tone="warn">{t('disabled')}</Notice>}
        {status && status.open >= status.max_open && <Notice tone="warn">{t('tooManyOpen', { max: status.max_open })}</Notice>}

        {openScans.length > 0 && (
          <div className="rounded-xl border border-[var(--border)] p-3">
            <p className="text-sm font-medium mb-2">{t('openScans')}</p>
            <ul className="space-y-1">
              {openScans.map((s) => (
                <li key={s.id}>
                  <Link href={`/console/menu/scan/${s.id}`} className="text-sm text-[var(--accent-text)] hover:underline">
                    {t(`status.${s.status}`)} · {t('photos', { count: s.pagesCount })}
                    {s.createdAt ? ` · ${new Date(s.createdAt).toLocaleString()}` : ''}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <input ref={cameraRef} type="file" accept={ACCEPT} capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
          <input ref={pickRef} type="file" accept={ACCEPT} multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
          <Button variant="secondary" leftIcon={<Camera className="h-4 w-4" />} onClick={() => cameraRef.current?.click()} disabled={!!busy || blocked || files.length >= maxPages}>
            {t('takePhoto')}
          </Button>
          <Button variant="secondary" leftIcon={<ImagePlus className="h-4 w-4" />} onClick={() => pickRef.current?.click()} disabled={!!busy || blocked || files.length >= maxPages}>
            {t('choosePhotos')}
          </Button>
        </div>
        <p className="text-xs text-[var(--fg-muted)]">{t('tips', { max: maxPages })}</p>

        {files.length > 0 && (
          <ol className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="relative rounded-lg overflow-hidden border border-[var(--border)] aspect-[3/4] bg-[var(--bg-secondary)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previews[i]} alt={t('pageN', { n: i + 1 })} className="h-full w-full object-cover" />
                <span className="absolute top-1 start-1 rounded bg-black/60 px-1.5 text-xs text-white">{i + 1}</span>
                {!busy && (
                  <button
                    type="button"
                    aria-label={t('removePhoto', { n: i + 1 })}
                    onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                    className="absolute top-1 end-1 rounded-full bg-black/60 p-1 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}

        {quote && <QuoteLine quote={quote} />}
        {shortOfCredit && (
          <Notice tone="warn">
            {t('needCredit')}{' '}
            <Link href="/console/billing" className="underline">{t('topUp')}</Link>
          </Notice>
        )}
        {error && <ErrorLine error={error} />}

        <div className="flex items-center justify-end gap-2 pt-2">
          {busy && (
            <span className="me-auto flex items-center gap-2 text-sm text-[var(--fg-muted)]" role="status">
              <Loader2 className="h-4 w-4 animate-spin" />
              {busy === 'upload' ? t('uploading', { done: progress, total: files.length }) : t('starting')}
            </span>
          )}
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>{t('cancel')}</Button>
          <Button onClick={start} disabled={!files.length || !!busy || blocked || shortOfCredit || (quote ? !quote.can_pay : false)}>
            {t('start')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function Allowance({ status }: { status: ScanStatusInfo }) {
  const t = useTranslations('menuScan')
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
      <Stat label={t('freeLeft')} value={`${status.free_left} / ${status.free_images}`} />
      <Stat label={t('failuresToday')} value={`${status.failures_today} / ${status.daily_failures}`} />
      <Stat label={t('credit')} value={`${Number(status.credit).toLocaleString()} ${status.currency}`} />
    </dl>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--bg-secondary)] px-3 py-2">
      <dt className="text-xs text-[var(--fg-muted)]">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  )
}

function QuoteLine({ quote }: { quote: ScanQuote }) {
  const t = useTranslations('menuScan')
  if (!quote.can_pay) return <Notice tone="warn">{t('noPrice')}</Notice>
  if (quote.prepaid) {
    return <Notice tone="info">{t('quotePrepaid', { amount: Number(quote.amount).toLocaleString(), currency: quote.currency })}</Notice>
  }
  if (!quote.paid_pages) return <Notice tone="info">{t('quoteFree', { count: quote.free_pages })}</Notice>
  return (
    <Notice tone="info">
      {t('quotePaid', {
        free: quote.free_pages,
        paid: quote.paid_pages,
        amount: Number(quote.amount).toLocaleString(),
        currency: quote.currency,
      })}
    </Notice>
  )
}

export function ErrorLine({ error }: { error: { code: string; detail: string } }) {
  const t = useTranslations('menuScan')
  const known = [
    'credit_too_low', 'no_price', 'too_many_open', 'no_provider', 'no_country', 'conflict', 'draft_incomplete',
    'already_open', 'nothing_to_translate', 'too_many',
  ]
  return (
    <Notice tone="error">
      {known.includes(error.code) ? t(`errors.${error.code}`) : error.detail || t('errors.generic')}
      {error.code === 'credit_too_low' && (
        <>
          {' '}
          <Link href="/console/billing" className="underline">{t('topUp')}</Link>
        </>
      )}
    </Notice>
  )
}

export function Notice({ tone, children }: { tone: 'info' | 'warn' | 'error'; children: React.ReactNode }) {
  const cls =
    tone === 'error'
      ? 'bg-[var(--danger-subtle)] text-[var(--danger-text)]'
      : tone === 'warn'
        ? 'bg-[var(--warning-subtle)] text-[var(--warning-text)]'
        : 'bg-[var(--accent-subtle)] text-[var(--accent-text)]'
  return <div className={`rounded-lg px-3 py-2 text-sm ${cls}`} role={tone === 'error' ? 'alert' : undefined}>{children}</div>
}
