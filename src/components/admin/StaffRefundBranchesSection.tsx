'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { useTranslations } from 'next-intl'
import { getApiErrorMessage } from '@/api/errors'
import { listBranchPermissions, setBranchPermission } from '@/api/authorization'
import { useDateTime } from '@/i18n/hooks'

const REFUND = 'payments.refund'

/** Who gives refunds is decided by the owner, person by person and branch by branch; no role brings it. */
export function StaffRefundBranchesSection({ tenantId, membershipId }: { tenantId: string; membershipId: string }) {
  const t = useTranslations('refundAccess')
  const dt = useDateTime()
  const qc = useQueryClient()
  const key = ['branch-permissions', tenantId, membershipId]
  const { data, isError } = useQuery({
    queryKey: key,
    queryFn: () => listBranchPermissions(tenantId, membershipId),
    enabled: Boolean(tenantId && membershipId),
    retry: false,
  })
  const change = useMutation({
    mutationFn: (v: { branchId: string; allowed: boolean }) =>
      setBranchPermission(tenantId, membershipId, { permission: REFUND, branch_id: v.branchId, allowed: v.allowed }),
    onSuccess: (rows) => {
      qc.setQueryData(key, rows)
      void qc.invalidateQueries({ queryKey: ['permission-audit'] })
      toast.success(t('saved'))
    },
    onError: (err) => toast.error(getApiErrorMessage(err, t('failed'))),
  })
  // A server without this answers 404.
  if (isError || !data) return null

  const rows = data.filter((r) => r.permission === REFUND)
  return (
    <section data-testid="staff-refund-branches">
      <h2 className="mb-1 text-lg font-semibold">{t('title')}</h2>
      <p className="mb-3 text-sm text-[var(--fg-muted)]">{t('hint')}</p>
      {rows.length === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('noBranch')}</p>}
      {rows.some((r) => r.refused) && <p className="mb-2 text-sm text-[var(--danger-text)]">{t('refused')}</p>}
      <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
        {rows.map((r) => (
          <li key={r.branch_id}>
            <label className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm">
              <span>
                {r.branch_name}
                {r.allowed && r.given_at && (
                  <span className="block text-xs text-[var(--fg-muted)]">
                    {t('givenBy', { name: r.given_by_name || '—', date: dt.format(r.given_at, 'date') })}
                  </span>
                )}
              </span>
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={r.allowed && !r.refused}
                disabled={!r.can_change || r.refused || change.isPending}
                onChange={(e) => change.mutate({ branchId: r.branch_id, allowed: e.target.checked })}
              />
            </label>
          </li>
        ))}
      </ul>
      {rows.length > 0 && !rows.some((r) => r.can_change) && <p className="mt-2 text-xs text-[var(--fg-muted)]">{t('ownerOnly')}</p>}
    </section>
  )
}
