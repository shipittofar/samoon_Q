'use client'

/**
 * Platform superuser: the suggested special requests guests see on the
 * reservation page. Each suggestion has its text in Persian, English and
 * Arabic, can be switched off, and is moved up or down. Later the list will
 * be ordered per guest and grow by itself; for now everybody sees this list.
 */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Card, Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { apiErrorMessage } from '@/services/superadmin.service'
import {
  REQUEST_PRESET_LANGS,
  REQUEST_PRESETS_QUERY_KEY,
  reservationRequestsService,
  type RequestPreset,
} from '@/services/reservation-requests.service'
import { cn } from '@/utils'

const LANG_DIR = { fa: 'rtl', ar: 'rtl', en: 'ltr' } as const

export function RequestPresetsEditor() {
  const t = useTranslations('console.requestPresets')
  const queryClient = useQueryClient()
  const [presets, setPresets] = useState<RequestPreset[] | null>(null)
  const [customized, setCustomized] = useState(false)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  const apply = (data: { presets: RequestPreset[]; customized: boolean }) => {
    setPresets(data.presets)
    setCustomized(data.customized)
    setDirty(false)
    queryClient.setQueryData(REQUEST_PRESETS_QUERY_KEY, data)
  }
  const load = () => {
    setFailed(false)
    reservationRequestsService.get().then(apply).catch(() => setFailed(true))
  }
  useEffect(load, [])

  const edit = (next: RequestPreset[]) => {
    setPresets(next)
    setDirty(true)
  }
  const update = (i: number, patch: Partial<RequestPreset>) =>
    presets && edit(presets.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  const move = (i: number, by: number) => {
    if (!presets) return
    const next = [...presets]
    const [row] = next.splice(i, 1)
    next.splice(i + by, 0, row)
    edit(next)
  }
  const add = () =>
    presets && edit([...presets, { id: `preset-${Date.now().toString(36)}`, text: {}, enabled: true, tags: [] }])

  const save = async () => {
    if (!presets) return
    setSaving(true)
    try {
      apply(await reservationRequestsService.save(presets.filter((p) => Object.values(p.text).some((v) => v?.trim()))))
      toast.success(t('saved'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('failed')))
    } finally {
      setSaving(false)
    }
  }
  const reset = async () => {
    if (!window.confirm(t('resetConfirm'))) return
    setSaving(true)
    try {
      apply(await reservationRequestsService.reset())
      toast.success(t('saved'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('failed')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card padding="md" className="space-y-4" data-testid="request-presets-editor">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--fg)]">{t('title')}</h2>
          <p className="mt-1 max-w-2xl text-xs text-[var(--fg-muted)]">{t('subtitle')}</p>
        </div>
        {customized && (
          <Button size="sm" variant="ghost" onClick={reset} disabled={saving} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
            {t('reset')}
          </Button>
        )}
      </div>

      {failed ? (
        <div className="flex items-center gap-3">
          <p className="text-sm text-[var(--fg-muted)]">{t('failed')}</p>
          <Button size="sm" variant="secondary" onClick={load}>{t('retry')}</Button>
        </div>
      ) : !presets ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : (
        <>
          <ul className="space-y-2">
            {presets.map((preset, i) => (
              <li
                key={preset.id}
                className={cn('rounded-xl border border-[var(--border)] p-3', !preset.enabled && 'opacity-60')}
              >
                <div className="grid gap-2 md:grid-cols-3">
                  {REQUEST_PRESET_LANGS.map((lang) => (
                    <label key={lang} className="block">
                      <span className="mb-1 block text-[11px] text-[var(--fg-muted)]">{t(`langs.${lang}`)}</span>
                      <input
                        dir={LANG_DIR[lang]}
                        value={preset.text[lang] ?? ''}
                        maxLength={120}
                        onChange={(e) => update(i, { text: { ...preset.text, [lang]: e.target.value } })}
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-[var(--fg)]">
                    <input type="checkbox" checked={preset.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />
                    {t('shown')}
                  </label>
                  <div className="flex items-center gap-1">
                    <button type="button" className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--card-hover)] disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('up')} title={t('up')}>
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--card-hover)] disabled:opacity-30" disabled={i === presets.length - 1} onClick={() => move(i, 1)} aria-label={t('down')} title={t('down')}>
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--danger-text)] hover:bg-[var(--card-hover)]" onClick={() => edit(presets.filter((_, j) => j !== i))} aria-label={t('remove')} title={t('remove')}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="secondary" onClick={add} disabled={presets.length >= 40} leftIcon={<Plus className="h-3.5 w-3.5" />}>
              {t('add')}
            </Button>
            <Button onClick={save} loading={saving} disabled={!dirty}>{t('save')}</Button>
          </div>
        </>
      )}
    </Card>
  )
}
