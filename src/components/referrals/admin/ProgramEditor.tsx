'use client'

/**
 * Superuser: edit a referral program's rules (default, campaign or personal).
 * Every save needs no reason but may carry one; the server logs the change
 * and keeps old referrals on the rules they joined with.
 */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { History, Trash2 } from 'lucide-react'
import { Ltr } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { DateTimeField } from '@/components/ui/DateField'
import { Modal } from '@/components/ui/Modal'
import { selectClass } from '@/components/superadmin/shared'
import { apiErrorMessage } from '@/services/superadmin.service'
import { referralService, type ProgramChange, type ProgramInput, type ReferralProgram } from '@/services/referral.service'
import { branchTimeZone, wallClockIn } from '@/lib/datetime'
import { useDateTime } from '@/i18n/hooks'
import { useCurrencyStore } from '@/stores/currency'

const ZONE = branchTimeZone(undefined)
const pad = (n: number) => String(n).padStart(2, '0')

/** ISO moment → `YYYY-MM-DDTHH:MM` on the platform's clock. */
export function isoToWall(iso: string | null): string {
  if (!iso) return ''
  const wall = wallClockIn(ZONE, new Date(iso))
  return `${wall.date}T${pad(Math.floor(wall.minutes / 60))}:${pad(wall.minutes % 60)}`
}

/** `YYYY-MM-DDTHH:MM` on the platform's clock → ISO moment (UTC). */
export function wallToIso(value: string): string | null {
  if (!value) return null
  const guess = Date.parse(`${value}:00Z`)
  if (Number.isNaN(guess)) return null
  const shown = Date.parse(`${isoToWall(new Date(guess).toISOString())}:00Z`)
  return new Date(guess - (shown - guess)).toISOString()
}

type Draft = Omit<ProgramInput, 'startsAt' | 'endsAt'> & { startsAt: string; endsAt: string }

const toDraft = (p: Partial<ReferralProgram>): Draft => ({
  name: p.name ?? '',
  active: p.active ?? true,
  currency: p.currency ?? 'IRT',
  referrerReward: p.referrerReward ?? '0',
  refereeReward: p.refereeReward ?? '0',
  minOrderAmount: p.minOrderAmount ?? '0',
  countAppointments: p.countAppointments ?? true,
  qualifyDays: p.qualifyDays ?? 30,
  holdDays: p.holdDays ?? 7,
  attributionDays: p.attributionDays ?? 30,
  claimDays: p.claimDays ?? 7,
  maxPerReferrerMonth: p.maxPerReferrerMonth ?? null,
  maxPerReferrerTotal: p.maxPerReferrerTotal ?? null,
  budget: p.budget ?? null,
  maxSignupsPerIpDay: p.maxSignupsPerIpDay ?? 3,
  reviewFlagged: p.reviewFlagged ?? true,
  terms: p.terms ?? {},
  startsAt: isoToWall(p.startsAt ?? null),
  endsAt: isoToWall(p.endsAt ?? null),
  isPersonal: p.isPersonal ?? false,
})

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] p-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--accent)]" />
      <span>
        <span className="block text-sm font-medium text-[var(--fg)]">{label}</span>
        {hint && <span className="block text-xs text-[var(--fg-muted)]">{hint}</span>}
      </span>
    </label>
  )
}

function HistoryModal({ program, onClose }: { program: ReferralProgram; onClose: () => void }) {
  const t = useTranslations('referrals.admin')
  const dt = useDateTime()
  const [rows, setRows] = useState<ProgramChange[] | null>(null)
  useEffect(() => {
    referralService.admin.history(program.id).then(setRows).catch(() => setRows([]))
  }, [program.id])
  const changed = (c: ProgramChange) => {
    if (!c.before || !c.after) return []
    return (Object.keys(c.after) as (keyof ReferralProgram)[]).filter(
      (k) => JSON.stringify(c.before?.[k]) !== JSON.stringify(c.after?.[k]),
    )
  }
  return (
    <Modal open onClose={onClose} title={t('historyTitle', { name: program.name })} size="xl" zIndex={60}>
      {!rows ? null : rows.length === 0 ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('historyEmpty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] text-sm">
          {rows.map((c) => (
            <li key={c.id} className="py-3">
              <p className="text-xs text-[var(--fg-muted)]">
                {dt.format(c.at)} · {c.by?.name || (c.by?.email ? <Ltr>{c.by.email}</Ltr> : '—')}
                {c.reason ? ` · ${c.reason}` : ''}
              </p>
              {!c.before ? (
                <p className="text-[var(--fg)]">{t('historyCreated')}</p>
              ) : !c.after ? (
                <p className="text-[var(--fg)]">{t('historyDeleted')}</p>
              ) : (
                <ul className="mt-1 space-y-0.5">
                  {changed(c).map((k) => (
                    <li key={k} className="text-[var(--fg)]">
                      {t.has(`field.${k}`) ? t(`field.${k}`) : k}:{' '}
                      <bdi dir="ltr" className="text-[var(--fg-muted)] line-through">{String(c.before?.[k] ?? '—')}</bdi>{' '}
                      <span className="flip-rtl" aria-hidden="true">→</span>{' '}
                      <bdi dir="ltr">{String(c.after?.[k] ?? '—')}</bdi>
                    </li>
                  ))}
                  {changed(c).length === 0 && <li className="text-[var(--fg-muted)]">{t('historyNoChange')}</li>}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

export function ProgramEditor({
  program,
  personal = false,
  onSaved,
  onClose,
}: {
  program: ReferralProgram | null
  personal?: boolean
  onSaved: (p: ReferralProgram | null) => void
  onClose: () => void
}) {
  const t = useTranslations('referrals.admin')
  const table = useCurrencyStore((s) => s.table)
  const currencies = Object.values(table).filter((c) => c.enabled).map((c) => c.code)
  const [draft, setDraft] = useState<Draft>(() => toDraft(program ?? { isPersonal: personal, active: true }))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState(false)
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const num = (key: keyof Draft, optional = false) => ({
    type: 'number' as const,
    dir: 'ltr' as const,
    min: 0,
    value: draft[key] === null || draft[key] === undefined ? '' : String(draft[key]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      set(key, (e.target.value === '' && optional ? null : e.target.value) as Draft[typeof key]),
  })
  const isDefault = program?.isDefault ?? false

  const save = async () => {
    setBusy(true)
    const { startsAt, endsAt, isPersonal, ...rest } = draft
    const body: ProgramInput = {
      ...rest,
      startsAt: isDefault ? null : wallToIso(startsAt),
      endsAt: isDefault ? null : wallToIso(endsAt),
      reason,
      ...(program ? {} : { isPersonal }),
    }
    try {
      const saved = program
        ? await referralService.admin.updateProgram(program.id, body)
        : await referralService.admin.createProgram(body)
      toast.success(t('saved'))
      onSaved(saved)
    } catch (err) {
      toast.error(apiErrorMessage(err, t('saveFailed')))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!program || !window.confirm(t('deleteConfirm', { name: program.name }))) return
    try {
      await referralService.admin.deleteProgram(program.id)
      toast.success(t('deleted'))
      onSaved(null)
    } catch (err) {
      toast.error(apiErrorMessage(err, t('saveFailed')))
    }
  }

  const title = program ? t('editTitle', { name: program.name }) : draft.isPersonal ? t('newPersonal') : t('newCampaign')
  return (
    <Modal open onClose={onClose} title={title} size="full">
      <div className="space-y-5">
        <section className="grid gap-3 sm:grid-cols-2">
          <Input label={t('field.name')} value={draft.name ?? ''} maxLength={120} onChange={(e) => set('name', e.target.value)} />
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--fg)]">{t('field.currency')}</span>
            <select className={selectClass} value={draft.currency} onChange={(e) => set('currency', e.target.value)}>
              {(currencies.length ? currencies : ['IRT']).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-2">
            <Toggle label={t('field.active')} hint={t('hint.active')} checked={Boolean(draft.active)} onChange={(v) => set('active', v)} />
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('section.rewards')}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label={t('field.referrerReward')} hint={t('hint.referrerReward')} {...num('referrerReward')} />
            <Input label={t('field.refereeReward')} hint={t('hint.refereeReward')} {...num('refereeReward')} />
            <Input label={t('field.minOrderAmount')} hint={t('hint.minOrderAmount')} {...num('minOrderAmount')} />
          </div>
          <div className="mt-3">
            <Toggle label={t('field.countAppointments')} checked={Boolean(draft.countAppointments)} onChange={(v) => set('countAppointments', v)} />
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('section.timing')}</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <Input label={t('field.qualifyDays')} hint={t('hint.qualifyDays')} {...num('qualifyDays')} />
            <Input label={t('field.holdDays')} hint={t('hint.holdDays')} {...num('holdDays')} />
            <Input label={t('field.attributionDays')} hint={t('hint.attributionDays')} {...num('attributionDays')} />
            <Input label={t('field.claimDays')} hint={t('hint.claimDays')} {...num('claimDays')} />
          </div>
          {!isDefault && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <DateTimeField label={t('field.startsAt')} value={draft.startsAt} onChange={(v) => set('startsAt', v)} />
              <DateTimeField label={t('field.endsAt')} value={draft.endsAt} onChange={(v) => set('endsAt', v)} />
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('section.limits')}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label={t('field.maxPerReferrerMonth')} hint={t('hint.emptyNoLimit')} {...num('maxPerReferrerMonth', true)} />
            <Input label={t('field.maxPerReferrerTotal')} hint={t('hint.emptyNoLimit')} {...num('maxPerReferrerTotal', true)} />
            <Input label={t('field.budget')} hint={t('hint.budget')} {...num('budget', true)} />
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('section.fraud')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('field.maxSignupsPerIpDay')} hint={t('hint.maxSignupsPerIpDay')} {...num('maxSignupsPerIpDay')} />
            <Toggle label={t('field.reviewFlagged')} hint={t('hint.reviewFlagged')} checked={Boolean(draft.reviewFlagged)} onChange={(v) => set('reviewFlagged', v)} />
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('section.terms')}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {(['fa', 'en', 'ar'] as const).map((lang) => (
              <label key={lang} className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-[var(--fg)]">{t(`lang.${lang}`)}</span>
                <textarea
                  rows={4}
                  dir={lang === 'en' ? 'ltr' : 'rtl'}
                  maxLength={2000}
                  className="rounded-xl border border-[var(--border-input)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--fg)]"
                  value={draft.terms?.[lang] ?? ''}
                  onChange={(e) => set('terms', { ...draft.terms, [lang]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </section>

        <Input label={t('field.reason')} hint={t('hint.reason')} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
          <div className="flex gap-2">
            {program && (
              <Button variant="ghost" size="sm" leftIcon={<History className="h-4 w-4" />} onClick={() => setHistory(true)}>
                {t('history')}
              </Button>
            )}
            {program && !isDefault && (
              <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={remove}>
                {t('delete')}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
            <Button loading={busy} disabled={!draft.name?.trim()} onClick={save}>{t('save')}</Button>
          </div>
        </div>
      </div>
      {history && program && <HistoryModal program={program} onClose={() => setHistory(false)} />}
    </Modal>
  )
}
