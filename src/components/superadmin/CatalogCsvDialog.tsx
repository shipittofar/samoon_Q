'use client'

/**
 * Menu library — import from CSV in two steps: check the file (every row is
 * shown as new / update / already there / error, nothing is written), then
 * import. A file with any error is refused as a whole.
 *
 * scope "library": the platform menu library (superusers, default).
 * scope "branch": a branch's own menu — pass branchMenuCsvService(branchId);
 * adds "Download my menu" so an owner can edit prices in Excel and re-import.
 */
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Download, FileCheck2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ErrorBox, selectClass } from '@/components/superadmin/shared'
import { apiErrorMessage } from '@/services/superadmin.service'
import { CSV_KINDS, catalogCsvService, type CsvKind, type CsvReport, type CsvService } from '@/services/catalog.service'

const SHOWN_ROWS = 300
const ACTION_STYLE: Record<string, string> = {
  create: 'bg-[var(--success-subtle)] text-[var(--success-text)]',
  update: 'bg-[var(--accent-subtle)] text-[var(--accent-text)]',
  skip: 'bg-[var(--card-hover)] text-[var(--fg-muted)]',
  error: 'bg-[var(--danger-subtle,var(--warning-subtle))] text-[var(--danger-text,var(--warning-text))]',
}

export function CatalogCsvDialog({
  open,
  onClose,
  initialKind,
  onImported,
  service = catalogCsvService,
  scope = 'library',
}: {
  open: boolean
  onClose: () => void
  initialKind: CsvKind
  onImported: () => void
  service?: CsvService
  scope?: 'library' | 'branch'
}) {
  const t = useTranslations('superadmin')
  const branch = scope === 'branch'
  const [kind, setKind] = useState<CsvKind>(initialKind)
  const [file, setFile] = useState<File | null>(null)
  const [onExisting, setOnExisting] = useState<'skip' | 'update'>('skip')
  const [report, setReport] = useState<CsvReport | null>(null)
  const [busy, setBusy] = useState<'check' | 'import' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [errorsOnly, setErrorsOnly] = useState(false)

  const reset = () => {
    setReport(null)
    setError(null)
  }

  const run = async (dryRun: boolean) => {
    if (!file) return
    setBusy(dryRun ? 'check' : 'import')
    setError(null)
    try {
      setReport(await service.upload(kind, file, { dryRun, onExisting }))
      if (!dryRun) onImported()
    } catch (err) {
      setError(apiErrorMessage(err, t('common.error')))
    } finally {
      setBusy(null)
    }
  }

  const rows = useMemo(
    () => (report ? report.rows.filter((r) => !errorsOnly || r.action === 'error') : []),
    [report, errorsOnly],
  )
  const done = Boolean(report?.result)
  const writable = report ? report.summary.create + report.summary.update : 0

  return (
    <Modal open={open} onClose={onClose} title={t(branch ? 'csv.branchTitle' : 'csv.title')} description={t('csv.description')} size="xl">
      <div className="space-y-4" data-testid="catalog-csv-dialog">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--fg)]">{t('csv.kind')}</span>
            <select
              className={selectClass}
              value={kind}
              disabled={done}
              onChange={(e) => {
                setKind(e.target.value as CsvKind)
                reset()
              }}
            >
              {CSV_KINDS.map((k) => (
                <option key={k} value={k}>{t(`catalog.kinds.${k}`)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
            <span className="font-medium text-[var(--fg)]">{t('csv.file')}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={done}
              aria-label={t('csv.file')}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null)
                reset()
              }}
              className="text-sm text-[var(--fg)] file:me-3 file:rounded-lg file:border file:border-[var(--border)] file:bg-[var(--card)] file:px-3 file:py-1.5 file:text-sm"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="font-medium text-[var(--fg)]">{t(branch ? 'csv.branchOnExisting' : 'csv.onExisting')}</span>
          {(['skip', 'update'] as const).map((v) => (
            <label key={v} className="inline-flex min-h-[36px] items-center gap-2">
              <input type="radio" name="csv-existing" checked={onExisting === v} disabled={done} onChange={() => { setOnExisting(v); reset() }} />
              {t(`csv.existing_${v}`)}
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fg-muted)]">
          <span>{t(branch ? 'csv.branchHint' : 'csv.hint')}</span>
          <Button type="button" variant="ghost" size="sm" leftIcon={<Download className="h-4 w-4" />} onClick={() => void service.download(kind, { template: true })}>
            {t('csv.template')}
          </Button>
          {branch && (
            <Button type="button" variant="ghost" size="sm" leftIcon={<Download className="h-4 w-4" />} onClick={() => void service.download(kind)}>
              {t('csv.downloadCurrent')}
            </Button>
          )}
        </div>

        {error && <ErrorBox message={error} />}

        {report && (
          <div className="space-y-3" data-testid="csv-report">
            <div role="status" className={`rounded-xl p-3 text-sm ${done ? 'bg-[var(--success-subtle)] text-[var(--success-text)]' : report.summary.error ? 'bg-[var(--warning-subtle)] text-[var(--warning-text)]' : 'bg-[var(--accent-subtle)] text-[var(--fg)]'}`}>
              {done && report.result
                ? t('csv.imported', report.result)
                : report.summary.error
                  ? t('csv.hasErrors', { count: report.summary.error })
                  : t('csv.ready', report.summary)}
            </div>
            {report.unknown_columns.length > 0 && (
              <p className="text-xs text-[var(--fg-muted)]">{t('csv.unknownColumns', { columns: report.unknown_columns.join('، ') })}</p>
            )}
            <label className="inline-flex items-center gap-2 text-sm text-[var(--fg)]">
              <input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} />
              {t('csv.errorsOnly')}
            </label>
            <div className="max-h-[40vh] overflow-auto rounded-xl border border-[var(--border)] max-md:p-2">
              <table className="card-table w-full text-sm">
                <thead className="sticky top-0 bg-[var(--card)] text-xs text-[var(--fg-muted)]">
                  <tr>
                    <th className="px-3 py-2 text-start">{t('csv.row')}</th>
                    <th className="px-3 py-2 text-start">{t(branch ? 'csv.name' : 'catalog.nameFa')}</th>
                    <th className="px-3 py-2 text-start">{t('csv.status')}</th>
                    <th className="px-3 py-2 text-start">{t('csv.details')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, SHOWN_ROWS).map((r) => (
                    <tr key={r.line} className="border-t border-[var(--border)] align-top">
                      <td data-label={t('csv.row')} className="px-3 py-2 tabular-nums text-[var(--fg-muted)]">{r.line}</td>
                      <td data-card="title" className="px-3 py-2">{r.name || '—'}</td>
                      <td data-card="badge" className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs ${ACTION_STYLE[r.action]}`}>{t(`csv.action_${r.action}`)}</span>
                      </td>
                      <td data-label={t('csv.details')} className="px-3 py-2 text-xs text-[var(--fg-muted)]">{[...r.errors, ...r.notes].join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > SHOWN_ROWS && (
                <p className="p-2 text-center text-xs text-[var(--fg-muted)]">{t('csv.moreRows', { count: rows.length - SHOWN_ROWS })}</p>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{done ? t('catalogPicker.close') : t('common.cancel')}</Button>
          {!done && (
            <Button variant="secondary" leftIcon={<FileCheck2 className="h-4 w-4" />} loading={busy === 'check'} disabled={!file || busy !== null} onClick={() => void run(true)}>
              {t('csv.check')}
            </Button>
          )}
          {!done && (
            <Button
              leftIcon={<Upload className="h-4 w-4" />}
              loading={busy === 'import'}
              disabled={!report || report.summary.error > 0 || writable === 0 || busy !== null}
              onClick={() => void run(false)}
            >
              {t('csv.import', { count: writable })}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
