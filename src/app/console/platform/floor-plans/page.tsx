'use client'

/**
 * Platform superuser: floor plan defaults for every business. Which fixed
 * things the editor's palette offers, and the table QR cards' template
 * (size, what is printed, the line under the QR per language), with a live
 * card to see the result.
 */
import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Card, Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { PageHeader, selectClass } from '@/components/superadmin/shared'
import { QrCard } from '@/components/floor-plan/QrSheet'
import { usePlatformFloorPlanDefaults, useSavePlatformFloorPlanDefaults } from '@/hooks/floor-plans'
import { apiErrorMessage } from '@/services/superadmin.service'
import {
  HINT_LANGUAGES, printHint, type CardSize, type FloorPlanDefaults, type HintLanguage,
} from '@/services/floor-plan-defaults.service'
import type { FixtureKind, TableQrCode } from '@/types/floor-plan'

const inputClass =
  'w-full rounded-lg border border-[var(--border-input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]'

export default function PlatformFloorPlanDefaultsPage() {
  const t = useTranslations('superadmin.floorPlanDefaults')
  const tPlan = useTranslations('console.floorPlan')
  const locale = useLocale()
  const query = usePlatformFloorPlanDefaults()
  const save = useSavePlatformFloorPlanDefaults()
  const [draft, setDraft] = useState<FloorPlanDefaults | null>(null)

  // A fresh copy whenever the server's value changes (first load, after saving).
  useEffect(() => {
    if (query.data) setDraft({ fixture_kinds: [...query.data.fixture_kinds], print: structuredClone(query.data.print) })
  }, [query.data])

  if (query.isError) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
        <Card padding="md" className="flex items-center gap-3">
          <p className="text-sm text-[var(--fg-muted)]">{t('failed')}</p>
          <Button size="sm" variant="secondary" onClick={() => query.refetch()}>{t('retry')}</Button>
        </Card>
      </div>
    )
  }
  if (!query.data || !draft) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    )
  }

  const { choices, limits, built_in: builtIn } = query.data
  const kinds = new Set(draft.fixture_kinds)
  const setKinds = (next: FixtureKind[]) =>
    setDraft({ ...draft, fixture_kinds: choices.fixture_kinds.filter((k) => next.includes(k)) })
  const toggle = (kind: FixtureKind) => setKinds(kinds.has(kind) ? draft.fixture_kinds.filter((k) => k !== kind) : [...draft.fixture_kinds, kind])
  const setPrint = (patch: Partial<FloorPlanDefaults['print']>) => setDraft({ ...draft, print: { ...draft.print, ...patch } })
  const setHint = (lang: HintLanguage, text: string) => setPrint({ hint: { ...draft.print.hint, [lang]: text } })
  const tooLong = HINT_LANGUAGES.some((l) => draft.print.hint[l].trim().length > limits.hint)
  const valid = draft.fixture_kinds.length > 0 && !tooLong
  const changed = JSON.stringify(draft) !== JSON.stringify({ fixture_kinds: query.data.fixture_kinds, print: query.data.print })

  const sample: TableQrCode = {
    table_id: 'sample', code: 'T-12', name: t('sampleName'), kind: 'table', seats: 4,
    floor_id: '', floor_name: tPlan('groundFloor'), area_name: t('sampleArea'),
    qr: { code: 'sample', url: 'https://samoon.app/qr/sample' },
  }

  const submit = () => {
    if (!valid) return
    save.mutate(draft, {
      onSuccess: () => toast.success(t('saved')),
      onError: (err) => toast.error(apiErrorMessage(err, t('saveFailed'))),
    })
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" disabled={save.isPending}
              onClick={() => setDraft({ fixture_kinds: [...builtIn.fixture_kinds], print: structuredClone(builtIn.print) })}>
              {t('builtIn')}
            </Button>
            <Button size="sm" loading={save.isPending} disabled={!valid || !changed} onClick={submit}>{t('save')}</Button>
          </div>
        }
      />

      <Card padding="md">
        <fieldset>
          <legend className="text-sm font-semibold text-[var(--fg)]">{t('fixturesTitle')}</legend>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">{t('fixturesHint')}</p>
          <Button size="sm" variant="secondary" className="mt-3" disabled={kinds.size === choices.fixture_kinds.length}
            onClick={() => setKinds([...choices.fixture_kinds])}>
            {t('all')}
          </Button>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {choices.fixture_kinds.map((kind) => (
              <label key={kind} className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--fg)] hover:bg-[var(--card-hover)]">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={kinds.has(kind)}
                  disabled={kinds.has(kind) && kinds.size === 1} onChange={() => toggle(kind)} />
                {tPlan(`fixtures.${kind}`)}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--fg-muted)]" aria-live="polite">
            {t('fixturesCount', { count: kinds.size, total: choices.fixture_kinds.length })}
          </p>
        </fieldset>
      </Card>

      <Card padding="md">
        <h2 className="text-sm font-semibold text-[var(--fg)]">{t('printTitle')}</h2>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">{t('printHint')}</p>
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4">
            <label className="flex max-w-xs flex-col gap-1.5 text-sm">
              <span className="font-medium text-[var(--fg)]">{t('size')}</span>
              <select className={selectClass} value={draft.print.size} onChange={(e) => setPrint({ size: e.target.value as CardSize })}>
                {choices.card_sizes.map((s) => <option key={s} value={s}>{tPlan(`print.sizes.${s}`)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
              <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={draft.print.show_branch}
                onChange={(e) => setPrint({ show_branch: e.target.checked })} />
              {t('showBranch')}
            </label>
            <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
              <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={draft.print.show_details}
                onChange={(e) => setPrint({ show_details: e.target.checked })} />
              {t('showDetails')}
            </label>
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-[var(--fg)]">{t('hintTitle')}</legend>
              <p className="text-xs text-[var(--fg-muted)]">{t('hintHelp')}</p>
              {HINT_LANGUAGES.map((lang) => {
                const length = draft.print.hint[lang].trim().length
                return (
                  <div key={lang} className="space-y-1 text-sm">
                    <label className="block space-y-1">
                      <span className="text-[var(--fg-secondary)]">{t(`languages.${lang}`)}</span>
                      <input
                        className={inputClass} value={draft.print.hint[lang]} dir={lang === 'en' ? 'ltr' : 'rtl'}
                        maxLength={limits.hint + 20} placeholder={t('hintPlaceholder')}
                        aria-invalid={length > limits.hint} aria-describedby={`hint-count-${lang}`}
                        onChange={(e) => setHint(lang, e.target.value)}
                      />
                    </label>
                    <p id={`hint-count-${lang}`} className={`text-xs ${length > limits.hint ? 'text-[var(--danger)]' : 'text-[var(--fg-muted)]'}`}>
                      {t('chars', { count: length, max: limits.hint })}
                    </p>
                  </div>
                )
              })}
            </fieldset>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--fg)]">{t('preview')}</p>
            <div className="rounded-xl bg-neutral-100 p-3" data-testid="card-preview">
              <QrCard
                row={sample} size="small" branchName={t('sampleBranch')}
                hint={printHint(draft.print, locale) || tPlan('print.scanHint')}
                showBranch={draft.print.show_branch} showDetails={draft.print.show_details}
                qrLabel={t('previewQr')}
              />
            </div>
            <p className="text-xs text-[var(--fg-muted)]">{t('previewNote', { size: tPlan(`print.sizes.${draft.print.size}`) })}</p>
          </div>
        </div>
      </Card>
    </div>
  )
}
