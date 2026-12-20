'use client'

/**
 * Platform superusers — AI for menu scans: the providers the platform calls
 * (with the countries each may serve), and scan prices and allowances.
 * API keys are write-only: only their last 4 characters are ever shown.
 */
import { useCallback, useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { Badge, Card } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { CountryMultiSelect } from '@/components/address/CountrySelect'
import { ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import { Notice } from '@/components/menu/MenuScanButton'
import {
  platformScanService,
  scanError,
  type AIProvider,
  type AIProviderInput,
  type ProviderTest,
  type ScanSettings,
  SCAN_SOURCES,
  type ScanSource,
} from '@/services/menu-scan.service'

export default function PlatformAiPage() {
  const t = useTranslations('menuScan.platform')
  const countryNames = useCountryNames()
  const [providers, setProviders] = useState<AIProvider[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<AIProvider | 'new' | null>(null)

  const load = useCallback(() => {
    setFailed(false)
    platformScanService.providers().then((r) => setProviders(r.results)).catch(() => setFailed(true))
  }, [])
  useEffect(load, [load])

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('aiTitle')}
        subtitle={t('aiSubtitle')}
        actions={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>{t('addProvider')}</Button>}
      />
      {failed && <ErrorBox message={t('loadError')} onRetry={load} />}
      <Notice tone="info">{t('countriesNote')}</Notice>
      {providers && providers.length === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('noProviders')}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {providers?.map((p) => (
          <Card key={p.id} padding="sm" hover className="cursor-pointer" onClick={() => setEditing(p)}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">{p.name}</p>
                <p className="truncate text-xs text-[var(--fg-muted)]" dir="ltr">{p.kind} · {p.model}</p>
              </div>
              <Badge variant="secondary">{t('readsBadge')}</Badge>
              {p.canTranscribe && <Badge variant="secondary">{t('voiceBadge')}</Badge>}
              <Badge variant={p.isActive ? 'success' : 'secondary'}>{p.isActive ? t('active') : t('inactive')}</Badge>
            </div>
            <p className="mt-2 text-sm">{t('countries')}: {countryNames(p.countries)}</p>
            <p className="text-xs text-[var(--fg-muted)]">
              {t('priority')}: {p.priority} · {t('key')}: {p.hasApiKey ? `••••${p.apiKeyHint}` : t('noKey')}
            </p>
          </Card>
        ))}
      </div>
      <SettingsCard />
      {editing && (
        <ProviderDialog
          provider={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            load()
          }}
        />
      )}
    </div>
  )
}

/** "Iran, Türkiye" in the viewer's language; "*" = every country. */
function useCountryNames() {
  const locale = useLocale()
  const t = useTranslations('menuScan.platform')
  return (codes: readonly string[]) => {
    if (codes.includes('*')) return t('allCountriesOption')
    if (!codes.length) return '—'
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames([locale], { type: 'region' })
    } catch {
      names = null
    }
    return codes.map((c) => names?.of(c.toUpperCase()) ?? c).join(locale.startsWith('en') ? ', ' : '، ')
  }
}

function ProviderDialog({ provider, onClose, onSaved }: { provider: AIProvider | null; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('menuScan.platform')
  const [form, setForm] = useState({
    name: provider?.name ?? '',
    kind: provider?.kind ?? 'anthropic',
    model: provider?.model ?? '',
    baseUrl: provider?.baseUrl ?? '',
    countries: (provider?.countries ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean),
    priority: String(provider?.priority ?? 100),
    isActive: provider?.isActive ?? true,
    timeoutSeconds: String(provider?.timeoutSeconds ?? 180),
    options: JSON.stringify(provider?.options ?? {}),
    apiKey: '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [test, setTest] = useState<ProviderTest | 'running' | null>(null)
  const runTest = async () => {
    if (!provider) return
    setTest('running')
    try {
      setTest(await platformScanService.testProvider(provider.id))
    } catch (e) {
      setTest({ ok: false, code: 'request', message: scanError(e).detail })
    }
  }
  const set = (k: keyof typeof form, v: string | boolean | string[]) => setForm((f) => ({ ...f, [k]: v }))
  const allCountries = form.countries.includes('*')
  // GapGPT is an Iranian service: a new one starts serving Iran (editable).
  const setKind = (kind: AIProvider['kind']) =>
    setForm((f) => ({ ...f, kind, countries: !provider && kind === 'gapgpt' && f.countries.length === 0 ? ['IR'] : f.countries }))

  const submit = async () => {
    setError('')
    let options: Record<string, unknown>
    try {
      options = JSON.parse(form.options || '{}')
    } catch {
      setError(t('badOptions'))
      return
    }
    const body: AIProviderInput = {
      name: form.name,
      kind: form.kind as AIProvider['kind'],
      model: form.model,
      baseUrl: form.baseUrl,
      countries: form.countries,
      priority: Number(form.priority),
      isActive: form.isActive,
      timeoutSeconds: Number(form.timeoutSeconds),
      options,
    }
    if (form.apiKey) body.apiKey = form.apiKey
    setBusy(true)
    try {
      if (provider) await platformScanService.updateProvider(provider.id, body)
      else await platformScanService.createProvider(body)
      onSaved()
    } catch (e) {
      const data = (e as { response?: { data?: Record<string, unknown> } }).response?.data
      setError(data ? Object.entries(data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v[0] : v}`).join(' · ') : scanError(e).detail)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={provider ? provider.name : t('addProvider')} size="lg">
      <div className="space-y-3">
        <Input label={t('name')} value={form.name} onChange={(e) => set('name', e.target.value)} />
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{t('kind')}</span>
          <select className={selectClass} value={form.kind} onChange={(e) => setKind(e.target.value as AIProvider['kind'])}>
            <option value="anthropic">Anthropic (Claude)</option>
            <option value="openai_compatible">{t('openaiCompatible')}</option>
            <option value="gapgpt">{t('gapgpt')}</option>
          </select>
        </label>
        <Input
          label={t('model')}
          value={form.model}
          dir="ltr"
          placeholder={form.kind === 'gapgpt' ? 'gpt-4o' : 'claude-opus-5-5'}
          onChange={(e) => set('model', e.target.value)}
        />
        {form.kind === 'openai_compatible' && (
          <Input label={t('baseUrl')} value={form.baseUrl} dir="ltr" placeholder="https://api.example.com/v1" onChange={(e) => set('baseUrl', e.target.value)} />
        )}
        {form.kind === 'gapgpt' && (
          <>
            <Input label={t('baseUrlOptional')} value={form.baseUrl} dir="ltr" placeholder="https://api.gapgpt.ir/v1" onChange={(e) => set('baseUrl', e.target.value)} />
            <Notice tone="info">{t('gapgptHint')}</Notice>
          </>
        )}
        <Input
          label={provider?.hasApiKey ? t('apiKeyReplace', { hint: provider.apiKeyHint }) : t('apiKey')}
          type="password"
          autoComplete="off"
          dir="ltr"
          value={form.apiKey}
          onChange={(e) => set('apiKey', e.target.value)}
        />
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-[var(--fg)]">{t('countriesInput')}</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allCountries} onChange={(e) => set('countries', e.target.checked ? ['*'] : [])} />
            {t('allCountriesOption')}
          </label>
          {!allCountries && (
            <CountryMultiSelect
              value={form.countries}
              onChange={(codes) => set('countries', codes)}
              emptyLabel={t('noCountriesYet')}
              aria-label={t('countriesInput')}
            />
          )}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Input label={t('priority')} inputMode="numeric" value={form.priority} onChange={(e) => set('priority', e.target.value)} />
          <Input label={t('timeout')} inputMode="numeric" value={form.timeoutSeconds} onChange={(e) => set('timeoutSeconds', e.target.value)} />
        </div>
        <Input label={t('options')} value={form.options} dir="ltr" onChange={(e) => set('options', e.target.value)} />
        <p className="text-xs text-[var(--fg-muted)]">{t('optionsHint')}</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} />
          {t('active')}
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        {provider && (
          <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
            <Button variant="secondary" size="sm" onClick={runTest} disabled={test === 'running'}>
              {test === 'running' ? t('testing') : t('test')}
            </Button>
            {test && test !== 'running' && (
              test.ok ? (
                <Notice tone="info">
                  {t('testOk', { text: String(test.answer?.text ?? ''), seconds: String(test.seconds ?? '') })}
                </Notice>
              ) : (
                <Notice tone="error">
                  {t('testFailed', { code: test.code ?? '' })}
                  <span className="mt-1 block break-words text-xs" dir="ltr">{test.message}</span>
                </Notice>
              )
            )}
          </div>
        )}
        <div className="flex justify-between gap-2 pt-2">
          {provider ? (
            <Button
              variant="ghost"
              onClick={async () => {
                if (!window.confirm(t('deleteConfirm'))) return
                await platformScanService.deleteProvider(provider.id)
                onSaved()
              }}
            >
              {t('delete')}
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>{t('cancel')}</Button>
            <Button onClick={submit} disabled={busy}>{t('save')}</Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

const ALL_SOURCES_ON = Object.fromEntries(SCAN_SOURCES.map((x) => [x, true])) as Record<ScanSource, boolean>

function SettingsCard() {
  const t = useTranslations('menuScan.platform')
  const tScan = useTranslations('menuScan')
  const [s, setS] = useState<ScanSettings | null>(null)
  const [prices, setPrices] = useState('')
  const [translatePrices, setTranslatePrices] = useState('')
  const [minutePrices, setMinutePrices] = useState('')
  const [blocked, setBlocked] = useState('')
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)

  useEffect(() => {
    platformScanService.settings().then((data) => {
      setS(data)
      setPrices(pricesText(data.price_per_image))
      setTranslatePrices(pricesText(data.translate_price ?? {}))
      setMinutePrices(pricesText(data.price_per_minute ?? {}))
      setBlocked(Array.isArray(data.blocked_domains) ? data.blocked_domains.join(', ') : data.blocked_domains ?? '')
    }).catch(() => undefined)
  }, [])
  if (!s) return null
  const num = (k: keyof ScanSettings) => (
    <Input label={t(`settings.${k}`)} inputMode="numeric" value={String(s[k])} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
  )

  return (
    <Card padding="sm">
      <h2 className="mb-3 font-semibold">{t('settingsTitle')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {num('free_images')}
        {num('daily_failures')}
        {num('max_open')}
        {num('max_pages')}
      </div>
      <div className="mt-3">
        <Input label={t('settings.price_per_image')} value={prices} dir="ltr" placeholder="IRT=50000, AED=5" onChange={(e) => setPrices(e.target.value)} />
      </div>
      <h3 className="mb-2 mt-4 text-sm font-semibold">{t('sourcesTitle')}</h3>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {SCAN_SOURCES.map((source) => (
          <label key={source} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={s.sources?.[source] ?? true}
              onChange={(e) => setS({ ...s, sources: { ...(s.sources ?? ALL_SOURCES_ON), [source]: e.target.checked } })}
            />
            {tScan(`sources.${source}`)}
          </label>
        ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={s.pictures ?? true} onChange={(e) => setS({ ...s, pictures: e.target.checked })} />
          {t('settings.pictures')}
        </label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {num('max_minutes')}
        <Input
          label={t('settings.price_per_minute')}
          value={minutePrices}
          dir="ltr"
          placeholder="IRT=30000, AED=3"
          onChange={(e) => setMinutePrices(e.target.value)}
        />
      </div>
      <p className="mt-1 text-xs text-[var(--fg-muted)]">{t('settings.voiceHint')}</p>
      <div className="mt-3">
        <label className="block text-sm">
          <span>{t('settings.blocked_domains')}</span>
          <textarea
            value={blocked}
            onChange={(e) => setBlocked(e.target.value)}
            rows={3}
            dir="ltr"
            className="mt-1 w-full rounded-lg border border-[var(--border-input)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
        </label>
        <p className="text-xs text-[var(--fg-muted)]">{t('settings.blockedHint')}</p>
      </div>
      <h3 className="mb-2 mt-4 text-sm font-semibold">{t('translateTitle')}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {num('translate_free_runs')}
        <Input
          label={t('settings.translate_price')}
          value={translatePrices}
          dir="ltr"
          placeholder="IRT=100000, AED=10"
          onChange={(e) => setTranslatePrices(e.target.value)}
        />
      </div>
      <div className="mt-3 space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
          {t('settings.enabled')}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={s.owners_see_history} onChange={(e) => setS({ ...s, owners_see_history: e.target.checked })} />
          {t('settings.owners_see_history')}
        </label>
        <p className="text-xs text-[var(--fg-muted)]">{t('settings.overridesHint', { count: Object.keys(s.history_overrides).length })}</p>
      </div>
      {message && <div className="mt-3"><Notice tone={message.tone}>{message.text}</Notice></div>}
      <Button
        className="mt-3"
        onClick={async () => {
          setMessage(null)
          try {
            setS(await platformScanService.saveSettings({
              ...s,
              price_per_image: parsePrices(prices),
              translate_price: parsePrices(translatePrices),
              price_per_minute: parsePrices(minutePrices),
              blocked_domains: blocked,
            }))
            setMessage({ tone: 'info', text: t('saved') })
          } catch (e) {
            const data = (e as { response?: { data?: Record<string, unknown> } }).response?.data
            setMessage({ tone: 'error', text: data ? Object.values(data).flat().join(' · ') : t('loadError') })
          }
        }}
      >
        {t('save')}
      </Button>
    </Card>
  )
}

const pricesText = (prices: Record<string, string>) =>
  Object.entries(prices).map(([c, v]) => `${c}=${v}`).join(', ')

/** "IRT=50000, AED=5" → { IRT: "50000", AED: "5" } */
function parsePrices(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of text.split(',')) {
    const [code, value] = part.split('=').map((x) => x?.trim())
    if (code && value) out[code.toUpperCase()] = value
  }
  return out
}
