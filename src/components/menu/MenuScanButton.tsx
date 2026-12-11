'use client'

/**
 * Console menu — "Menu from photo": add a menu from photos, a PDF, an Excel
 * file, pasted text, a link to the business's own menu page or a voice
 * recording; see what it costs (free photos, credit), then start it. The AI
 * reads it in the background; the review screen opens right away.
 * Shown only to users who may change the menu (menu.manage).
 */
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  Camera,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Link2,
  Loader2,
  Mic,
  ScanText,
  Square,
  Type,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { usePermission } from '@/hooks'
import { uploadService } from '@/services/upload.service'
import {
  menuScanService,
  scanError,
  SCAN_CLOSED,
  SCAN_SOURCES,
  type MenuScan,
  type ScanQuote,
  type ScanSource,
  type ScanStart,
  type ScanStatusInfo,
} from '@/services/menu-scan.service'
import { useDateTime } from '@/i18n/hooks'

const ACCEPT = 'image/jpeg,image/png,image/webp'
const FILE_ACCEPT = {
  pdf: 'application/pdf,.pdf',
  excel: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  voice: 'audio/*',
} as const
const SOURCE_ICONS: Record<ScanSource, typeof Camera> = {
  photos: Camera,
  pdf: FileText,
  excel: FileSpreadsheet,
  text: Type,
  link: Link2,
  voice: Mic,
}
const MIN_TEXT = 10
const MAX_TEXT = 30_000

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

/** Billed units of a source: photos, PDF pages (counted by the server), minutes, else 1. */
export function scanUnits(
  source: ScanSource,
  input: { photos: number; file: boolean; seconds: number; text: string; url: string },
): number {
  switch (source) {
    case 'photos':
      return input.photos
    case 'pdf':
      return 0
    case 'excel':
      return input.file ? 1 : 0
    case 'voice':
      return input.file && input.seconds > 0 ? Math.ceil(input.seconds / 60) : 0
    case 'text':
      return input.text.trim().length >= MIN_TEXT ? 1 : 0
    case 'link':
      return input.url.trim() ? 1 : 0
  }
}

function MenuScanDialog({ branchId, tenantId, onClose }: { branchId: string; tenantId: string; onClose: () => void }) {
  const dt = useDateTime()
  const t = useTranslations('menuScan')
  const router = useRouter()
  const [status, setStatus] = useState<ScanStatusInfo | null>(null)
  const [openScans, setOpenScans] = useState<MenuScan[]>([])
  const [source, setSource] = useState<ScanSource>('photos')
  const [files, setFiles] = useState<File[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [ownPage, setOwnPage] = useState(false)
  const [quote, setQuote] = useState<ScanQuote | null>(null)
  const [busy, setBusy] = useState<'' | 'upload' | 'start'>('')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<ReturnType<typeof scanError> | null>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  useEffect(() => {
    menuScanService.status(branchId).then(setStatus).catch((e) => setError(scanError(e)))
    menuScanService
      .list(branchId)
      .then((r) => setOpenScans(r.results.filter((s) => !SCAN_CLOSED.includes(s.status))))
      .catch(() => undefined)
  }, [branchId])

  const shown = useMemo(
    () => SCAN_SOURCES.filter((s) => (status?.sources ?? SCAN_SOURCES).includes(s)),
    [status],
  )
  useEffect(() => {
    if (status && shown.length && !shown.includes(source)) setSource(shown[0])
  }, [status, shown, source])

  const units = scanUnits(source, { photos: files.length, file: Boolean(file), seconds, text, url })
  useEffect(() => {
    if (!units) {
      setQuote(null)
      return
    }
    let live = true
    menuScanService.quote(branchId, units, source).then((q) => live && setQuote(q)).catch(() => undefined)
    return () => {
      live = false
    }
  }, [branchId, units, source])

  const maxPages = status?.max_pages ?? 10
  const maxMinutes = status?.max_minutes ?? 10
  const add = (list: FileList | null) => {
    if (!list) return
    const picked = Array.from(list)
    const usable = picked.filter((f) => f.type && ACCEPT.split(',').includes(f.type))
    // Say why a photo did not appear (e.g. an iPhone HEIC photo) instead of dropping it silently.
    setError(usable.length < picked.length ? { code: 'photo_type', detail: '' } : null)
    setFiles((prev) => [...prev, ...usable].slice(0, maxPages))
  }
  const pickSource = (next: ScanSource) => {
    if (busy) return
    setSource(next)
    setFile(null)
    setSeconds(0)
    setError(null)
  }

  const blocked = status ? !status.enabled || !status.countryCode || status.open >= status.max_open : true
  const shortOfCredit = quote ? Number(quote.amount) > 0 && Number(quote.credit) < Number(quote.amount) : false
  const ready =
    source === 'photos' ? files.length > 0
      : source === 'pdf' || source === 'excel' ? Boolean(file)
        : source === 'voice' ? Boolean(file) && seconds > 0
          : source === 'text' ? text.trim().length >= MIN_TEXT
            : Boolean(url.trim()) && ownPage

  const start = async () => {
    if (!ready) return
    setError(null)
    setProgress(0)
    try {
      let body: ScanStart
      if (source === 'photos') {
        setBusy('upload')
        const ids: string[] = []
        for (const photo of files) {
          const asset = await uploadService.uploadFile({ file: photo, purpose: 'menu_scan', tenantId, branchId })
          ids.push(String(asset.assetId))
          setProgress(ids.length)
        }
        body = { source: 'photos', pages: ids }
      } else if (source === 'pdf' || source === 'excel' || source === 'voice') {
        setBusy('upload')
        const asset = await uploadService.uploadFile({ file: file!, purpose: 'menu_source', tenantId, branchId })
        setProgress(1)
        body = source === 'voice'
          ? { source, file: String(asset.assetId), seconds }
          : { source, file: String(asset.assetId) }
      } else if (source === 'text') {
        body = { source, text }
      } else {
        body = { source, url, ownPage }
      }
      setBusy('start')
      const scan = await menuScanService.create(branchId, body)
      router.push(`/console/menu/scan/${scan.id}`)
    } catch (e) {
      setError(scanError(e))
      setBusy('')
    }
  }

  const uploadTotal = source === 'photos' ? files.length : 1
  const fieldClass =
    'w-full rounded-lg border border-[var(--border-input)] bg-[var(--bg)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-border)]'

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
                    {t(`status.${s.status}`)} · {t(`sources.${s.source ?? 'photos'}`)}
                    {s.createdAt ? ` · ${dt.format(s.createdAt)}` : ''}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {shown.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t('sourceLabel')}>
            {shown.map((s) => {
              const Icon = SOURCE_ICONS[s]
              return (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={s === source}
                  onClick={() => pickSource(s)}
                  disabled={!!busy}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${
                    s === source
                      ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                      : 'border-[var(--border)] hover:bg-[var(--bg-secondary)]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden /> {t(`sources.${s}`)}
                </button>
              )
            })}
          </div>
        )}

        {source === 'photos' && (
          <>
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
          </>
        )}

        {(source === 'pdf' || source === 'excel') && (
          <div className="space-y-2">
            <input
              ref={fileRef}
              type="file"
              accept={FILE_ACCEPT[source]}
              className="hidden"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); e.target.value = '' }}
            />
            <Button variant="secondary" leftIcon={<Upload className="h-4 w-4" />} onClick={() => fileRef.current?.click()} disabled={!!busy || blocked}>
              {source === 'pdf' ? t('choosePdf') : t('chooseExcel')}
            </Button>
            {file && <FileChip name={file.name} onRemove={busy ? undefined : () => setFile(null)} />}
            <p className="text-xs text-[var(--fg-muted)]">
              {source === 'pdf' ? t('pdfHint', { max: maxPages }) : t('excelHint')}
            </p>
          </div>
        )}

        {source === 'text' && (
          <div className="space-y-1">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              maxLength={MAX_TEXT}
              dir="auto"
              disabled={!!busy || blocked}
              placeholder={t('textPlaceholder')}
              aria-label={t('sources.text')}
              className={fieldClass}
            />
            <p className="text-xs text-[var(--fg-muted)]">{t('textHint')}</p>
          </div>
        )}

        {source === 'link' && (
          <div className="space-y-2">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              dir="ltr"
              disabled={!!busy || blocked}
              placeholder="https://"
              aria-label={t('linkLabel')}
              className={fieldClass}
            />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={ownPage} onChange={(e) => setOwnPage(e.target.checked)} />
              {t('ownPage')}
            </label>
            <p className="text-xs text-[var(--fg-muted)]">{t('linkHint')}</p>
          </div>
        )}

        {source === 'voice' && (
          <VoiceInput
            maxMinutes={maxMinutes}
            disabled={!!busy || blocked}
            onChange={(f, s) => { setFile(f); setSeconds(s); setError(null) }}
            onError={(code) => setError({ code, detail: '' })}
          />
        )}

        {source === 'pdf' && status && <Notice tone="info">{t('pdfQuote', { free: status.free_left })}</Notice>}
        {quote && <QuoteLine quote={quote} minutes={source === 'voice'} />}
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
              {busy === 'upload' ? t('uploading', { done: progress, total: uploadTotal }) : t('starting')}
            </span>
          )}
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>{t('cancel')}</Button>
          <Button onClick={start} disabled={!ready || !!busy || blocked || shortOfCredit || (quote ? !quote.can_pay : false)}>
            {t('start')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function FileChip({ name, onRemove }: { name: string; onRemove?: () => void }) {
  const t = useTranslations('menuScan')
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-lg bg-[var(--bg-secondary)] px-3 py-1.5 text-sm">
      <span className="truncate" dir="auto">{name}</span>
      {onRemove && (
        <button type="button" aria-label={t('removeFile')} onClick={onRemove} className="text-[var(--fg-muted)]">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  )
}

const RECORDER_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
const EXTENSIONS: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }

/** Length of an audio file in seconds (0 when the browser cannot tell). */
function audioLength(file: File): Promise<number> {
  return new Promise((resolve) => {
    const src = URL.createObjectURL(file)
    const audio = new Audio()
    audio.preload = 'metadata'
    const done = (value: number) => {
      URL.revokeObjectURL(src)
      resolve(Number.isFinite(value) && value > 0 ? value : 0)
    }
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration)) return done(audio.duration)
      // Some recordings (WebM) only know their length once read to the end.
      audio.ontimeupdate = () => {
        audio.ontimeupdate = null
        done(audio.duration)
      }
      audio.currentTime = Number.MAX_SAFE_INTEGER
    }
    audio.onerror = () => done(0)
    audio.src = src
  })
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function VoiceInput({
  maxMinutes,
  disabled,
  onChange,
  onError,
}: {
  maxMinutes: number
  disabled: boolean
  onChange: (file: File | null, seconds: number) => void
  onError: (code: string) => void
}) {
  const t = useTranslations('menuScan.voice')
  const [state, setState] = useState<'idle' | 'recording' | 'done'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [recorded, setRecorded] = useState<{ url: string; seconds: number } | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const pickRef = useRef<HTMLInputElement>(null)
  const supported =
    typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
  const limit = maxMinutes * 60

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
  }
  useEffect(() => () => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
    if (timer.current) clearInterval(timer.current)
    stream.current?.getTracks().forEach((track) => track.stop())
  }, [])
  useEffect(() => () => {
    if (recorded) URL.revokeObjectURL(recorded.url)
  }, [recorded])

  const finish = (file: File, seconds: number) => {
    setRecorded({ url: URL.createObjectURL(file), seconds })
    setState('done')
    onChange(file, seconds)
  }

  const record = async () => {
    // Browsers only offer the microphone on https pages.
    if (typeof window !== 'undefined' && (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)) {
      onError('mic_insecure')
      return
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      onError('mic_denied')
      return
    }
    const mime = RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported?.(type))
    const rec = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined)
    const chunks: BlobPart[] = []
    const startedAt = Date.now()
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    rec.onstop = () => {
      cleanup()
      const type = (rec.mimeType || mime || 'audio/webm').split(';')[0]
      const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000))
      const name = `voice.${EXTENSIONS[type] ?? 'webm'}`
      finish(new File([new Blob(chunks, { type })], name, { type }), Math.min(seconds, limit))
    }
    recorder.current = rec
    rec.start(1000)
    setElapsed(0)
    setState('recording')
    onChange(null, 0)
    timer.current = setInterval(() => {
      const now = Math.round((Date.now() - startedAt) / 1000)
      setElapsed(now)
      if (now >= limit && rec.state === 'recording') rec.stop()
    }, 500)
  }

  const pick = async (file: File | undefined) => {
    if (!file) return
    const seconds = Math.round(await audioLength(file))
    if (!seconds) return onError('audio_length_unknown')
    if (seconds > limit) return onError('too_long_audio')
    finish(file, seconds)
  }

  const reset = () => {
    setRecorded(null)
    setState('idle')
    onChange(null, 0)
  }

  return (
    <div className="space-y-2">
      <input ref={pickRef} type="file" accept={FILE_ACCEPT.voice} className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
      {state === 'recording' ? (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--danger-text)] p-3" role="status" aria-live="polite">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--danger-text)]" aria-hidden />
          <span className="tabular-nums">{clock(elapsed)} / {clock(limit)}</span>
          <Button className="ms-auto" variant="secondary" leftIcon={<Square className="h-4 w-4" />} onClick={() => recorder.current?.stop()}>
            {t('stop')}
          </Button>
        </div>
      ) : recorded ? (
        <div className="space-y-2 rounded-xl border border-[var(--border)] p-3">
          <audio controls src={recorded.url} className="w-full" />
          <div className="flex items-center gap-2 text-sm text-[var(--fg-muted)]">
            <span>{t('length', { time: clock(recorded.seconds) })}</span>
            <button type="button" className="ms-auto underline" onClick={reset} disabled={disabled}>{t('again')}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {supported && (
            <Button variant="secondary" leftIcon={<Mic className="h-4 w-4" />} onClick={record} disabled={disabled}>
              {t('record')}
            </Button>
          )}
          <Button variant="secondary" leftIcon={<Upload className="h-4 w-4" />} onClick={() => pickRef.current?.click()} disabled={disabled}>
            {t('chooseFile')}
          </Button>
        </div>
      )}
      <p className="text-xs text-[var(--fg-muted)]">{t('hint', { max: maxMinutes })}</p>
    </div>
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

function QuoteLine({ quote, minutes = false }: { quote: ScanQuote; minutes?: boolean }) {
  const t = useTranslations('menuScan')
  if (!quote.can_pay) return <Notice tone="warn">{t('noPrice')}</Notice>
  if (quote.prepaid) {
    return <Notice tone="info">{t('quotePrepaid', { amount: Number(quote.amount).toLocaleString(), currency: quote.currency })}</Notice>
  }
  if (!quote.paid_pages) {
    return <Notice tone="info">{t(minutes ? 'quoteFreeMinutes' : 'quoteFree', { count: quote.free_pages })}</Notice>
  }
  return (
    <Notice tone="info">
      {t(minutes ? 'quotePaidMinutes' : 'quotePaid', {
        free: quote.free_pages,
        paid: quote.paid_pages,
        amount: Number(quote.amount).toLocaleString(),
        currency: quote.currency,
      })}
    </Notice>
  )
}

export const KNOWN_SCAN_ERRORS = [
  'credit_too_low', 'no_price', 'too_many_open', 'no_provider', 'no_country', 'conflict', 'draft_incomplete',
  'already_open', 'nothing_to_translate', 'too_many',
  'source_off', 'no_voice_provider', 'bad_file', 'too_many_pages', 'too_long_audio', 'own_page', 'link_invalid',
  'link_blocked', 'mic_denied', 'audio_length_unknown', 'photo_type', 'mic_insecure',
]

export function ErrorLine({ error }: { error: { code: string; detail: string; upload?: { messageKey: string; detail: string } } }) {
  const t = useTranslations('menuScan')
  const tConsole = useTranslations('console')
  if (error.upload) {
    const key = error.upload.messageKey
    return (
      <Notice tone="error">
        {t('errors.upload')} {tConsole.has(key) ? tConsole(key) : ''}
        {error.upload.detail && <span className="block text-xs opacity-80" dir="auto">{error.upload.detail}</span>}
      </Notice>
    )
  }
  return (
    <Notice tone="error">
      {KNOWN_SCAN_ERRORS.includes(error.code) ? t(`errors.${error.code}`) : error.detail || t('errors.generic')}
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
