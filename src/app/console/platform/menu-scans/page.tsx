'use client'

/**
 * Platform superusers — every menu scan, newest first: business, branch,
 * date, outcome, which AI provider read it, and the photos (kept for good as
 * private platform records). Owners see their own history only when the
 * platform turns that on (AI settings).
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Badge, Card } from '@/components/ui'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { PaginationControls } from '@/components/ui/PaginationControls'
import { ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import { platformScanService, type MenuScan, type ScanStatus } from '@/services/menu-scan.service'
import { useDateTime } from '@/i18n/hooks'
import { DateField } from '@/components/ui/DateField'

const STATUSES: ScanStatus[] = ['queued', 'reading', 'ready', 'applied', 'failed', 'discarded']
const TONE: Record<ScanStatus, 'default' | 'success' | 'danger' | 'warning' | 'secondary' | 'info'> = {
  queued: 'info', reading: 'info', ready: 'warning', applied: 'success', failed: 'danger', discarded: 'secondary',
}

export default function PlatformMenuScansPage() {
  const dt = useDateTime()
  const t = useTranslations('menuScan')
  const [filters, setFilters] = useState({ search: '', status: '', from: '', to: '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState<{ results: MenuScan[]; count: number; pageSize: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<MenuScan | null>(null)

  const load = useCallback(() => {
    setFailed(false)
    platformScanService
      .history({ ...filters, page })
      .then(setData)
      .catch(() => setFailed(true))
  }, [filters, page])
  useEffect(load, [load])

  return (
    <div className="space-y-4">
      <PageHeader title={t('platform.historyTitle')} subtitle={t('platform.historySubtitle')} />
      <div className="grid gap-2 sm:grid-cols-4">
        <Input placeholder={t('platform.search')} value={filters.search} onChange={(e) => { setPage(1); setFilters({ ...filters, search: e.target.value }) }} />
        <select className={selectClass} value={filters.status} onChange={(e) => { setPage(1); setFilters({ ...filters, status: e.target.value }) }} aria-label={t('platform.statusFilter')}>
          <option value="">{t('platform.allStatuses')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
        </select>
        <DateField aria-label={t('platform.from')} value={filters.from} max={filters.to || undefined} onChange={(v) => { setPage(1); setFilters({ ...filters, from: v }) }} />
        <DateField aria-label={t('platform.to')} value={filters.to} min={filters.from || undefined} onChange={(v) => { setPage(1); setFilters({ ...filters, to: v }) }} />
      </div>
      {failed && <ErrorBox message={t('platform.loadError')} onRetry={load} />}
      {data && data.results.length === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('platform.empty')}</p>}
      <div className="space-y-2">
        {data?.results.map((s) => (
          <Card key={s.id} padding="sm" hover className="cursor-pointer" onClick={() => platformScanService.scan(s.id).then(setOpen)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">{s.tenant?.name} · {s.branch?.name} <span className="text-xs text-[var(--fg-muted)]">{s.branch?.countryCode}</span></p>
                <p className="text-xs text-[var(--fg-muted)]">
                  {s.createdAt ? dt.format(s.createdAt) : ''} · {sourceLabel(t, s)}
                  {s.provider ? ` · ${s.provider}` : ''}{s.readSeconds ? ` · ${s.readSeconds}s` : ''}
                </p>
              </div>
              <Badge variant={TONE[s.status]}>{t(`status.${s.status}`)}{s.errorCode ? ` · ${s.errorCode}` : ''}</Badge>
            </div>
          </Card>
        ))}
      </div>
      {data && data.count > data.pageSize && (
        <PaginationControls page={page} pageSize={data.pageSize} count={data.count} onPageChange={setPage} />
      )}
      {open && <ScanDetail scan={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function sourceLabel(t: ReturnType<typeof useTranslations>, scan: MenuScan): string {
  const source = scan.source ?? 'photos'
  if (source === 'photos') return t('photos', { count: scan.pagesCount })
  if (source === 'pdf') return `${t('sources.pdf')} · ${t('photos', { count: scan.pagesCount })}`
  if (source === 'voice') return t('voiceHeard', { minutes: scan.pagesCount })
  return t(`sources.${source}`)
}

function ScanDetail({ scan, onClose }: { scan: MenuScan; onClose: () => void }) {
  const t = useTranslations('menuScan')
  const r = scan.applyResult
  return (
    <Modal open onClose={onClose} title={`${scan.tenant?.name ?? ''} · ${scan.branch?.name ?? ''}`} size="xl">
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Item label={t('platform.statusFilter')} value={t(`status.${scan.status}`)} />
          <Item label={t('platform.provider')} value={`${scan.provider || '—'} ${scan.model ? `(${scan.model})` : ''}`} />
          <Item label={t('platform.tokens')} value={`${scan.usage?.input_tokens ?? 0} / ${scan.usage?.output_tokens ?? 0}`} />
          <Item label={t('platform.billing')} value={`${scan.freePages} ${t('platform.free')} · ${scan.paidPages} ${t('platform.paid')}${scan.refunded ? ` · ${t('platform.refunded')}` : ''}`} />
          <Item label={t('platform.by')} value={scan.createdBy?.name || '—'} />
          {scan.status === 'applied' && (
            <Item label={t('platform.result')} value={t('appliedSummary', { created: r.created ?? 0, updated: r.updated ?? 0, skipped: r.skipped ?? 0 })} />
          )}
          {scan.errorCode && <Item label={t('platform.error')} value={`${scan.errorCode}: ${scan.errorMessage}`} />}
        </dl>
        {scan.attempts && scan.attempts.length > 0 && (
          <ul className="text-xs text-[var(--fg-muted)]">
            {scan.attempts.map((a, i) => (
              <li key={i} dir="ltr">{a.name}: {a.ok ? 'ok' : `${a.code} ${a.message ?? ''}`} ({a.seconds}s)</li>
            ))}
          </ul>
        )}
        {scan.sourceUrl && (
          <a href={scan.sourceUrl} target="_blank" rel="noreferrer noopener" className="block truncate text-[var(--accent-text)] underline" dir="ltr">
            {scan.sourceUrl}
          </a>
        )}
        {scan.sourceText && (
          <details>
            <summary className="cursor-pointer font-medium">{sourceLabel(t, scan)}</summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--border)] p-2 text-xs" dir="auto">{scan.sourceText}</pre>
          </details>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {scan.pages?.map((p) => (
            p.url ? (
              <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-[var(--border)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={t('pageN', { n: p.page })} className="aspect-[3/4] w-full object-cover" />
              </a>
            ) : (
              <div key={p.id} className="aspect-[3/4] rounded-lg border border-dashed border-[var(--border)]" />
            )
          ))}
        </div>
        {scan.draft && scan.draft.items.length > 0 && (
          <details>
            <summary className="cursor-pointer font-medium">{t('platform.items', { count: scan.draft.items.length })}</summary>
            <ul className="mt-2 max-h-72 overflow-auto divide-y divide-[var(--border)]">
              {scan.draft.items.map((i) => (
                <li key={i.key} className="flex justify-between gap-2 py-1" dir="auto">
                  <span>{i.name}</span>
                  <span className="tabular-nums text-[var(--fg-muted)]">{i.sizes.length > 1 ? i.sizes.map((s) => `${s.name} ${s.price ?? '—'}`).join(' / ') : i.price ?? '—'}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Modal>
  )
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--bg-secondary)] px-3 py-2">
      <dt className="text-xs text-[var(--fg-muted)]">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  )
}
