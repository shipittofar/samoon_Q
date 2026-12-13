'use client'

/**
 * Platform superuser: upload and object-storage settings
 * (GET/PUT/DELETE /platform/storage/, POST /platform/storage/test/).
 *
 * - Connection: Arvan endpoint, bucket, region and public base URL (empty =
 *   the server .env value).
 * - Keys: the access and secret keys can be entered here (write-only: sent
 *   once, stored encrypted on the server, never shown again; only the access
 *   key's last four characters are). Without them the server .env keys apply. A new bucket/endpoint/region must pass a connection test
 *   before it is saved (or be saved anyway on purpose).
 * - Bucket CORS: the browser uploads straight to the bucket, which must allow
 *   the website's addresses. Set by the server when the bucket or keys are
 *   saved; checked by the connection test; "Set up CORS" does it on demand.
 * - Upload rules per purpose: largest file, file types, largest picture side.
 * - Pictures: WebP quality and how many photos a review may carry.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { AlertTriangle, CheckCircle2, Globe, KeyRound, PlugZap, RotateCcw, Save, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui'
import { ErrorBox, PageHeader } from '@/components/superadmin/shared'
import { apiErrorMessage } from '@/services/superadmin.service'
import {
  STORAGE_SETTINGS_QUERY_KEY,
  storageSettingsService,
  type ConnectionTestResult,
  type CorsSetupResult,
  type CorsStatus,
  type StorageAdminView,
  type StorageConnection,
  type StorageSettings,
} from '@/services/storage-settings.service'
import { UPLOAD_POLICIES_QUERY_KEY, resetUploadPoliciesCache } from '@/services/upload-policies.service'
import { cn } from '@/utils'
import { useDateTime } from '@/i18n/hooks'
import { ltr } from '@/utils/bidi'

const CONNECTION_FIELDS = ['endpointUrl', 'bucketName', 'region', 'publicBaseUrl'] as const
const TYPE_LABELS: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
}

const inputClass =
  'h-10 w-full rounded-xl border border-[var(--border-input)] bg-[var(--card)] px-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)]'

interface PurposeDraft {
  maxMb: string
  types: string[] | null
  maxDimension: string
}

interface Draft {
  connection: Record<(typeof CONNECTION_FIELDS)[number], string>
  purposes: Record<string, PurposeDraft>
  webpQuality: string
  reviewMaxPhotos: string
}

function toDraft(view: StorageAdminView): Draft {
  const s = view.settings ?? {}
  const purposes: Record<string, PurposeDraft> = {}
  for (const name of Object.keys(view.defaults.purposes)) {
    const rules = s.purposes?.[name] ?? {}
    purposes[name] = {
      maxMb: rules.maxMb != null ? String(rules.maxMb) : '',
      types: rules.types ? [...rules.types] : null,
      maxDimension: rules.maxDimension != null ? String(rules.maxDimension) : '',
    }
  }
  return {
    connection: {
      endpointUrl: s.connection?.endpointUrl ?? '',
      bucketName: s.connection?.bucketName ?? '',
      region: s.connection?.region ?? '',
      publicBaseUrl: s.connection?.publicBaseUrl ?? '',
    },
    purposes,
    webpQuality: s.images?.webpQuality != null ? String(s.images.webpQuality) : '',
    reviewMaxPhotos: s.reviews?.maxPhotos != null ? String(s.reviews.maxPhotos) : '',
  }
}

const num = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v))

/** The draft as the API expects it; empty fields mean "built-in default". */
function draftToSettings(draft: Draft, view: StorageAdminView): StorageSettings {
  const out: StorageSettings = {}
  const connection: Partial<StorageConnection> = {}
  for (const key of CONNECTION_FIELDS) {
    const value = draft.connection[key].trim()
    if (value) connection[key] = value
  }
  if (Object.keys(connection).length) out.connection = connection
  const purposes: NonNullable<StorageSettings['purposes']> = {}
  for (const [name, p] of Object.entries(draft.purposes)) {
    const base = view.defaults.purposes[name]
    const rules: NonNullable<StorageSettings['purposes']>[string] = {}
    const maxMb = num(p.maxMb)
    if (maxMb !== undefined) rules.maxMb = maxMb
    if (base?.image && p.types && p.types.length && p.types.length < base.types.length) rules.types = [...p.types].sort()
    const dim = num(p.maxDimension)
    if (base?.image && dim !== undefined) rules.maxDimension = dim
    if (Object.keys(rules).length) purposes[name] = rules
  }
  if (Object.keys(purposes).length) out.purposes = purposes
  const quality = num(draft.webpQuality)
  if (quality !== undefined) out.images = { webpQuality: quality }
  const photos = num(draft.reviewMaxPhotos)
  if (photos !== undefined) out.reviews = { maxPhotos: photos }
  return out
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-[var(--fg-muted)]">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[var(--fg-subtle)]">{hint}</span>}
    </label>
  )
}

/** Enter or remove the storage keys. Write-only: the fields start empty and are cleared after saving. */
/** Whether the website may upload to the bucket (its CORS), with a button to set it. */
function CorsPanel({
  origins,
  status,
  onStatus,
}: {
  origins: string[]
  status: CorsStatus | null
  onStatus: (status: CorsStatus | null) => void
}) {
  const t = useTranslations('storageSettings')
  const [busy, setBusy] = useState<'check' | 'apply' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function check() {
    setBusy('check')
    setError(null)
    try {
      onStatus(await storageSettingsService.corsStatus())
    } catch (err) {
      setError(apiErrorMessage(err, t('cors.checkFailed')))
    } finally {
      setBusy(null)
    }
  }

  async function apply() {
    setBusy('apply')
    setError(null)
    try {
      const result = await storageSettingsService.applyCors()
      if (result.ok) {
        onStatus(result.cors ?? null)
        toast.success(t('cors.setDone'))
      } else {
        setError(corsReason(t, result))
      }
    } catch (err) {
      setError(apiErrorMessage(err, t('cors.setFailedPlain')))
    } finally {
      setBusy(null)
    }
  }

  const state = status?.state
  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--fg)]">
          <Globe className="h-4 w-4" aria-hidden="true" />
          {t('cors.title')}
        </h3>
        {state && (
          <span
            role="status"
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
              state === 'ok'
                ? 'bg-[var(--success-subtle)] text-[var(--success-text)]'
                : state === 'unknown'
                  ? 'bg-[var(--warning-subtle)] text-[var(--warning-text)]'
                  : 'bg-[var(--danger-subtle)] text-[var(--danger-text)]',
            )}
          >
            {state === 'ok' ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
            {t(`cors.state.${state}`)}
          </span>
        )}
      </div>
      <p className="text-[11px] text-[var(--fg-subtle)]">{t('cors.hint')}</p>
      <div className="text-xs text-[var(--fg-muted)]">
        <span>{t('cors.origins')}</span>{' '}
        {origins.length ? (
          <span dir="ltr" className="font-mono">{origins.join('، ')}</span>
        ) : (
          <span className="text-[var(--danger-text)]">{t('cors.noOrigins')}</span>
        )}
      </div>
      {state === 'incomplete' && status && status.missingOrigins.length > 0 && (
        <p className="text-xs text-[var(--danger-text)]">
          {t('cors.missing')} <span dir="ltr" className="font-mono">{status.missingOrigins.join('، ')}</span>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-[var(--danger-subtle)] p-2 text-xs text-[var(--danger-text)]">{error}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={busy === 'check'} disabled={!!busy} onClick={check}>
          {t('cors.check')}
        </Button>
        <Button size="sm" leftIcon={<Globe className="h-4 w-4" />} loading={busy === 'apply'} disabled={!!busy} onClick={apply}>
          {t('cors.apply')}
        </Button>
      </div>
    </div>
  )
}

type StorageT = ReturnType<typeof useTranslations<'storageSettings'>>

function corsReason(t: StorageT, result: CorsSetupResult): string {
  const reason = t.has(`cors.codes.${result.code}`)
    ? t(`cors.codes.${result.code}`)
    : t.has(`connection.codes.${result.code}`)
      ? t(`connection.codes.${result.code}`)
      : result.message || t('cors.setFailedPlain')
  return t('cors.setFailed', { reason })
}

function KeysForm({ view, onSaved }: { view: StorageAdminView; onSaved: (view: StorageAdminView) => void }) {
  const t = useTranslations('storageSettings')
  const [accessKey, setAccessKey] = useState('')
  const [secretKey, setSecretKey] = useState('')
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const k = view.keys
  const ready = accessKey.trim().length >= 8 && secretKey.trim().length >= 8

  async function save(force = false) {
    setBusy('save')
    setRefused(null)
    try {
      const next = await storageSettingsService.saveKeys(accessKey.trim(), secretKey.trim(), { force })
      setAccessKey('')
      setSecretKey('')
      onSaved(next)
      toast.success(t('keys.saved'))
    } catch (err) {
      const body = (err as { response?: { data?: { keys?: unknown; code?: unknown } } })?.response?.data
      if (body && body.keys) {
        const code = Array.isArray(body.code) ? String(body.code[0]) : String(body.code ?? '')
        const msg = Array.isArray(body.keys) ? String(body.keys[0]) : String(body.keys)
        setRefused(t.has(`connection.codes.${code}`) ? t(`connection.codes.${code}`) : msg)
      } else {
        toast.error(apiErrorMessage(err, t('keys.saveFailed')))
      }
    } finally {
      setBusy(null)
    }
  }

  async function clear() {
    if (!window.confirm(t('keys.removeConfirm'))) return
    setBusy('clear')
    try {
      onSaved(await storageSettingsService.clearKeys())
      toast.success(t('keys.removed'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('keys.saveFailed')))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--fg)]">{t('keys.title')}</h3>
        <span className="text-xs text-[var(--fg-muted)]">
          {k.source === 'panel'
            ? t('keys.fromPanel', { hint: k.accessKeyHint || '—' })
            : k.source === 'env'
              ? t('keys.fromEnv')
              : t('keys.none')}
        </span>
      </div>
      {k.panelKeysUnreadable && (
        <p role="alert" className="rounded-lg bg-[var(--danger-subtle)] p-2 text-xs text-[var(--danger-text)]">{t('keys.unreadable')}</p>
      )}
      <p className="text-[11px] text-[var(--fg-subtle)]">{t('keys.hint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('keys.access')}>
          <input
            type="password"
            className={inputClass}
            dir="ltr"
            autoComplete="new-password"
            spellCheck={false}
            value={accessKey}
            placeholder={k.source === 'panel' && k.accessKeyHint ? `••••${k.accessKeyHint}` : ''}
            onChange={(e) => setAccessKey(e.target.value)}
          />
        </Field>
        <Field label={t('keys.secret')}>
          <input
            type="password"
            className={inputClass}
            dir="ltr"
            autoComplete="new-password"
            spellCheck={false}
            value={secretKey}
            placeholder={k.source === 'panel' ? '••••••••' : ''}
            onChange={(e) => setSecretKey(e.target.value)}
          />
        </Field>
      </div>
      {refused && (
        <div role="alert" className="space-y-2 rounded-lg bg-[var(--danger-subtle)] p-3 text-xs text-[var(--danger-text)]">
          <p>{t('keys.refused', { reason: refused })}</p>
          <Button variant="secondary" size="sm" disabled={!!busy} onClick={() => save(true)}>
            {t('connection.saveAnyway')}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button leftIcon={<KeyRound className="h-4 w-4" />} loading={busy === 'save'} disabled={!!busy || !ready} onClick={() => save(false)}>
          {t('keys.save')}
        </Button>
        {k.panelKeysSaved && (
          <Button variant="secondary" loading={busy === 'clear'} disabled={!!busy} onClick={clear}>
            {t('keys.remove')}
          </Button>
        )}
      </div>
    </div>
  )
}

function KeyStatus({ label, set }: { label: string; set: boolean }) {
  const t = useTranslations('storageSettings')
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        set ? 'bg-[var(--success-subtle)] text-[var(--success-text)]' : 'bg-[var(--danger-subtle)] text-[var(--danger-text)]',
      )}
    >
      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
      {label}: {set ? t('keys.set') : t('keys.missing')}
    </span>
  )
}

export default function PlatformStoragePage() {
  const t = useTranslations('storageSettings')
  const dt = useDateTime()
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: STORAGE_SETTINGS_QUERY_KEY,
    queryFn: () => storageSettingsService.get(),
  })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<'save' | 'reset' | 'test' | null>(null)
  const [test, setTest] = useState<ConnectionTestResult | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const [cors, setCors] = useState<CorsStatus | null>(null)

  useEffect(() => {
    if (data) setDraft(toDraft(data))
  }, [data])

  const pristine = useMemo(() => (data ? JSON.stringify(toDraft(data)) : ''), [data])
  const dirty = !!draft && JSON.stringify(draft) !== pristine

  function applyView(view: StorageAdminView) {
    queryClient.setQueryData(STORAGE_SETTINGS_QUERY_KEY, view)
    resetUploadPoliciesCache()
    void queryClient.invalidateQueries({ queryKey: UPLOAD_POLICIES_QUERY_KEY })
    // A new bucket or new keys: the server set the bucket CORS (or says why not).
    const setup = view.corsSetup
    if (setup) {
      if (setup.cors) setCors(setup.cors)
      if (setup.ok && setup.code === 'ok') toast.success(t('cors.setDone'))
      else if (!setup.ok) toast.error(corsReason(t, setup), { duration: 8000 })
    }
  }

  async function save(force = false) {
    if (!draft || !data) return
    setBusy('save')
    setRefused(null)
    try {
      const view = await storageSettingsService.save(draftToSettings(draft, data), { reason, force })
      applyView(view)
      setReason('')
      toast.success(t('saved'))
    } catch (err) {
      const body = (err as { response?: { data?: { connection?: unknown } } })?.response?.data
      if (body && body.connection) {
        const msg = Array.isArray(body.connection) ? String(body.connection[0]) : String(body.connection)
        setRefused(msg)
      } else {
        toast.error(apiErrorMessage(err, t('saveFailed')))
      }
    } finally {
      setBusy(null)
    }
  }

  async function reset() {
    if (!window.confirm(t('resetConfirm'))) return
    setBusy('reset')
    try {
      applyView(await storageSettingsService.reset())
      toast.success(t('resetDone'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('saveFailed')))
    } finally {
      setBusy(null)
    }
  }

  async function runTest() {
    if (!draft) return
    setBusy('test')
    setTest(null)
    try {
      const conn: Partial<StorageConnection> = {}
      for (const key of ['endpointUrl', 'bucketName', 'region'] as const) {
        const v = draft.connection[key].trim()
        if (v) conn[key] = v
      }
      const result = await storageSettingsService.testConnection(Object.keys(conn).length ? conn : undefined)
      setTest(result)
      if (result.cors) setCors(result.cors)
    } catch (err) {
      setTest({ ok: false, code: 'error', message: apiErrorMessage(err, t('connection.testFailed')) })
    } finally {
      setBusy(null)
    }
  }

  const setConn = (key: (typeof CONNECTION_FIELDS)[number], value: string) =>
    setDraft((d) => (d ? { ...d, connection: { ...d.connection, [key]: value } } : d))
  const setPurpose = (name: string, patch: Partial<PurposeDraft>) =>
    setDraft((d) => (d ? { ...d, purposes: { ...d.purposes, [name]: { ...d.purposes[name], ...patch } } } : d))

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <>
            <Button variant="secondary" leftIcon={<RotateCcw className="h-4 w-4" />} loading={busy === 'reset'} disabled={!!busy || !data?.updatedAt} onClick={reset}>
              {t('reset')}
            </Button>
            <Button leftIcon={<Save className="h-4 w-4" />} loading={busy === 'save'} disabled={!!busy || !dirty} onClick={() => save(false)}>
              {t('save')}
            </Button>
          </>
        }
      />
      {isError && <ErrorBox message={t('loadFailed')} onRetry={() => refetch()} />}
      {isLoading && <p className="text-sm text-[var(--fg-muted)]">{t('loading')}</p>}

      {data && draft && (
        <div className="space-y-5">
          {refused && (
            <div role="alert" className="space-y-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-subtle)] p-4 text-sm text-[var(--danger-text)]">
              <p className="font-medium">{t('connection.refused')}</p>
              <p dir="ltr" className="text-xs">{refused}</p>
              <Button variant="secondary" size="sm" disabled={!!busy} onClick={() => save(true)}>
                {t('connection.saveAnyway')}
              </Button>
            </div>
          )}

          <Card className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--fg)]">{t('connection.title')}</h2>
                <p className="mt-1 max-w-2xl text-xs text-[var(--fg-muted)]">{t('connection.hint')}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <KeyStatus label={t('keys.access')} set={data.keys.accessKeySet} />
                <KeyStatus label={t('keys.secret')} set={data.keys.secretKeySet} />
              </div>
            </div>
            <KeysForm view={data} onSaved={applyView} />
            <div className="grid gap-3 sm:grid-cols-2">
              {CONNECTION_FIELDS.map((key) => (
                <Field key={key} label={t(`connection.${key}`)} hint={t('connection.inUse', { value: ltr(data.connection[key]) || '—' })}>
                  <input
                    className={inputClass}
                    dir="ltr"
                    value={draft.connection[key]}
                    placeholder={data.envConnection[key] || t('connection.none')}
                    onChange={(e) => setConn(key, e.target.value)}
                  />
                </Field>
              ))}
            </div>
            <p className="text-[11px] text-[var(--fg-subtle)]">{t('connection.warning')}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" leftIcon={<PlugZap className="h-4 w-4" />} loading={busy === 'test'} disabled={!!busy} onClick={runTest}>
                {t('connection.test')}
              </Button>
              {test && (
                <span role="status" className={cn('inline-flex items-center gap-1.5 text-sm', test.ok ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]')}>
                  {test.ok ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}
                  {test.ok ? t('connection.ok') : t.has(`connection.codes.${test.code}`) ? t(`connection.codes.${test.code}`) : test.message || t('connection.testFailed')}
                </span>
              )}
            </div>
            <CorsPanel origins={data.siteOrigins ?? []} status={cors} onStatus={setCors} />
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <h2 className="text-base font-semibold text-[var(--fg)]">{t('pictures.title')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('pictures.quality')} hint={t('pictures.qualityHint', { min: data.limits.quality[0], max: data.limits.quality[1] })}>
                <input
                  type="number"
                  inputMode="numeric"
                  min={data.limits.quality[0]}
                  max={data.limits.quality[1]}
                  className={inputClass}
                  dir="ltr"
                  value={draft.webpQuality}
                  placeholder={String(data.defaults.webpQuality)}
                  onChange={(e) => setDraft({ ...draft, webpQuality: e.target.value })}
                />
              </Field>
              <Field label={t('pictures.reviewPhotos')} hint={t('pictures.reviewPhotosHint', { max: data.limits.reviewPhotos })}>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={data.limits.reviewPhotos}
                  className={inputClass}
                  dir="ltr"
                  value={draft.reviewMaxPhotos}
                  placeholder={String(data.defaults.reviewMaxPhotos)}
                  onChange={(e) => setDraft({ ...draft, reviewMaxPhotos: e.target.value })}
                />
              </Field>
            </div>
          </Card>

          <Card className="space-y-3 p-4 sm:p-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--fg)]">{t('rules.title')}</h2>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">{t('rules.hint', { max: data.limits.maxMb })}</p>
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {Object.entries(data.defaults.purposes).map(([name, base]) => {
                const p = draft.purposes[name]
                const types = p.types ?? base.types
                return (
                  <li key={name} className="grid gap-3 py-3 sm:grid-cols-[1fr_7rem_7rem] sm:items-start" data-purpose={name}>
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium text-[var(--fg)]">{t.has(`purposes.${name}`) ? t(`purposes.${name}`) : name}</p>
                      {base.image ? (
                        <div className="flex flex-wrap gap-3" role="group" aria-label={t('rules.types')}>
                          {base.types.map((type) => (
                            <label key={type} className="inline-flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
                              <input
                                type="checkbox"
                                className="h-4 w-4 accent-[var(--accent)]"
                                checked={types.includes(type)}
                                disabled={types.length === 1 && types.includes(type)}
                                onChange={(e) =>
                                  setPurpose(name, {
                                    types: e.target.checked ? [...types, type] : types.filter((x) => x !== type),
                                  })
                                }
                              />
                              {TYPE_LABELS[type] ?? type}
                            </label>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--fg-subtle)]">{t('rules.fixedTypes')}</p>
                      )}
                      {!base.public && <p className="text-[11px] text-[var(--fg-subtle)]">{t('rules.private')}</p>}
                    </div>
                    <Field label={t('rules.maxMb')}>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={data.limits.maxMb}
                        className={inputClass}
                        dir="ltr"
                        aria-label={`${t('rules.maxMb')} — ${name}`}
                        value={p.maxMb}
                        placeholder={String(base.maxMb)}
                        onChange={(e) => setPurpose(name, { maxMb: e.target.value })}
                      />
                    </Field>
                    {base.image ? (
                      <Field label={t('rules.maxDimension')}>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={data.limits.dimension[0]}
                          max={data.limits.dimension[1]}
                          className={inputClass}
                          dir="ltr"
                          aria-label={`${t('rules.maxDimension')} — ${name}`}
                          value={p.maxDimension}
                          placeholder={String(base.maxDimension)}
                          onChange={(e) => setPurpose(name, { maxDimension: e.target.value })}
                        />
                      </Field>
                    ) : (
                      <span />
                    )}
                  </li>
                )
              })}
            </ul>
          </Card>

          <Card className="space-y-3 p-4 sm:p-5">
            <Field label={t('reason')} hint={t('reasonHint')}>
              <input className={inputClass} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            {data.updatedAt && <p className="text-[11px] text-[var(--fg-subtle)]">{t('updatedAt', { date: dt.format(data.updatedAt) })}</p>}
          </Card>
        </div>
      )}
    </div>
  )
}
