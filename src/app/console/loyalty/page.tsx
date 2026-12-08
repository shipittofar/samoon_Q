'use client'

/**
 * The business's loyalty club: check and mark customer codes at the counter,
 * the numbers, rewards, members (with hand corrections) and the rules (rate,
 * tiers, expiry). Points are earned by the server when an order is done or an
 * appointment completed, and taken back on a refund.
 */
import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useFormatter, useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { ChevronLeft, ChevronRight, Gift, Heart, Pencil, Search, Ticket } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { selectClass } from '@/components/superadmin/shared'
import { TierBadge } from '@/components/loyalty/ClubView'
import { refusalCode } from '@/components/appointments/status'
import { useConsoleBranchId, usePermission } from '@/hooks'
import { useTenantStore } from '@/stores'
import {
  useAdjustPoints,
  useClubMembers,
  useClubRewards,
  useDisableClubReward,
  useLookupCode,
  useLoyaltyProgram,
  useLoyaltyStats,
  useSaveClubReward,
  useSaveLoyaltyProgram,
  useUseCode,
} from '@/hooks/loyalty'
import { LOYALTY_TIERS, type ClubMember, type ClubReward, type LoyaltyProgram, type LoyaltyTier, type Redemption } from '@/types/loyalty'
import { cn } from '@/utils'

type Tab = 'overview' | 'rewards' | 'members' | 'rules'
const TABS: Tab[] = ['overview', 'rewards', 'members', 'rules']
const PAGE_SIZE = 20

// ── Code check (the counter) ─────────────────────────────────────────────────

function CodeCheck() {
  const t = useTranslations('loyaltyConsole.code')
  const format = useFormatter()
  const branchId = useConsoleBranchId()
  const lookup = useLookupCode()
  const use = useUseCode()
  const [code, setCode] = useState('')
  const [found, setFound] = useState<Redemption | null>(null)

  const check = (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim()) return
    setFound(null)
    lookup.mutate(code, {
      onSuccess: setFound,
      onError: (err) => toast.error(refusalCode(err) === 'redemption_not_found' ? t('notFound') : t('failed')),
    })
  }
  const markUsed = (row: Redemption) =>
    use.mutate(
      { id: row.id, branchId },
      {
        onSuccess: (next) => {
          setFound(next)
          setCode('')
          toast.success(t('marked'))
        },
        onError: (err) => toast.error(refusalCode(err) === 'redemption_closed' ? t('closed') : t('failed')),
      },
    )

  return (
    <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" aria-labelledby="code-check">
      <h2 id="code-check" className="flex items-center gap-2 font-semibold text-[var(--fg)]">
        <Ticket className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        {t('title')}
      </h2>
      <form onSubmit={check} className="flex gap-2">
        <div className="flex-1">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t('placeholder')}
            aria-label={t('title')}
            maxLength={12}
            dir={code ? 'ltr' : undefined}
            className={code ? 'font-mono tracking-widest' : undefined}
            autoComplete="off"
          />
        </div>
        <Button type="submit" disabled={!code.trim() || lookup.isPending}>{lookup.isPending ? '…' : t('lookup')}</Button>
      </form>
      {found && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--card-hover)] p-3" data-testid="code-result">
          <div className="min-w-0 flex-1 space-y-0.5 text-sm">
            <p className="font-mono text-lg font-bold tracking-widest text-[var(--fg)]" dir="ltr">{found.code}</p>
            <p className="text-[var(--fg)]">{t('reward')}: <span className="font-medium">{found.reward_name}</span> · {t('points', { count: found.points })}</p>
            <p className="text-[var(--fg-muted)]">
              {t('customer')}: {found.customer_name || '—'}
              {found.customer_phone && <span className="ms-2" dir="ltr">{found.customer_phone}</span>}
            </p>
            {found.status === 'used' && found.used_at && (
              <p className="text-[var(--fg-muted)]">
                {t('usedAt', { date: format.dateTime(new Date(found.used_at), { dateStyle: 'medium', timeStyle: 'short' }) })}
                {found.used_branch_name && ` · ${found.used_branch_name}`}
              </p>
            )}
          </div>
          {found.status === 'issued' ? (
            <Button onClick={() => markUsed(found)} disabled={use.isPending}>{use.isPending ? '…' : t('markUsed')}</Button>
          ) : (
            <span className="rounded-full bg-[var(--card)] px-2.5 py-0.5 text-xs font-medium text-[var(--fg-muted)]">{t(`status.${found.status}`)}</span>
          )}
        </div>
      )}
    </section>
  )
}

// ── Overview ─────────────────────────────────────────────────────────────────

function Overview() {
  const t = useTranslations('loyaltyConsole.stats')
  const tTier = useTranslations('loyalty.tiers')
  const format = useFormatter()
  const { data, isLoading } = useLoyaltyStats()
  if (isLoading || !data) return <Skeleton className="h-40 w-full rounded-2xl" />
  const tiles: [string, number][] = [
    [t('members'), data.members],
    [t('active30d'), data.active_30d],
    [t('outstanding'), data.points_outstanding],
    [t('earned30d'), data.earned_30d],
    [t('redeemed30d'), data.redeemed_30d],
    [t('codesOpen'), data.codes_open],
    [t('codesUsed30d'), data.codes_used_30d],
  ]
  const most = Math.max(1, ...LOYALTY_TIERS.map((k) => data.by_tier[k] ?? 0))
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <dt className="text-xs text-[var(--fg-muted)]">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-[var(--fg)]">{format.number(value)}</dd>
          </div>
        ))}
      </dl>
      <section className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" aria-labelledby="by-tier">
        <h3 id="by-tier" className="text-sm font-medium text-[var(--fg-muted)]">{t('byTier')}</h3>
        <ul className="space-y-2">
          {LOYALTY_TIERS.map((k) => (
            <li key={k} className="flex items-center gap-3 text-sm">
              <span className="w-20 shrink-0 text-[var(--fg)]">{tTier(k)}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--card-hover)]" aria-hidden="true">
                <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${((data.by_tier[k] ?? 0) / most) * 100}%` }} />
              </span>
              <span className="w-10 text-end tabular-nums text-[var(--fg)]">{format.number(data.by_tier[k] ?? 0)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

// ── Rewards ──────────────────────────────────────────────────────────────────

interface RewardDraft {
  name: string
  description: string
  points_cost: string
  minimum_tier: LoyaltyTier | ''
  active: boolean
  expires_at: string
}

const toDraft = (r?: ClubReward): RewardDraft => ({
  name: r?.name ?? '',
  description: r?.description ?? '',
  points_cost: r ? String(r.points_cost) : '',
  minimum_tier: r?.minimum_tier ?? '',
  active: r?.active ?? true,
  expires_at: r?.expires_at ? r.expires_at.slice(0, 10) : '',
})

function RewardForm({ reward, onClose }: { reward: ClubReward | null; onClose: () => void }) {
  const t = useTranslations('loyaltyConsole.rewards')
  const tTier = useTranslations('loyalty.tiers')
  const save = useSaveClubReward()
  const [d, setD] = useState<RewardDraft>(() => toDraft(reward ?? undefined))
  const cost = Number(d.points_cost)
  const valid = d.name.trim() !== '' && Number.isInteger(cost) && cost >= 1

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    save.mutate(
      {
        id: reward?.id,
        input: {
          name: d.name.trim(),
          description: d.description.trim(),
          points_cost: cost,
          minimum_tier: d.minimum_tier,
          active: d.active,
          // The end of the chosen day, in the viewer's time.
          expires_at: d.expires_at ? new Date(`${d.expires_at}T23:59:59`).toISOString() : null,
        },
      },
      {
        onSuccess: () => {
          toast.success(t('saved'))
          onClose()
        },
        onError: () => toast.error(t('failed')),
      },
    )
  }

  return (
    <Modal open onClose={onClose} title={reward ? t('editTitle') : t('newTitle')} size="sm">
      <form onSubmit={submit} className="space-y-3">
        <Input id="reward-name" label={t('name')} value={d.name} maxLength={120} required onChange={(e) => setD({ ...d, name: e.target.value })} />
        <Textarea id="reward-description" label={t('description')} value={d.description} maxLength={500} rows={2} onChange={(e) => setD({ ...d, description: e.target.value })} />
        <Input
          id="reward-cost"
          label={t('pointsCost')}
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          value={d.points_cost}
          onChange={(e) => setD({ ...d, points_cost: e.target.value })}
        />
        <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--fg)]">
          {t('minimumTier')}
          <select className={selectClass} value={d.minimum_tier} onChange={(e) => setD({ ...d, minimum_tier: e.target.value as LoyaltyTier | '' })}>
            <option value="">{t('anyTier')}</option>
            {LOYALTY_TIERS.filter((k) => k !== 'bronze').map((k) => (
              <option key={k} value={k}>{tTier(k)}</option>
            ))}
          </select>
        </label>
        <Input id="reward-expires" label={t('expiresAt')} type="date" value={d.expires_at} onChange={(e) => setD({ ...d, expires_at: e.target.value })} />
        <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
          <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
          {t('active')}
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" disabled={!valid || save.isPending}>{save.isPending ? '…' : t('save')}</Button>
        </div>
      </form>
    </Modal>
  )
}

function Rewards({ canManage }: { canManage: boolean }) {
  const t = useTranslations('loyaltyConsole.rewards')
  const tTier = useTranslations('loyalty.tiers')
  const { data, isLoading } = useClubRewards()
  const disable = useDisableClubReward()
  const save = useSaveClubReward()
  const [editing, setEditing] = useState<ClubReward | 'new' | null>(null)
  const now = Date.now()

  if (isLoading) return <Skeleton className="h-40 w-full rounded-2xl" />
  const rows = data ?? []
  return (
    <div className="space-y-3">
      {canManage && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setEditing('new')}>{t('add')}</Button>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">
          <Gift className="mx-auto h-8 w-8 text-[var(--fg-subtle)]" aria-hidden="true" />
          <p className="text-[var(--fg-muted)]">{t('empty')}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const ended = !!r.expires_at && new Date(r.expires_at).getTime() <= now
            return (
              <li
                key={r.id}
                className={cn('flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4', (!r.active || ended) && 'opacity-60')}
                data-testid="console-reward"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--fg)]">
                    {r.name}
                    {!r.active && <span className="ms-2 text-xs text-[var(--fg-muted)]">({t('off')})</span>}
                    {r.active && ended && <span className="ms-2 text-xs text-[var(--fg-muted)]">({t('expired')})</span>}
                  </p>
                  {r.description && <p className="text-sm text-[var(--fg-muted)]">{r.description}</p>}
                  <p className="text-sm text-[var(--fg)]">
                    {t('cost', { count: r.points_cost })}
                    {r.minimum_tier && <span className="text-[var(--fg-muted)]"> · {t('minTier', { tier: tTier(r.minimum_tier) })}</span>}
                  </p>
                </div>
                {canManage && (
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(r)} aria-label={`${t('edit')} ${r.name}`}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {r.active ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={disable.isPending}
                        onClick={() => disable.mutate(r.id, { onSuccess: () => toast.success(t('disabled')), onError: () => toast.error(t('failed')) })}
                      >
                        {t('disable')}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={save.isPending}
                        onClick={() => save.mutate({ id: r.id, input: { active: true } }, { onError: () => toast.error(t('failed')) })}
                      >
                        {t('enable')}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {editing && <RewardForm reward={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

// ── Members ──────────────────────────────────────────────────────────────────

function AdjustModal({ member, onClose }: { member: ClubMember; onClose: () => void }) {
  const t = useTranslations('loyaltyConsole.members')
  const adjust = useAdjustPoints()
  const [points, setPoints] = useState('')
  const [reason, setReason] = useState('')
  const n = Number(points)
  const valid = Number.isInteger(n) && n !== 0 && reason.trim() !== ''
  const name = member.name || t('unnamed')
  return (
    <Modal open onClose={onClose} title={t('adjustTitle', { name })} size="sm">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          adjust.mutate(
            { accountId: member.id, points: n, reason: reason.trim() },
            {
              onSuccess: () => {
                toast.success(t('adjusted'))
                onClose()
              },
              onError: () => toast.error(t('adjustFailed')),
            },
          )
        }}
      >
        <Input id="adjust-points" label={t('adjustPoints')} type="number" step={1} required value={points} onChange={(e) => setPoints(e.target.value)} dir="ltr" />
        <Input id="adjust-reason" label={t('adjustReason')} required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" disabled={!valid || adjust.isPending}>{adjust.isPending ? '…' : t('adjustSave')}</Button>
        </div>
      </form>
    </Modal>
  )
}

function Members({ canManage }: { canManage: boolean }) {
  const t = useTranslations('loyaltyConsole.members')
  const tc = useTranslations('loyaltyConsole')
  const format = useFormatter()
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [adjusting, setAdjusting] = useState<ClubMember | null>(null)
  const { data, isLoading } = useClubMembers(query, page)
  const rows = data?.results ?? []
  const totalPages = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))

  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setQuery(search.trim())
          setPage(1)
        }}
      >
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('search')}
          aria-label={t('search')}
          leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
          maxLength={60}
        />
      </form>
      {isLoading ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : rows.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">
          <Heart className="mx-auto h-8 w-8 text-[var(--fg-subtle)]" aria-hidden="true" />
          <p className="text-[var(--fg-muted)]">{query ? t('noMatch') : t('empty')}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--card)]">
          <table className="w-full text-sm">
            <thead className="text-xs text-[var(--fg-muted)]">
              <tr className="border-b border-[var(--border)]">
                <th className="px-4 py-2 text-start font-medium">{t('name')}</th>
                <th className="px-4 py-2 text-start font-medium">{t('tier')}</th>
                <th className="px-4 py-2 text-end font-medium">{t('points')}</th>
                <th className="hidden px-4 py-2 text-end font-medium sm:table-cell">{t('lifetime')}</th>
                <th className="hidden px-4 py-2 text-start font-medium md:table-cell">{t('lastActivity')}</th>
                {canManage && <th className="px-4 py-2" aria-label={t('adjust')} />}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-b border-[var(--border)] last:border-0" data-testid="club-member">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-[var(--fg)]">{m.name || t('unnamed')}</p>
                    {m.phone && <p className="text-xs text-[var(--fg-muted)]" dir="ltr">{m.phone}</p>}
                  </td>
                  <td className="px-4 py-2.5"><TierBadge tier={m.tier} /></td>
                  <td className="px-4 py-2.5 text-end font-semibold tabular-nums text-[var(--fg)]">{format.number(m.points)}</td>
                  <td className="hidden px-4 py-2.5 text-end tabular-nums text-[var(--fg-muted)] sm:table-cell">{format.number(m.lifetime_points)}</td>
                  <td className="hidden px-4 py-2.5 text-[var(--fg-muted)] md:table-cell">
                    {m.last_activity_at ? format.dateTime(new Date(m.last_activity_at), { dateStyle: 'medium' }) : '—'}
                  </td>
                  {canManage && (
                    <td className="px-4 py-2.5 text-end">
                      <Button size="sm" variant="ghost" onClick={() => setAdjusting(m)}>{t('adjust')}</Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="ghost" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={tc('prev')}>
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
          <span className="text-sm text-[var(--fg-muted)]">{format.number(page)} / {format.number(totalPages)}</span>
          <Button variant="ghost" size="icon-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label={tc('next')}>
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      )}
      {adjusting && <AdjustModal member={adjusting} onClose={() => setAdjusting(null)} />}
    </div>
  )
}

// ── Rules ────────────────────────────────────────────────────────────────────

function Rules({ program, canManage }: { program: LoyaltyProgram; canManage: boolean }) {
  const t = useTranslations('loyaltyConsole.rules')
  const tTier = useTranslations('loyalty.tiers')
  const save = useSaveLoyaltyProgram()
  const [d, setD] = useState(() => ({
    enabled: program.enabled,
    rates: { ...program.rates },
    silver_at: String(program.silver_at),
    gold_at: String(program.gold_at),
    platinum_at: String(program.platinum_at),
    expiry_months: String(program.expiry_months),
  }))
  const s = Number(d.silver_at), g = Number(d.gold_at), p = Number(d.platinum_at), months = Number(d.expiry_months)
  const ints = [s, g, p, months].every(Number.isInteger)
  const ratesOk = Object.values(d.rates).every((v) => v === '' || Number(v) >= 0)
  const valid = ints && s >= 1 && s < g && g < p && months >= 0 && months <= 60 && ratesOk

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return toast.error(t('failed'))
    save.mutate(
      {
        enabled: d.enabled,
        spend_per_point: Object.fromEntries(Object.entries(d.rates).map(([k, v]) => [k, v === '' ? '0' : v])),
        silver_at: s,
        gold_at: g,
        platinum_at: p,
        expiry_months: months,
      },
      { onSuccess: () => toast.success(t('saved')), onError: () => toast.error(t('failed')) },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {!canManage && <p className="rounded-xl bg-[var(--card-hover)] p-3 text-sm text-[var(--fg-muted)]">{t('readOnly')}</p>}
      <fieldset disabled={!canManage} className="space-y-6">
        <label className="flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <input type="checkbox" checked={d.enabled} onChange={(e) => setD({ ...d, enabled: e.target.checked })} className="mt-1 h-4 w-4 accent-[var(--accent)]" />
          <span>
            <span className="block font-medium text-[var(--fg)]">{t('enabled')}</span>
            <span className="block text-sm text-[var(--fg-muted)]">{t('enabledHint')}</span>
          </span>
        </label>

        <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div>
            <h3 className="font-medium text-[var(--fg)]">{t('earnTitle')}</h3>
            <p className="text-sm text-[var(--fg-muted)]">{t('earnHint')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.keys(d.rates).map((cur) => (
              <Input
                key={cur}
                id={`rate-${cur}`}
                label={t('perPoint', { currency: cur })}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                dir="ltr"
                value={d.rates[cur]}
                onChange={(e) => setD({ ...d, rates: { ...d.rates, [cur]: e.target.value } })}
              />
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div>
            <h3 className="font-medium text-[var(--fg)]">{t('tiersTitle')}</h3>
            <p className="text-sm text-[var(--fg-muted)]">{t('tiersHint')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(['silver', 'gold', 'platinum'] as const).map((k) => (
              <Input
                key={k}
                id={`tier-${k}`}
                label={t('tierFrom', { tier: tTier(k) })}
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                dir="ltr"
                value={d[`${k}_at`]}
                onChange={(e) => setD({ ...d, [`${k}_at`]: e.target.value })}
              />
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <h3 className="font-medium text-[var(--fg)]">{t('expiryTitle')}</h3>
          <Input
            id="expiry-months"
            label={t('expiryMonths')}
            hint={t('expiryHint')}
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            step={1}
            dir="ltr"
            value={d.expiry_months}
            onChange={(e) => setD({ ...d, expiry_months: e.target.value })}
          />
        </section>

        {canManage && (
          <div className="flex justify-end">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? '…' : t('save')}</Button>
          </div>
        )}
      </fieldset>
    </form>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

function LoyaltyConsole() {
  const t = useTranslations('loyaltyConsole')
  const canManage = usePermission('loyalty.manage')
  const canView = usePermission('loyalty.view')
  const canOrders = usePermission('orders.manage')
  const canReservations = usePermission('reservations.manage')
  const canSettings = usePermission('settings.manage')
  // Loyalty is an optional module for some business types: off until the
  // business turns it on in Settings > Features (loyalty.enabled).
  const moduleOff = useTenantStore((s) => s.featureFlags['loyalty.enabled'] === false)
  const canSee = canManage || canView
  const canUseCode = canManage || canOrders || canReservations
  const { data: program, isLoading, isError, refetch } = useLoyaltyProgram()
  const [tab, setTab] = useState<Tab>('overview')

  if (moduleOff) {
    return (
      <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-[var(--fg)]">{t('title')}</h1>
        <div className="space-y-3 rounded-2xl border border-dashed border-[var(--border)] p-8 text-center" data-testid="loyalty-module-off">
          <Heart className="mx-auto h-8 w-8 text-[var(--fg-subtle)]" aria-hidden="true" />
          <p className="text-[var(--fg-muted)]">{t('moduleOff')}</p>
          {canSettings && (
            <Link href="/console/settings/feature-flags"><Button size="sm">{t('moduleOffAction')}</Button></Link>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl space-y-1">
          <h1 className="text-2xl font-bold text-[var(--fg)]">{t('title')}</h1>
          <p className="text-sm text-[var(--fg-muted)]">{t('intro')}</p>
        </div>
        {program && (
          <span
            className={cn(
              'rounded-full px-3 py-1 text-sm font-medium',
              program.enabled ? 'bg-[var(--success-subtle)] text-[var(--success-text)]' : 'bg-[var(--card-hover)] text-[var(--fg-muted)]',
            )}
          >
            {program.enabled ? t('statusOn') : t('statusOff')}
          </span>
        )}
      </header>

      {canUseCode && <CodeCheck />}

      {canSee && (
        <>
          {program && !program.enabled && (
            <p className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-subtle)] p-3 text-sm text-[var(--warning-text)]">{t('offHint')}</p>
          )}
          <div role="tablist" aria-label={t('title')} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]">
            {TABS.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  '-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors',
                  tab === k ? 'border-[var(--accent)] text-[var(--fg)]' : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]',
                )}
              >
                {t(`tabs.${k}`)}
              </button>
            ))}
          </div>
          <div role="tabpanel">
            {tab === 'overview' && <Overview />}
            {tab === 'rewards' && <Rewards canManage={canManage} />}
            {tab === 'members' && <Members canManage={canManage} />}
            {tab === 'rules' &&
              (isLoading ? (
                <Skeleton className="h-64 w-full rounded-2xl" />
              ) : isError || !program ? (
                <div className="space-y-3 rounded-2xl border border-[var(--border)] p-6 text-center">
                  <p className="text-[var(--fg-muted)]">{t('loadFailed')}</p>
                  <Button variant="secondary" size="sm" onClick={() => void refetch()}>{t('retry')}</Button>
                </div>
              ) : (
                <Rules key={JSON.stringify(program)} program={program} canManage={canManage} />
              ))}
          </div>
        </>
      )}
    </main>
  )
}

export default function ConsoleLoyaltyPage() {
  return (
    <ErrorBoundary feature="Loyalty club">
      <PermissionGuard
        permissions={['loyalty.view', 'loyalty.manage', 'orders.manage', 'reservations.manage']}
        mode="any"
        fallback={<AccessDenied />}
      >
        <LoyaltyConsole />
      </PermissionGuard>
    </ErrorBoundary>
  )
}
