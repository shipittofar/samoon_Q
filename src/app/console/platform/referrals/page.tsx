'use client'

/**
 * Platform superuser: the referral program. Overview (money, conversion,
 * top inviters), rules and campaigns (each change logged), every referral
 * with fraud flags and decisions, and users' codes (custom value, personal
 * program, switch off).
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { AlertTriangle, Gift, Pencil, Plus, Search, TrendingUp, Users, Wallet } from 'lucide-react'
import { Badge, Card, Ltr, Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { PaginationControls } from '@/components/ui/PaginationControls'
import { ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import { ProgramEditor } from '@/components/referrals/admin/ProgramEditor'
import { ReferralDetail } from '@/components/referrals/admin/ReferralDetail'
import { STATUS_BADGE } from '@/components/referrals/status'
import { useMoney } from '@/components/referrals/useMoney'
import { useDateTime } from '@/i18n/hooks'
import { cn } from '@/utils'
import { apiErrorMessage } from '@/services/superadmin.service'
import { walletService } from '@/services/wallet.service'
import {
  REFERRAL_FLAGS,
  REFERRAL_STATUSES,
  referralService,
  type AdminCode,
  type AdminReferral,
  type Paged,
  type ReferralFilters,
  type ReferralOverview,
  type ReferralProgram,
} from '@/services/referral.service'

type Tab = 'overview' | 'programs' | 'referrals' | 'codes'
const TABS: Tab[] = ['overview', 'programs', 'referrals', 'codes']

// ── Overview ─────────────────────────────────────────────────────────────────

function OverviewTab({ onOpenReview }: { onOpenReview: () => void }) {
  const t = useTranslations('referrals.admin')
  const ts = useTranslations('referrals')
  const money = useMoney()
  const [days, setDays] = useState(30)
  const [data, setData] = useState<ReferralOverview | null>(null)
  const [error, setError] = useState(false)
  const load = useCallback(() => {
    setError(false)
    referralService.admin.overview(days).then(setData).catch(() => setError(true))
  }, [days])
  useEffect(load, [load])

  if (error) return <ErrorBox message={t('loadFailed')} onRetry={load} />
  if (!data) return <Skeleton className="h-64 w-full rounded-2xl" />
  const moneyRows = Object.entries(data.money)
  const tiles = [
    { icon: Users, label: t('joinedIn', { days }), value: String(data.period.joined) },
    { icon: TrendingUp, label: t('conversion'), value: `${data.period.conversion}%` },
    { icon: Gift, label: t('rewardedCount'), value: String(data.byStatus.rewarded ?? 0) },
    { icon: Users, label: t('codesCount'), value: String(data.codes) },
  ]
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <select className={selectClass} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={t('period')}>
          {[7, 30, 90, 365].map((d) => (
            <option key={d} value={d}>{t('lastDays', { days: d })}</option>
          ))}
        </select>
      </div>
      {!data.runningProgram && (
        <Card padding="sm" className="flex items-start gap-2 text-sm">
          <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--warning-text)]" aria-hidden="true" />
          <span className="text-[var(--fg)]">{t('noneRunning')}</span>
        </Card>
      )}
      {(data.byStatus.review ?? 0) > 0 && (
        <Card padding="sm" className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-[var(--fg)]">{t('reviewWaiting', { count: data.byStatus.review })}</span>
          <Button size="sm" onClick={onOpenReview}>{t('openReview')}</Button>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value }) => (
          <Card key={label} padding="sm">
            <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--fg)]">{value}</p>
          </Card>
        ))}
      </div>
      <Card padding="sm">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
          <Wallet className="h-4 w-4" aria-hidden="true" />
          {t('money')}
        </h2>
        {moneyRows.length === 0 ? (
          <p className="text-sm text-[var(--fg-muted)]">{t('noMoneyYet')}</p>
        ) : (
          <ul className="divide-y divide-[var(--border)] text-sm">
            {moneyRows.map(([code, m]) => (
              <li key={code} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3">
                <span><span className="text-[var(--fg-muted)]">{t('paid')}: </span>{money(m.paid, code)}</span>
                <span><span className="text-[var(--fg-muted)]">{t('onHold')}: </span>{money(m.onHold, code)}</span>
                <span><span className="text-[var(--fg-muted)]">{t('inReview')}: </span>{money(m.inReview, code)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card padding="sm">
        <h2 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('byStatus')}</h2>
        <div className="flex flex-wrap gap-2">
          {REFERRAL_STATUSES.map((s) => (
            <Badge key={s} variant={STATUS_BADGE[s]}>
              {ts(`status.${s}`)}: {data.byStatus[s] ?? 0}
            </Badge>
          ))}
        </div>
      </Card>
      <Card padding="sm">
        <h2 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('top')}</h2>
        {data.top.length === 0 ? (
          <p className="text-sm text-[var(--fg-muted)]">{t('noReferralsYet')}</p>
        ) : (
          <ol className="divide-y divide-[var(--border)] text-sm">
            {data.top.map((p, i) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-[var(--fg)]">
                  {i + 1}. {p.name || <Ltr>{p.phone || p.email}</Ltr>} · <Ltr className="font-mono text-xs">{p.code}</Ltr>
                </span>
                <span className="text-xs text-[var(--fg-muted)]">
                  {t('topLine', { invited: p.invited, rewarded: p.rewarded })} · {money(p.earned, data.runningProgram?.currency ?? 'IRT')}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}

// ── Programs ─────────────────────────────────────────────────────────────────

function ProgramsTab() {
  const t = useTranslations('referrals.admin')
  const money = useMoney()
  const dt = useDateTime()
  const [rows, setRows] = useState<ReferralProgram[] | null>(null)
  const [editing, setEditing] = useState<{ program: ReferralProgram | null; personal: boolean } | null>(null)
  const load = useCallback(() => {
    referralService.admin.programs().then(setRows).catch((err) => toast.error(apiErrorMessage(err, t('loadFailed'))))
  }, [t])
  useEffect(load, [load])

  if (!rows) return <Skeleton className="h-64 w-full rounded-2xl" />
  const kind = (p: ReferralProgram) => (p.isDefault ? t('kindDefault') : p.isPersonal ? t('kindPersonal') : t('kindCampaign'))
  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--fg-muted)]">{t('programsIntro')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="secondary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ program: null, personal: true })}>
          {t('newPersonal')}
        </Button>
        <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ program: null, personal: false })}>
          {t('newCampaign')}
        </Button>
      </div>
      {rows.map((p) => (
        <Card key={p.id} padding="sm" className="space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-[var(--fg)]">{p.name}</p>
                <Badge variant="outline">{kind(p)}</Badge>
                <Badge variant={p.running ? 'success' : 'secondary'}>{p.running ? t('running') : p.active ? t('scheduled') : t('off')}</Badge>
              </div>
              {(p.startsAt || p.endsAt) && (
                <p className="text-xs text-[var(--fg-muted)]">
                  {p.startsAt ? dt.format(p.startsAt) : '…'} – {p.endsAt ? dt.format(p.endsAt) : '…'}
                </p>
              )}
            </div>
            <Button size="sm" variant="secondary" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing({ program: p, personal: p.isPersonal })}>
              {t('edit')}
            </Button>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            {[
              [t('field.referrerReward'), money(p.referrerReward, p.currency)],
              [t('field.refereeReward'), money(p.refereeReward, p.currency)],
              [t('field.minOrderAmount'), money(p.minOrderAmount, p.currency)],
              [t('field.holdDays'), t('daysValue', { days: p.holdDays })],
              [t('field.qualifyDays'), t('daysValue', { days: p.qualifyDays })],
              [t('field.budget'), p.budget ? money(p.budget, p.currency) : t('noLimit')],
              [t('spentPaid'), money(p.spent?.paid ?? 0, p.currency)],
              [t('spentPromised'), money(p.spent?.promised ?? 0, p.currency)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-[var(--fg-muted)]">{k}</dt>
                <dd className="text-[var(--fg)]">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-[var(--fg-muted)]">
            {t('programCounts', { referrals: p.referrals ?? 0, codes: p.codes ?? 0 })}
          </p>
        </Card>
      ))}
      {editing && (
        <ProgramEditor
          program={editing.program}
          personal={editing.personal}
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

// ── Referrals ────────────────────────────────────────────────────────────────

function ReferralsTab({ initialStatus }: { initialStatus: string }) {
  const t = useTranslations('referrals')
  const money = useMoney()
  const dt = useDateTime()
  const [filters, setFilters] = useState<ReferralFilters>({ status: initialStatus, page: 1 })
  const [search, setSearch] = useState('')
  const [data, setData] = useState<Paged<AdminReferral> | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const load = useCallback(() => {
    referralService.admin.referrals(filters).then(setData).catch((err) => toast.error(apiErrorMessage(err, t('admin.loadFailed'))))
  }, [filters, t])
  useEffect(load, [load])
  useEffect(() => setFilters((f) => ({ ...f, status: initialStatus, page: 1 })), [initialStatus])

  return (
    <div className="space-y-3">
      <Card padding="sm">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            setFilters((f) => ({ ...f, search, page: 1 }))
          }}
        >
          <select className={selectClass} value={filters.status ?? ''} aria-label={t('admin.filterStatus')}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}>
            <option value="">{t('admin.allStatuses')}</option>
            {REFERRAL_STATUSES.map((s) => (
              <option key={s} value={s}>{t(`status.${s}`)}</option>
            ))}
          </select>
          <select className={selectClass} value={filters.flag ?? ''} aria-label={t('admin.filterFlag')}
            onChange={(e) => setFilters((f) => ({ ...f, flag: e.target.value, page: 1 }))}>
            <option value="">{t('admin.allFlags')}</option>
            {REFERRAL_FLAGS.map((f) => (
              <option key={f} value={f}>{t(`flag.${f}`)}</option>
            ))}
          </select>
          <div className="min-w-[12rem] flex-1">
            <Input value={search} placeholder={t('admin.searchReferrals')} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" size="sm" aria-label={t('admin.search')}>
            <Search className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" size="sm" variant="ghost" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
            {t('admin.addManually')}
          </Button>
        </form>
      </Card>
      {!data ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : data.results.length === 0 ? (
        <Card padding="sm" className="text-center text-sm text-[var(--fg-muted)]">{t('admin.noReferralsYet')}</Card>
      ) : (
        <ul className="space-y-2">
          {data.results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setOpen(r.id)}
                className="w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-start text-sm hover:bg-[var(--card-hover)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--fg)]">
                    {r.referrer.name || <Ltr>{r.referrer.phone}</Ltr>}
                    {' '}<span className="flip-rtl text-[var(--fg-muted)]" aria-hidden="true">→</span>{' '}
                    {r.referee.name || <Ltr>{r.referee.phone}</Ltr>}
                  </span>
                  <Badge variant={STATUS_BADGE[r.status]}>{t(`status.${r.status}`)}</Badge>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--fg-muted)]">
                  <span>{dt.format(r.createdAt)}</span>
                  <Ltr className="font-mono">{r.code}</Ltr>
                  {r.orderNumber && <span>#{r.orderNumber}</span>}
                  {r.qualifiedAt && (
                    <span>{money(r.referrerAmount, r.currency)} + {money(r.refereeAmount, r.currency)}</span>
                  )}
                  {r.flags.map((f) => (
                    <Badge key={f} variant="warning">{t(`flag.${f}`)}</Badge>
                  ))}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && data.count > data.pageSize && (
        <PaginationControls
          page={data.page}
          pageSize={data.pageSize}
          count={data.count}
          onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
          previousLabel={t('friends.previous')}
          nextLabel={t('friends.next')}
        />
      )}
      {open && <ReferralDetail id={open} onClose={() => setOpen(null)} onChanged={load} />}
      {adding && <AddReferral onClose={() => setAdding(false)} onAdded={(id) => { setAdding(false); load(); setOpen(id) }} />}
    </div>
  )
}

function AddReferral({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const t = useTranslations('referrals.admin')
  const [search, setSearch] = useState('')
  const [people, setPeople] = useState<AdminCode[]>([])
  const [referee, setReferee] = useState<AdminCode['user'] | null>(null)
  const [code, setCode] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const find = async () => {
    // Any user can be the invited friend: the platform user search.
    const rows = await walletService.admin.users(search).catch(() => [])
    setPeople(rows.map((u) => ({ user: { id: u.id, name: u.name, phone: u.phone, email: u.email } } as AdminCode)))
  }
  const save = async () => {
    if (!referee) return
    setBusy(true)
    try {
      const row = await referralService.admin.add({ refereeId: referee.id, code, reason })
      toast.success(t('done'))
      onAdded(row.id)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Error'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={t('addManually')} size="lg">
      <div className="space-y-3 text-sm">
        <p className="text-xs text-[var(--fg-muted)]">{t('addHint')}</p>
        {referee ? (
          <div className="flex items-center justify-between rounded-xl border border-[var(--border)] p-3">
            <span>{referee.name || <Ltr>{referee.phone || referee.email}</Ltr>}</span>
            <button type="button" className="text-xs underline" onClick={() => setReferee(null)}>{t('change')}</button>
          </div>
        ) : (
          <>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void find() }}>
              <Input value={search} placeholder={t('findReferee')} onChange={(e) => setSearch(e.target.value)} />
              <Button type="submit" size="sm" variant="secondary" aria-label={t('search')}><Search className="h-4 w-4" aria-hidden="true" /></Button>
            </form>
            <ul className="max-h-48 divide-y divide-[var(--border)] overflow-auto">
              {people.map((p) => (
                <li key={p.user.id}>
                  <button type="button" className="w-full py-2 text-start hover:bg-[var(--card-hover)]" onClick={() => setReferee(p.user)}>
                    {p.user.name || '—'} <Ltr className="text-xs text-[var(--fg-muted)]">{p.user.phone || p.user.email}</Ltr>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Input label={t('referrerCode')} dir="ltr" value={code} maxLength={20} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <Input label={t('field.reason')} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
          <Button loading={busy} disabled={!referee || code.length < 4 || !reason.trim()} onClick={save}>{t('save')}</Button>
        </div>
      </div>
    </Modal>
  )
}

// ── Codes ────────────────────────────────────────────────────────────────────

function CodesTab() {
  const t = useTranslations('referrals.admin')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState({ search: '', custom: false, page: 1 })
  const [data, setData] = useState<Paged<AdminCode> | null>(null)
  const [programs, setPrograms] = useState<ReferralProgram[]>([])
  const [editing, setEditing] = useState<AdminCode | null>(null)
  const load = useCallback(() => {
    referralService.admin.codes(query).then(setData).catch((err) => toast.error(apiErrorMessage(err, t('loadFailed'))))
  }, [query, t])
  useEffect(load, [load])
  useEffect(() => {
    referralService.admin.programs().then(setPrograms).catch(() => undefined)
  }, [])

  return (
    <div className="space-y-3">
      <Card padding="sm">
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setQuery((q) => ({ ...q, search, page: 1 })) }}>
          <div className="min-w-[12rem] flex-1">
            <Input value={search} placeholder={t('searchCodes')} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" size="sm" aria-label={t('search')}><Search className="h-4 w-4" aria-hidden="true" /></Button>
          <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={query.custom}
              onChange={(e) => setQuery((q) => ({ ...q, custom: e.target.checked, page: 1 }))} />
            {t('onlyCustom')}
          </label>
        </form>
      </Card>
      {!data ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : data.results.length === 0 ? (
        <Card padding="sm" className="text-center text-sm text-[var(--fg-muted)]">{t('noCodes')}</Card>
      ) : (
        <ul className="space-y-2">
          {data.results.map((c) => (
            <li key={c.user.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <Ltr className={cn('font-mono font-semibold', c.active ? 'text-[var(--fg)]' : 'text-[var(--fg-muted)] line-through')}>{c.code}</Ltr>
                  {!c.active && <Badge variant="danger">{t('off')}</Badge>}
                  {c.programName && <Badge variant="outline">{c.programName}</Badge>}
                </p>
                <p className="text-xs text-[var(--fg-muted)]">
                  {c.user.name || '—'} · <Ltr>{c.user.phone || c.user.email}</Ltr> · {t('topLine', { invited: c.invited ?? 0, rewarded: c.rewarded ?? 0 })}
                </p>
                {c.note && <p className="text-xs text-[var(--fg-muted)]">{c.note}</p>}
              </div>
              <Button size="sm" variant="secondary" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(c)}>{t('edit')}</Button>
            </li>
          ))}
        </ul>
      )}
      {data && data.count > data.pageSize && (
        <PaginationControls page={data.page} pageSize={data.pageSize} count={data.count}
          onPageChange={(page) => setQuery((q) => ({ ...q, page }))} />
      )}
      {editing && (
        <CodeEditor row={editing} programs={programs} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />
      )}
    </div>
  )
}

function CodeEditor({ row, programs, onClose, onSaved }: { row: AdminCode; programs: ReferralProgram[]; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('referrals.admin')
  const [code, setCode] = useState(row.code)
  const [active, setActive] = useState(row.active)
  const [programId, setProgramId] = useState(row.programId ?? '')
  const [note, setNote] = useState(row.note)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await referralService.admin.updateCode(row.user.id, { code, active, programId: programId || null, note })
      toast.success(t('saved'))
      onSaved()
    } catch (err) {
      toast.error(apiErrorMessage(err, t('saveFailed')))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={t('codeTitle', { name: row.user.name || row.code })} size="lg">
      <div className="space-y-3 text-sm">
        <Input label={t('codeValue')} hint={t('codeValueHint')} dir="ltr" value={code} maxLength={20}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        <label className="flex flex-col gap-1.5">
          <span className="font-medium text-[var(--fg)]">{t('codeProgram')}</span>
          <select className={selectClass} value={programId} onChange={(e) => setProgramId(e.target.value)}>
            <option value="">{t('codeProgramUsual')}</option>
            {programs.filter((p) => !p.isDefault).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <span className="text-xs text-[var(--fg-muted)]">{t('codeProgramHint')}</span>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={active} onChange={(e) => setActive(e.target.checked)} />
          {t('codeActive')}
        </label>
        <Input label={t('codeNote')} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
          <Button loading={busy} disabled={code.length < 4} onClick={save}>{t('save')}</Button>
        </div>
      </div>
    </Modal>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function PlatformReferralsPage() {
  const t = useTranslations('referrals.admin')
  const [tab, setTab] = useState<Tab>('overview')
  const [status, setStatus] = useState('')
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1">
        {TABS.map((key) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'h-9 shrink-0 rounded-lg px-4 text-sm font-medium transition-colors',
              tab === key ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
            )}
          >
            {t(`tab.${key}`)}
          </button>
        ))}
      </div>
      {tab === 'overview' && <OverviewTab onOpenReview={() => { setStatus('review'); setTab('referrals') }} />}
      {tab === 'programs' && <ProgramsTab />}
      {tab === 'referrals' && <ReferralsTab initialStatus={status} />}
      {tab === 'codes' && <CodesTab />}
    </div>
  )
}
