'use client'

/** A table's printed QR code: the image, and the inspector's QR section. */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Download, Printer, QrCode, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { encodeQrSvg } from '@/lib/qr-svg'
import { isEncodableQrUrl } from '@/lib/qr-url'
import { cn } from '@/utils'
import type { TableQrCode } from '@/types/floor-plan'
import { ltr } from '@/utils/bidi'

/** The QR image of `url` as SVG markup (null while drawing or when it can't be). */
export function useQrSvg(url: string | undefined): { svg: string | null; failed: boolean } {
  const [state, setState] = useState<{ url?: string; svg: string | null; failed: boolean }>({ svg: null, failed: false })
  useEffect(() => {
    if (!url || !isEncodableQrUrl(url)) return
    let cancelled = false
    encodeQrSvg(url)
      .then((svg) => !cancelled && setState({ url, svg, failed: false }))
      .catch(() => !cancelled && setState({ url, svg: null, failed: true }))
    return () => {
      cancelled = true
    }
  }, [url])
  if (!url || !isEncodableQrUrl(url)) return { svg: null, failed: !!url }
  return state.url === url ? { svg: state.svg, failed: state.failed } : { svg: null, failed: false }
}

export function QrImage({ url, label, className }: { url: string; label: string; className?: string }) {
  const { svg, failed } = useQrSvg(url)
  return (
    <div role="img" aria-label={label} className={cn('aspect-square', className)}>
      {svg ? (
        // Markup made here by the qrcode library from the backend's URL.
        <div data-testid="table-qr-svg" className="h-full w-full [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className={cn('h-full w-full rounded-lg', failed ? 'bg-[var(--surface-sunken)]' : 'animate-pulse bg-[var(--card-hover)]')} />
      )}
    </div>
  )
}

export function downloadSvg(svg: string, fileName: string) {
  const href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = href
  a.download = fileName
  a.click()
  URL.revokeObjectURL(href)
}

/** Keeps a file name to letters, digits and dashes. */
export const qrFileName = (code: string) => `table-${code.replace(/[^\p{L}\p{N}-]+/gu, '_') || 'qr'}.svg`

export function TableQrSection({ row, saved, loading, canManage, printHref, regenerating, onRegenerate }: {
  row?: TableQrCode
  /** False for a table added since the last save: it has no code yet. */
  saved: boolean
  loading: boolean
  canManage: boolean
  printHref: string
  regenerating: boolean
  onRegenerate: () => void
}) {
  const t = useTranslations('console.floorPlan.qr')
  const { svg } = useQrSvg(row?.qr.url)
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)

  return (
    <section className="space-y-2 border-t border-[var(--border)] pt-3" aria-label={t('title')}>
      {!saved ? (
        <p className="text-xs text-[var(--fg-muted)]">{t('saveFirst')}</p>
      ) : !row ? (
        loading ? <div className="h-9 w-32 animate-pulse rounded-lg bg-[var(--card-hover)]" /> : <p className="text-xs text-[var(--fg-muted)]">{t('unavailable')}</p>
      ) : (
        <Button size="sm" variant="secondary" aria-haspopup="dialog" leftIcon={<QrCode className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setOpen(true)}>
          {t('title')}
        </Button>
      )}
      {row && (
        <Modal open={open} onClose={() => setOpen(false)} title={t('imageAria', { code: ltr(row.code) })} description={t('explain')} size="sm">
          <div className="mx-auto w-full max-w-56 rounded-lg bg-white p-2">
            <QrImage url={row.qr.url} label={t('imageAria', { code: row.code })} />
          </div>
          <p className="mt-2 text-center text-xs text-[var(--fg-muted)]">{t('printedCode', { code: ltr(row.code) })}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="secondary" leftIcon={<Download className="h-4 w-4" />} disabled={!svg}
              onClick={() => svg && downloadSvg(svg, qrFileName(row.code))}>
              {t('download')}
            </Button>
            <Link href={printHref}>
              <Button size="sm" variant="secondary" leftIcon={<Printer className="h-4 w-4" />}>{t('print')}</Button>
            </Link>
            {canManage && (
              <Button size="sm" variant="ghost" leftIcon={<RefreshCw className="h-4 w-4" />} loading={regenerating}
                onClick={() => setConfirm(true)}>
                {t('regenerate')}
              </Button>
            )}
          </div>
        </Modal>
      )}
      <Modal open={confirm} onClose={() => setConfirm(false)} title={t('regenerate')} size="sm">
        <p className="text-sm text-[var(--fg)]">{t('regenerateConfirm', { code: ltr(row?.code) })}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => setConfirm(false)}>{t('cancel')}</Button>
          <Button size="sm" variant="destructive" onClick={() => { setConfirm(false); onRegenerate() }}>{t('regenerate')}</Button>
        </div>
      </Modal>
    </section>
  )
}
