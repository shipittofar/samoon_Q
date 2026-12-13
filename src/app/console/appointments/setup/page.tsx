'use client'

/**
 * Who takes appointments at a branch and how: the people (or chairs), what
 * each does and when they work, and the branch's booking switches.
 */
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { ArrowLeft, Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { selectClass } from '@/components/superadmin/shared'
import { useConsoleMenuItems, usePermission, useStaffPage } from '@/hooks'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import {
  useAppointmentSettings,
  useProviders,
  useRemoveProvider,
  useSaveAppointmentSettings,
  useSaveProvider,
} from '@/hooks/appointments'
import { useBranchChoice } from '@/components/appointments/useBranchChoice'
import type { AppointmentSettings, Provider, ProviderHoursRow } from '@/types/appointment'
import { cn } from '@/utils'
import { ltr } from '@/utils/bidi'

const DAYS = [5, 6, 0, 1, 2, 3, 4] // Saturday first, as the week reads in Iran
const BOOKABLE = new Set(['service', 'package'])

function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-2">
      <span>
        <span className="block text-sm font-medium text-[var(--fg)]">{label}</span>
        {hint && <span className="block text-xs text-[var(--fg-muted)]">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="mt-1 h-5 w-5 accent-[var(--accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

function SettingsCard({ branchId, canEdit }: { branchId: string; canEdit: boolean }) {
  const t = useTranslations('appointments.setup')
  const { data, isLoading } = useAppointmentSettings(branchId)
  const { mutate, isPending } = useSaveAppointmentSettings(branchId)
  const [draft, setDraft] = useState<AppointmentSettings | null>(null)
  useEffect(() => setDraft(data ?? null), [data])
  if (isLoading || !draft) return <Skeleton className="h-48 w-full rounded-2xl" />
  const num = (key: keyof AppointmentSettings, label: string, min: number, max: number) => (
    <label className="space-y-1 text-sm">
      <span className="text-[var(--fg)]">{label}</span>
      <Input
        type="number"
        min={min}
        max={max}
        value={String(draft[key])}
        disabled={!canEdit}
        onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
      />
    </label>
  )
  const changed = JSON.stringify(draft) !== JSON.stringify(data)
  return (
    <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5" data-testid="appointment-settings">
      <h2 className="font-semibold text-[var(--fg)]">{t('switches')}</h2>
      <Switch checked={draft.enabled} disabled={!canEdit} onChange={(v) => setDraft({ ...draft, enabled: v })} label={t('enabled')} hint={t('enabledHint')} />
      <Switch checked={draft.auto_confirm} disabled={!canEdit} onChange={(v) => setDraft({ ...draft, auto_confirm: v })} label={t('autoConfirm')} hint={t('autoConfirmHint')} />
      <div className="grid gap-3 sm:grid-cols-2">
        {num('slot_minutes', t('slotMinutes'), 5, 120)}
        {num('lead_minutes', t('leadMinutes'), 0, 10080)}
        {num('max_days_ahead', t('maxDaysAhead'), 0, 365)}
        {num('reminder_minutes', t('reminderMinutes'), 0, 1440)}
      </div>
      {canEdit && (
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={!changed || isPending}
            onClick={() => mutate(draft, { onSuccess: () => toast.success(t('saved')), onError: () => toast.error(t('saveFailed')) })}
          >
            {isPending ? '…' : t('save')}
          </Button>
        </div>
      )}
    </section>
  )
}

const emptyHours = (): ProviderHoursRow[] => []

function ProviderForm({
  branchId,
  provider,
  services,
  onDone,
}: {
  branchId: string
  provider?: Provider
  services: { id: string; name: string }[]
  onDone: () => void
}) {
  const t = useTranslations('appointments.setup')
  const tDays = useTranslations('appointments.days')
  const { mutate, isPending } = useSaveProvider(branchId)
  const [name, setName] = useState(provider?.name ?? '')
  const [title, setTitle] = useState(provider?.title ?? '')
  const [serviceIds, setServiceIds] = useState<string[]>(provider?.service_ids ?? [])
  // Optional link to a staff account: that person then sees their own appointments.
  const tenantId = useConsoleTenantId() ?? ''
  const { data: staffPage } = useStaffPage(tenantId, { status: 'active', page_size: 100 })
  const staff = staffPage?.results ?? []
  const [staffUserId, setStaffUserId] = useState(provider?.staff_user_id ?? '')
  const [ownHours, setOwnHours] = useState((provider?.hours.length ?? 0) > 0)
  const [hours, setHours] = useState<ProviderHoursRow[]>(() => {
    const byDay = new Map((provider?.hours ?? emptyHours()).map((h) => [h.day, h]))
    return DAYS.map((day) => byDay.get(day) ?? { day, open_time: '10:00', close_time: '20:00', is_closed: false })
  })
  const setRow = (day: number, patch: Partial<ProviderHoursRow>) => setHours((rows) => rows.map((r) => (r.day === day ? { ...r, ...patch } : r)))
  const valid = name.trim().length > 0 && (!ownHours || hours.every((h) => h.is_closed || (h.open_time && h.close_time)))

  const submit = () => {
    mutate(
      {
        id: provider?.id,
        input: {
          name: name.trim(),
          title: title.trim(),
          service_ids: serviceIds,
          // Sent only when changed (the list needs staff permissions to read).
          ...(staffUserId !== (provider?.staff_user_id ?? '') ? { staff_user_id: staffUserId || null } : {}),
          hours: ownHours ? hours.map((h) => (h.is_closed ? { ...h, open_time: null, close_time: null } : h)) : [],
        },
      },
      {
        onSuccess: () => {
          toast.success(t('providerSaved'))
          onDone()
        },
        onError: () => toast.error(t('saveFailed')),
      },
    )
  }

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--accent-border)] bg-[var(--card)] p-5" data-testid="provider-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="text-[var(--fg)]">{t('name')}</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('namePlaceholder')} maxLength={120} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-[var(--fg)]">{t('roleTitle')}</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('titlePlaceholder')} maxLength={120} />
        </label>
      </div>

      {staff.length > 0 && (
        <label className="block space-y-1 text-sm">
          <span className="text-[var(--fg)]">{t('staffAccount')}</span>
          <select className={cn(selectClass, 'w-full')} value={staffUserId} onChange={(e) => setStaffUserId(e.target.value)} data-testid="provider-staff">
            <option value="">{t('staffNone')}</option>
            {staffUserId && !staff.some((m) => m.userId === staffUserId) && <option value={staffUserId}>{t('staffGone')}</option>}
            {staff.map((m) => (
              <option key={m.userId} value={m.userId}>{`${m.firstName} ${m.lastName}`.trim() || ltr(m.email)}</option>
            ))}
          </select>
          <span className="block text-xs text-[var(--fg-muted)]">{t('staffHint')}</span>
        </label>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-[var(--fg)]">{t('does')}</legend>
        <p className="text-xs text-[var(--fg-muted)]">{t('doesHint')}</p>
        {services.length === 0 ? (
          <p className="text-sm text-[var(--warning-text)]">{t('noServices')}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {services.map((s) => {
              const on = serviceIds.includes(s.id)
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setServiceIds((ids) => (on ? ids.filter((x) => x !== s.id) : [...ids, s.id]))}
                  className={cn('min-h-[36px] rounded-full border px-3 text-sm', on ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent-text)]' : 'border-[var(--border)] text-[var(--fg)]')}
                >
                  {s.name}
                </button>
              )
            })}
          </div>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-[var(--fg)]">{t('hours')}</legend>
        <Switch checked={ownHours} onChange={setOwnHours} label={t('ownHours')} hint={ownHours ? undefined : t('branchHours')} />
        {ownHours && (
          <div className="space-y-1.5">
            {hours.map((h) => (
              <div key={h.day} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-20 text-[var(--fg)]">{tDays(String(h.day))}</span>
                <label className="flex items-center gap-1 text-[var(--fg-muted)]">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={h.is_closed} onChange={(e) => setRow(h.day, { is_closed: e.target.checked })} />
                  {t('closed')}
                </label>
                {!h.is_closed && (
                  <>
                    <input type="time" value={h.open_time ?? ''} onChange={(e) => setRow(h.day, { open_time: e.target.value })} className="rounded-lg border border-[var(--border)] bg-transparent px-2 py-1 text-[var(--fg)]" aria-label={t('opens')} />
                    <span className="text-[var(--fg-muted)]">–</span>
                    <input type="time" value={h.close_time ?? ''} onChange={(e) => setRow(h.day, { close_time: e.target.value })} className="rounded-lg border border-[var(--border)] bg-transparent px-2 py-1 text-[var(--fg)]" aria-label={t('closes')} />
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </fieldset>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>{t('cancel')}</Button>
        <Button size="sm" disabled={!valid || isPending} onClick={submit}>{isPending ? '…' : t('saveProvider')}</Button>
      </div>
    </div>
  )
}

function ProvidersCard({ branchId, canEdit }: { branchId: string; canEdit: boolean }) {
  const t = useTranslations('appointments.setup')
  const { data: providers = [], isLoading } = useProviders(branchId)
  const { data: items } = useConsoleMenuItems(branchId, { page_size: 200 })
  const services = useMemo(
    () => (items?.results ?? []).filter((i) => BOOKABLE.has(i.item_kind ?? '')).map((i) => ({ id: i.id, name: i.name })),
    [items],
  )
  const names = useMemo(() => new Map(services.map((s) => [s.id, s.name])), [services])
  const { mutate: remove } = useRemoveProvider(branchId)
  const saveProvider = useSaveProvider(branchId)
  const [editing, setEditing] = useState<string | 'new' | null>(null)

  return (
    <section className="space-y-3" data-testid="providers">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-[var(--fg)]">{t('providers')}</h2>
          <p className="text-xs text-[var(--fg-muted)]">{t('providersHint')}</p>
        </div>
        {canEdit && editing === null && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('addProvider')}
          </Button>
        )}
      </div>
      {editing === 'new' && <ProviderForm branchId={branchId} services={services} onDone={() => setEditing(null)} />}
      {isLoading ? (
        <Skeleton className="h-24 w-full rounded-2xl" />
      ) : providers.length === 0 && editing !== 'new' ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--fg-muted)]">{t('noProviders')}</p>
      ) : (
        <ul className="space-y-2">
          {providers.map((p) =>
            editing === p.id ? (
              <li key={p.id}><ProviderForm branchId={branchId} provider={p} services={services} onDone={() => setEditing(null)} /></li>
            ) : (
              <li key={p.id} className={cn('flex flex-wrap items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4', !p.is_active && 'opacity-60')} data-testid="provider-row">
                <UserRound className="mt-0.5 h-5 w-5 text-[var(--fg-muted)]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--fg)]">
                    {p.name}
                    {p.title && <span className="font-normal text-[var(--fg-muted)]"> · {p.title}</span>}
                    {!p.is_active && <span className="ms-2 text-xs text-[var(--warning-text)]">{t('off')}</span>}
                  </p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    {p.service_ids.length ? p.service_ids.map((id) => names.get(id) ?? '…').join('، ') : t('allServices')}
                    {' · '}
                    {p.hours.length ? t('ownHoursShort') : t('branchHoursShort')}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex gap-1">
                    {!p.is_active && (
                      <Button size="sm" variant="secondary" onClick={() => saveProvider.mutate({ id: p.id, input: { is_active: true } })}>{t('turnOn')}</Button>
                    )}
                    <Button size="icon-sm" variant="ghost" onClick={() => setEditing(p.id)} aria-label={t('edit', { name: p.name })}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {p.is_active && (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t('remove', { name: p.name })}
                        onClick={() => {
                          if (!window.confirm(t('removeConfirm', { name: p.name }))) return
                          remove(p.id, {
                            onSuccess: (res) => toast.success(res.deleted ? t('removed') : t('switchedOff')),
                            onError: () => toast.error(t('saveFailed')),
                          })
                        }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  )
}

function Content() {
  const t = useTranslations('appointments.setup')
  const manageSettings = usePermission('settings.manage')
  const manageBranches = usePermission('branches.manage')
  const canEdit = manageSettings || manageBranches
  const { branches, branchId, setBranchId } = useBranchChoice()

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <div className="space-y-2">
        <Link href="/console/appointments" className="inline-flex items-center gap-1 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t('back')}
        </Link>
        <h1 className="font-[var(--font-display)] text-3xl font-bold text-[var(--fg)]">{t('title')}</h1>
        <p className="text-[var(--fg-muted)]">{t('subtitle')}</p>
      </div>
      {branches.length > 1 && (
        <select className={selectClass} value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label={t('branch')}>
          <option value="" disabled>{t('pickBranch')}</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
      {branchId ? (
        <>
          <ProvidersCard key={`p-${branchId}`} branchId={branchId} canEdit={canEdit} />
          <SettingsCard key={`s-${branchId}`} branchId={branchId} canEdit={canEdit} />
        </>
      ) : (
        <p className="text-sm text-[var(--fg-muted)]">{t('pickBranch')}</p>
      )}
    </div>
  )
}

export default function AppointmentsSetupPage() {
  return (
    <PermissionGuard permission="reservations.view" fallback={<AccessDenied />}>
      <ErrorBoundary feature="AppointmentsSetup">
        <Content />
      </ErrorBoundary>
    </PermissionGuard>
  )
}
