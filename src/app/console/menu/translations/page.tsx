'use client'

/**
 * Menu translations: every item, category, option group, option and tag of
 * the branch with its text in one language, editable in place. "Translate
 * with AI" fills the empty ones (or all) into the same table as a draft that
 * is reviewed here and only reaches the public menu when saved.
 */
import Link from 'next/link'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Languages, Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ErrorLine, Notice } from '@/components/menu/MenuScanButton'
import { useIsBranchReady, useSelectedBranch } from '@/hooks'
import { MENU_LANGUAGES } from '@/lib/menu-language'
import {
  scanError,
  translationService,
  type TranslationEntry,
  type TranslationKind,
  type TranslationRun,
  type TranslationSave,
} from '@/services/menu-scan.service'

const inputClass =
  'w-full rounded-lg border border-[var(--border-input)] bg-[var(--bg)] px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-border)]'

const KINDS: TranslationKind[] = ['category', 'item', 'group', 'option', 'tag']

type Edit = { name: string; description: string; ai?: boolean }
const keyOf = (e: { kind: string; id: string }) => `${e.kind}:${e.id}`

export default function MenuTranslationsPage() {
  return (
    <Suspense fallback={null}>
      <TranslationsEditor />
    </Suspense>
  )
}

function TranslationsEditor() {
  const t = useTranslations('menuScan.translations')
  const tScan = useTranslations('menuScan')
  const router = useRouter()
  const params = useSearchParams()
  const queryClient = useQueryClient()
  const branch = useSelectedBranch()
  const branchId = useIsBranchReady() ? branch?.id ?? '' : ''

  const fromUrl = params.get('language') ?? ''
  const fallback = MENU_LANGUAGES.find((l) => l !== branch?.language) ?? 'en'
  const language = (MENU_LANGUAGES as readonly string[]).includes(fromUrl) ? fromUrl : fallback
  const runId = params.get('run') ?? ''

  const table = useQuery({
    queryKey: ['menu-translations', branchId, language],
    queryFn: () => translationService.table(branchId, language),
    enabled: Boolean(branchId),
    refetchOnWindowFocus: false,
  })

  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [mergedRun, setMergedRun] = useState('')
  const [onlyEmpty, setOnlyEmpty] = useState(false)
  const [kind, setKind] = useState<'all' | TranslationKind>(
    () => KINDS.find((k) => k === params.get('kind')) ?? 'all',
  )
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const [saved, setSaved] = useState(false)

  const run = useQuery({
    queryKey: ['menu-translation-run', branchId, runId],
    queryFn: () => translationService.run(branchId, runId),
    enabled: Boolean(branchId && runId),
    refetchInterval: (q) => {
      const s = q.state.data?.status
      return s === 'queued' || s === 'working' ? 3000 : false
    },
  })
  const activeRun = run.data && run.data.language === language ? run.data : null

  // A ready AI draft fills the table once (unsaved, marked "AI").
  useEffect(() => {
    if (!activeRun || activeRun.status !== 'ready' || mergedRun === activeRun.id) return
    setEdits((current) => {
      const next = { ...current }
      for (const row of activeRun.draft ?? []) {
        if (row.name) next[keyOf(row)] = { name: row.name, description: row.description, ai: true }
      }
      return next
    })
    setMergedRun(activeRun.id)
  }, [activeRun, mergedRun])

  const entries = table.data?.entries ?? []
  const byKey = useMemo(() => new Map(entries.map((e) => [keyOf(e), e])), [entries])
  const changed = useMemo(
    () =>
      Object.entries(edits).filter(([key, edit]) => {
        const entry = byKey.get(key)
        return entry && (edit.name !== entry.translation.name || edit.description !== entry.translation.description)
      }),
    [edits, byKey],
  )

  const value = (e: TranslationEntry): Edit => edits[keyOf(e)] ?? { ...e.translation }
  const setValue = (e: TranslationEntry, patch: Partial<Edit>) =>
    setEdits((current) => ({ ...current, [keyOf(e)]: { ...value(e), ...patch, ai: false } }))

  const visible = entries.filter((e) => {
    if (kind !== 'all' && e.kind !== kind) return false
    if (onlyEmpty && value(e).name) return false
    const q = search.trim().toLowerCase()
    return !q || e.name.toLowerCase().includes(q) || value(e).name.toLowerCase().includes(q)
  })

  const switchLanguage = (code: string) => {
    if (code === language) return
    if (changed.length && !window.confirm(t('leaveUnsaved'))) return
    setEdits({})
    setMergedRun('')
    router.replace(`/console/menu/translations?language=${code}`)
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    const rows: TranslationSave[] = changed.map(([key, edit]) => {
      const entry = byKey.get(key)!
      return { kind: entry.kind, id: entry.id, name: edit.name, description: edit.description }
    })
    try {
      if (activeRun?.status === 'ready') {
        await translationService.apply(branchId, activeRun.id, rows)
        router.replace(`/console/menu/translations?language=${language}`)
      } else {
        await translationService.save(branchId, language, rows)
      }
      setEdits({})
      setSaved(true)
      await queryClient.invalidateQueries({ queryKey: ['menu-translations', branchId, language] })
      void queryClient.invalidateQueries({ queryKey: ['menu-translation-run', branchId] })
    } catch (err) {
      setError(scanError(err))
    } finally {
      setSaving(false)
    }
  }

  const discardAi = async () => {
    if (!activeRun) return
    try {
      await translationService.discard(branchId, activeRun.id)
    } catch {
      /* already closed */
    }
    setEdits((current) => Object.fromEntries(Object.entries(current).filter(([, e]) => !e.ai)))
    router.replace(`/console/menu/translations?language=${language}`)
  }

  if (!branchId || table.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin" aria-label={tScan('loading')} />
      </div>
    )
  }

  const languageName = (code: string) => t(`languages.${code}`)

  return (
    <div className="pb-28">
      <div className="mb-4 flex items-center gap-3">
        <Link href="/console/menu" className="rounded-lg p-2 hover:bg-[var(--bg-secondary)]" aria-label={tScan('backToMenu')}>
          <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
        </Link>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <Languages className="h-5 w-5" aria-hidden /> {t('title')}
          </h1>
          <p className="text-sm text-[var(--fg-muted)]">{t('subtitle')}</p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label={t('language')}>
        {MENU_LANGUAGES.map((code) => (
          <button
            key={code}
            type="button"
            role="tab"
            aria-selected={code === language}
            onClick={() => switchLanguage(code)}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              code === language
                ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                : 'border-[var(--border)] hover:bg-[var(--bg-secondary)]'
            }`}
          >
            {languageName(code)}
          </button>
        ))}
        {table.data && (
          <span className="ms-auto text-sm text-[var(--fg-muted)]">
            {t('progress', { done: table.data.translated, total: table.data.total })}
          </span>
        )}
      </div>

      {table.isError && <Notice tone="error">{t('loadError')}</Notice>}
      {branch?.language === language && <Notice tone="warn">{t('sameAsMenu', { language: languageName(language) })}</Notice>}

      <AiCard
        branchId={branchId}
        language={language}
        languageName={languageName(language)}
        run={activeRun}
        onStarted={(id) => router.replace(`/console/menu/translations?language=${language}&run=${id}`)}
        onDiscard={discardAi}
      />

      <div className="my-4 flex flex-wrap items-center gap-3">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as 'all' | TranslationKind)}
          className={`${inputClass} w-auto`}
          aria-label={t('kindFilter')}
        >
          <option value="all">{t('kinds.all')}</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>{t(`kinds.${k}`)}</option>
          ))}
        </select>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('search')}
          className={`${inputClass} max-w-xs`}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} />
          {t('onlyEmpty')}
        </label>
      </div>

      {entries.length === 0 ? (
        <Notice tone="info">{t('empty')}</Notice>
      ) : (
        <div className="space-y-6">
          {KINDS.filter((k) => visible.some((e) => e.kind === k)).map((k) => (
            <section key={k}>
              <h2 className="mb-2 text-sm font-semibold text-[var(--fg-muted)]">{t(`kinds.${k}`)}</h2>
              <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                {visible.filter((e) => e.kind === k).map((e) => {
                  const v = value(e)
                  const id = `tr-${e.kind}-${e.id}`
                  return (
                    <li key={keyOf(e)} className="grid gap-2 p-3 md:grid-cols-2">
                      <div className="min-w-0">
                        <label htmlFor={id} className="block font-medium">{e.name}</label>
                        {e.parent && <p className="text-xs text-[var(--fg-muted)]">{e.parent}</p>}
                        {e.description && <p className="mt-1 text-sm text-[var(--fg-muted)]">{e.description}</p>}
                      </div>
                      <div className="space-y-2" dir={language === 'en' ? 'ltr' : 'rtl'}>
                        <div className="flex items-center gap-2">
                          <input
                            id={id}
                            value={v.name}
                            onChange={(ev) => setValue(e, { name: ev.target.value })}
                            placeholder={t('namePlaceholder', { language: languageName(language) })}
                            className={inputClass}
                          />
                          {edits[keyOf(e)]?.ai && (
                            <span className="shrink-0 rounded bg-[var(--accent-subtle)] px-1.5 py-0.5 text-xs text-[var(--accent-text)]">
                              {t('aiBadge')}
                            </span>
                          )}
                        </div>
                        {(e.description || v.description) && (
                          <textarea
                            value={v.description}
                            onChange={(ev) => setValue(e, { description: ev.target.value })}
                            placeholder={t('descriptionPlaceholder')}
                            aria-label={t('descriptionLabel', { name: e.name })}
                            rows={2}
                            className={inputClass}
                          />
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          {error && <div className="w-full"><ErrorLine error={error} /></div>}
          <span className="text-sm text-[var(--fg-muted)]" aria-live="polite">
            {saved && !changed.length ? t('saved') : t('changes', { count: changed.length })}
          </span>
          <Button className="ms-auto" onClick={save} disabled={saving || !changed.length}>
            {saving ? t('saving') : activeRun?.status === 'ready' ? t('saveAi') : t('save')}
          </Button>
        </div>
      </div>
    </div>
  )
}

function AiCard({
  branchId,
  language,
  languageName,
  run,
  onStarted,
  onDiscard,
}: {
  branchId: string
  language: string
  languageName: string
  run: TranslationRun | null
  onStarted: (id: string) => void
  onDiscard: () => void
}) {
  const t = useTranslations('menuScan.translations')
  const tScan = useTranslations('menuScan')
  const [onlyMissing, setOnlyMissing] = useState(true)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const quote = useQuery({
    queryKey: ['menu-translation-quote', branchId, language, onlyMissing],
    queryFn: () => translationService.quote(branchId, language, onlyMissing),
    enabled: Boolean(branchId) && !run,
  })

  if (run && (run.status === 'queued' || run.status === 'working')) {
    return (
      <Notice tone="info">
        <span className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('aiWorking', { count: run.entriesCount })}
        </span>
      </Notice>
    )
  }
  if (run?.status === 'ready') {
    return (
      <Notice tone="info">
        <span className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-4 w-4" aria-hidden /> {t('aiReady')}
          <button type="button" onClick={onDiscard} className="ms-auto underline">{t('aiDiscard')}</button>
        </span>
      </Notice>
    )
  }

  const q = quote.data
  const start = async () => {
    setStarting(true)
    setError(null)
    try {
      const started = await translationService.start(branchId, language, onlyMissing)
      onStarted(started.id)
    } catch (err) {
      setError(scanError(err))
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] p-4">
      {run?.status === 'failed' && (
        <div className="mb-3">
          <Notice tone="error">
            {t('aiFailed')} {run.refunded && tScan('refunded')}
          </Notice>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-medium">
            <Sparkles className="h-4 w-4" aria-hidden /> {t('aiTitle', { language: languageName })}
          </p>
          <p className="text-sm text-[var(--fg-muted)]">
            {!q
              ? tScan('loading')
              : q.open
                ? (
                  <>
                    {t('aiOpen')}{' '}
                    <button type="button" className="underline" onClick={() => onStarted(q.open!.id)}>
                      {t('aiOpenLink')}
                    </button>
                  </>
                )
                : q.entries === 0
                  ? t('aiNothing')
                  : q.free
                    ? t('aiFree', { count: q.entries })
                    : q.price === null
                      ? t('aiNoPrice')
                      : t('aiPaid', { count: q.entries, amount: Number(q.amount).toLocaleString(), currency: q.currency })}
          </p>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
            {t('aiOnlyMissing')}
          </label>
        </div>
        <Button
          onClick={start}
          disabled={starting || !q || !q.canPay || q.entries === 0 || Boolean(q.open)}
        >
          {starting ? tScan('starting') : t('aiStart')}
        </Button>
      </div>
      {error && <div className="mt-3"><ErrorLine error={error} /></div>}
    </div>
  )
}
