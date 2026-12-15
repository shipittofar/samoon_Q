'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ChevronRight, Filter, Search, Shield } from 'lucide-react'
import { BranchContextIndicator } from '@/components/admin/RealtimeDashboardWidgets'
import {
  useStaff,
  useStaffPage,
  useInvites,
  useAssignments,
  useSuspendStaff,
  useActivateStaff,
  useRemoveStaff,
  useCancelInvite,
  useResendInvite,
  useTransferOwnership,
  useSelectedBranch,
  useBranchState,
  usePermission,
  useConsoleTenantId,
} from '@/hooks'
import { staffService } from '@/services/staff.service'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { StaffInviteModal } from '@/components/admin/StaffInviteModal'
import { StaffEditAssignmentModal } from '@/components/admin/StaffEditAssignmentModal'
import { getApiErrorMessage } from '@/api/errors'
import toast from 'react-hot-toast'
import { StaffRoleBadges } from '@/components/admin/StaffRoleBadges'
import { activeRoleLabels, groupAssignmentsByUserId, userHasLocationAccess } from '@/lib/assignments'
import type { StaffInvite, StaffMember, StaffStatus } from '@/types/staff'
import { useDateTime } from '@/i18n/hooks'
import { Ltr } from '@/components/ui'
import { ltr } from '@/utils/bidi'

const FILTER_CLASS =
  'border border-[var(--border)] rounded-lg bg-[var(--card)] text-sm px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]'

export default function StaffManagementPage() {
  return (
    <ErrorBoundary feature="Staff Management">
      <PermissionGuard permission="staff.view"fallback={<AccessDenied />}>
        <StaffManagementContent />
      </PermissionGuard>
    </ErrorBoundary>
  )
}

function StaffManagementContent() {
  const dt = useDateTime()
  const t = useTranslations('console')
  const tenantId = useConsoleTenantId() ?? ''
  // Phase 3.2 — this page previously read `activeBranch` (the unrelated,
  // unvalidated customer-storefront branch, still persisted in full) for
  // its branch filter. The admin branch-resolution state machine
  // (`selectedBranch`/` branchState`) is the only legitimate source here.
  // Staff management itself is tenant-wide and does not require a branch
  // to function, so branchState !== 'ready' does not block the page —
  // it only disables the optional per-branch filter, with that fact
  // shown explicitly rather than silently falling through.
  const selectedBranch = useSelectedBranch()
  const branchState = useBranchState()

  const { data: staff = [], isLoading: staffLoading } = useStaff(tenantId)
  const { data: invites = [], isLoading: invitesLoading } = useInvites(tenantId)
  const { data: assignmentPage } = useAssignments(tenantId, { page_size: 500 })
  const assignmentsByUser = groupAssignmentsByUserId(assignmentPage?.results ?? [])
  const [inviteModalOpen, setInviteModalOpen] = useState(false)
  const [editingInvite, setEditingInvite] = useState<StaffInvite | null>(null)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<StaffStatus | 'all'>('all')
  // Removed members are only asked for when that filter is picked.
  const showRemoved = statusFilter === 'removed'
  const { data: removedPage, isLoading: removedLoading } = useStaffPage(
    showRemoved ? tenantId : '',
    { status: 'removed', page_size: 100 },
  )
  const suspendStaff = useSuspendStaff()
  const activateStaff = useActivateStaff()
  const removeStaff = useRemoveStaff()
  const cancelInvite = useCancelInvite(tenantId)
  const resendInvite = useResendInvite(tenantId)
  const transferOwnership = useTransferOwnership(tenantId)
  const canTransferOwnership = usePermission('tenant.manage')
  const ownerMember = staff.find((m) => {
    if (m.status !== 'active') return false
    const userAssignments = assignmentsByUser.get(m.userId) ?? []
    return userAssignments.some((a) => a.status === 'active' && a.role === 'owner')
  })

  const branchStaff = branchState === 'ready' && selectedBranch
    ? staff.filter((m) => userHasLocationAccess(assignmentsByUser.get(m.userId) ?? [], selectedBranch.id))
    : staff

  const roleOptions = activeRoleLabels(assignmentPage?.results ?? [])
  const query = search.trim().toLowerCase()
  const isFiltering = query !== '' || roleFilter !== 'all' || statusFilter !== 'all'
  const matchesFilters = (person: Pick<StaffInvite, 'firstName' | 'lastName' | 'email' | 'userId'>) =>
    `${person.firstName ?? ''} ${person.lastName ?? ''} ${person.email}`.toLowerCase().includes(query) &&
    (roleFilter === 'all' ||
      activeRoleLabels(assignmentsByUser.get(person.userId ?? '') ?? []).includes(roleFilter))
  const showsStatus = (status: StaffStatus) => statusFilter === 'all' || statusFilter === status

  const analytics = staffService.computeAnalytics(branchStaff, invites, assignmentPage?.results)

  const activeStaff = branchStaff.filter((s) => s.status === 'active' && matchesFilters(s))
  const suspendedStaff = branchStaff.filter((s) => s.status === 'suspended' && matchesFilters(s))
  const pendingInvites = invites.filter((i) => i.status === 'pending' && matchesFilters(i))
  const removedStaff = (removedPage?.results ?? []).filter(
    (s) => s.status === 'removed' && matchesFilters(s),
  )

  if (staffLoading || invitesLoading) {
    return <div className="p-6">{t('loadingStaffEllipsis')}</div>
  }

  return (
    <div className="p-6 space-y-8">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold">{t('staffManagementTitle')}</h1>
            {branchState === 'loading' && (
              <span className="text-xs text-[var(--fg-muted)]">{t('loadingBranchesEllipsis')}</span>
            )}
            {branchState === 'error' && (
              <span className="text-xs text-[var(--danger-text)]">{t('failedToLoadBranches')}</span>
            )}
            {(branchState === 'ready' || branchState === 'empty') && (
              <BranchContextIndicator branchId={selectedBranch?.id} branchName={selectedBranch?.name} />
            )}
          </div>
          <p className="text-sm text-[var(--fg-muted)]">{t('staffAccessManagementHint')}</p>
        </div>
        <PermissionGuard permission="staff.manage">
          <button
            className="px-4 py-2 bg-[var(--info)] text-[var(--info-fg)] rounded-lg text-sm font-medium"
            onClick={() => setInviteModalOpen(true)}
          >
            {t('inviteStaffLabel')}
          </button>
        </PermissionGuard>
      </div>

      <StaffInviteModal
        tenantId={tenantId}
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
      />

      {editingInvite?.userId && (
        <StaffEditAssignmentModal
          open
          onClose={() => setEditingInvite(null)}
          member={inviteAsMember(editingInvite)}
        />
      )}

      {/* Analytics Summary */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label={t('totalStaffLabel')} value={analytics.totalStaff} />
        <StatCard label={t('statusActive')} value={analytics.activeStaff} />
        <StatCard label={t('pendingInvitesLabel')} value={analytics.pendingInvites} />
        <StatCard label={t('statusSuspended')} value={analytics.suspendedStaff} />
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[12rem]">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--fg-subtle)]" />
          <input
            type="search"
            aria-label={t('searchStaffPlaceholder')}
            placeholder={t('searchStaffPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${FILTER_CLASS} w-full ps-9`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-4 h-4 text-[var(--fg-subtle)]" />
          <select
            aria-label={t('rolesTabLabel')}
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className={FILTER_CLASS}
          >
            <option value="all">{t('allRolesOption')}</option>
            {roleOptions.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
          <select
            aria-label={t('tableHeaders.status')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StaffStatus | 'all')}
            className={FILTER_CLASS}
          >
            <option value="all">{t('allStatusOption')}</option>
            <option value="active">{t('statusActive')}</option>
            <option value="pending">{t('statusPending')}</option>
            <option value="suspended">{t('statusSuspended')}</option>
            <option value="removed">{t('staffStatusRemoved')}</option>
          </select>
        </div>
      </div>

      {/* Active Staff */}
      {showsStatus('active') && (
      <section>
        <h2 className="text-lg font-semibold mb-3">{t('activeStaffLabel')}</h2>
        <div className="space-y-2">
          {activeStaff.length === 0 && (
            <p className="text-sm text-[var(--fg-muted)]">
              {t(isFiltering ? 'noStaffMatchFilters' : 'noActiveStaffPeriod')}
            </p>
          )}
          {activeStaff.map((member) => (
            <StaffRow
              key={member.id}
              member={member}
              assignments={assignmentsByUser.get(member.userId) ?? []}
              actions={
                <PermissionGuard permission="staff.manage">
                  <div className="flex gap-2 flex-wrap justify-end">
                    <button
                      className="text-xs text-[var(--warning-text)] hover:underline"
                      onClick={() => suspendStaff.mutate(member.id)}
                    >
                      {t('suspendLabel')}
                    </button>
                    <button
                      className="text-xs text-[var(--danger-text)] hover:underline"
                      onClick={() => removeStaff.mutate(member.id)}
                    >
                      {t('removeLabel')}
                    </button>
                    {ownerMember && member.id !== ownerMember.id && canTransferOwnership && (
                      <button
                        className="text-xs text-[var(--chart-5)] hover:underline"
                        onClick={() =>
                          transferOwnership.mutate({
                            currentOwnerId: ownerMember.id,
                            payload: { targetMemberId: member.id },
                          })
                        }
                      >
                        {t('transferOwnershipLabel')}
                      </button>
                    )}
                  </div>
                </PermissionGuard>
              }
            />
          ))}
        </div>
      </section>
      )}

      {/* Pending Invitations */}
      {showsStatus('pending') && (
      <section>
        <h2 className="text-lg font-semibold mb-3">{t('pendingInvitationsLabel')}</h2>
        <div className="space-y-2">
          {pendingInvites.length === 0 && (
            <p className="text-sm text-[var(--fg-muted)]">
              {t(isFiltering ? 'noStaffMatchFilters' : 'noPendingInvitationsPeriod')}
            </p>
          )}
          {pendingInvites.map((invite) => {
            const name = `${invite.firstName ?? ''} ${invite.lastName ?? ''}`.trim()
            return (
              <div
                key={invite.id}
                className="flex items-center justify-between gap-3 rounded-lg border p-3 flex-wrap"
              >
                <div className="min-w-0">
                  <p className="font-medium">{name || <Ltr>{invite.email}</Ltr>}</p>
                  {name && <p className="text-sm text-[var(--fg-muted)]"><Ltr>{invite.email}</Ltr></p>}
                  {invite.invitedAt && (
                    <p className="text-xs text-[var(--fg-muted)]">
                      {t('invitedOnLabel', { date: dt.format(invite.invitedAt, 'date') })}
                    </p>
                  )}
                  {invite.userId && (
                    <div className="flex gap-1 mt-1 flex-wrap">
                      <StaffRoleBadges assignments={assignmentsByUser.get(invite.userId) ?? []} />
                    </div>
                  )}
                </div>
                <PermissionGuard permission="staff.manage">
                  <div className="flex gap-3">
                    {invite.userId && (
                      <button
                        className="text-xs text-[var(--fg)] hover:underline"
                        onClick={() => setEditingInvite(invite)}
                      >
                        {t('editLabel')}
                      </button>
                    )}
                    <button
                      className="text-xs text-[var(--info-text)] hover:underline disabled:opacity-50"
                      disabled={resendInvite.isPending}
                      onClick={() =>
                        resendInvite.mutate(invite.id, {
                          onSuccess: () => toast.success(t('inviteResentToast')),
                          onError: (err) => toast.error(getApiErrorMessage(err, t('inviteResendFailed'))),
                        })
                      }
                    >
                      {t('resendLabel')}
                    </button>
                    <button
                      className="text-xs text-[var(--danger-text)] hover:underline disabled:opacity-50"
                      disabled={cancelInvite.isPending}
                      onClick={() => {
                        if (!window.confirm(t('inviteCancelConfirm', { name: name || ltr(invite.email) }))) return
                        cancelInvite.mutate(invite.id, {
                          onSuccess: () => toast.success(t('inviteCancelledToast')),
                          onError: (err) => toast.error(getApiErrorMessage(err, t('inviteCancelFailed'))),
                        })
                      }}
                    >
                      {t('cancelInviteLabel')}
                    </button>
                  </div>
                </PermissionGuard>
              </div>
            )
          })}
        </div>
      </section>
      )}

      {/* Suspended Staff */}
      {showsStatus('suspended') && (suspendedStaff.length > 0 || statusFilter === 'suspended') && (
        <section>
          <h2 className="text-lg font-semibold mb-3">{t('suspendedStaffLabel')}</h2>
          <div className="space-y-2">
            {suspendedStaff.length === 0 && (
              <p className="text-sm text-[var(--fg-muted)]">{t('noStaffMatchFilters')}</p>
            )}
            {suspendedStaff.map((member) => (
              <StaffRow
                key={member.id}
                member={member}
                assignments={assignmentsByUser.get(member.userId) ?? []}
                dimmed
                actions={
                  <PermissionGuard permission="staff.manage">
                    <button
                      className="text-xs text-[var(--success-text)] hover:underline"
                      onClick={() => activateStaff.mutate(member.id)}
                    >
                      {t('reactivateLabel')}
                    </button>
                  </PermissionGuard>
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* Removed Staff */}
      {showRemoved && (
        <section>
          <h2 className="text-lg font-semibold mb-3">{t('staffStatusRemoved')}</h2>
          <div className="space-y-2">
            {removedStaff.length === 0 && (
              <p className="text-sm text-[var(--fg-muted)]">
                {t(removedLoading ? 'loadingStaffEllipsis' : 'noStaffMatchFilters')}
              </p>
            )}
            {removedStaff.map((member) => (
              <StaffRow
                key={member.id}
                member={member}
                assignments={assignmentsByUser.get(member.userId) ?? []}
                dimmed
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

/** A pending invite in the shape the assignment editor takes (its role grants are the user's). */
function inviteAsMember(invite: StaffInvite): StaffMember {
  return {
    id: invite.id,
    membershipId: invite.id,
    tenantId: invite.tenantId,
    userId: invite.userId ?? '',
    email: invite.email,
    firstName: invite.firstName ?? '',
    lastName: invite.lastName ?? '',
    status: 'pending',
    roles: [],
    invitedAt: invite.invitedAt ?? '',
    createdBy: invite.invitedBy,
  }
}

/** Canonical staff access management destination: /console/permissions/{userId} */
function ManagePermissionsLink({ userId }: { userId: string }) {
  const t = useTranslations('console')
  return (
    <Link
      href={`/console/permissions/${userId}`}
      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--info)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--info-hover)]"
    >
      <Shield className="h-3.5 w-3.5"/>
      {t('managePermissionsLabel')}
      <ChevronRight className="h-3.5 w-3.5"/>
    </Link>
  )
}

function StaffRow({
  member,
  assignments,
  actions,
  dimmed,
}: {
  member: StaffMember
  assignments: import('@/types/rbac-api').RbacAssignment[]
  actions?: ReactNode
  dimmed?: boolean
}) {
  const dt = useDateTime()
  const t = useTranslations('console')
  const lastSeen = dt.format(member.lastSeenAt, 'date')
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-lg border p-3 flex-wrap ${
        dimmed ? 'opacity-70' : ''
      }`}
    >
      <div className="min-w-0">
        <p className="font-medium">
          {member.firstName} {member.lastName}
        </p>
        <p className="text-sm text-[var(--fg-muted)]"><Ltr>{member.email}</Ltr></p>
        <div className="flex gap-1 mt-1 flex-wrap">
          <StaffRoleBadges assignments={assignments} />
        </div>
        {lastSeen && (
          <p className="text-xs text-[var(--fg-muted)] mt-1">
            {t('lastSeenLabel')}: {lastSeen}
          </p>
        )}
      </div>
      <div className="flex items-center gap-3 flex-wrap justify-end">
        <Link
          href={`/console/staff/${member.id}`}
          className="text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] hover:underline"
        >
          {t('viewStaffProfileLabel')}
        </Link>
        <ManagePermissionsLink userId={member.userId} />
        {actions}
      </div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm text-[var(--fg-muted)]">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  )
}
