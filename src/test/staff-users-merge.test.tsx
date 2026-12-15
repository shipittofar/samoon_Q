import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ReactNode } from 'react'

const member = (id: string, firstName: string, status: string) => ({
  id, membershipId: id, userId: `u-${id}`, tenantId: 't1', firstName, lastName: 'X',
  email: `${firstName.toLowerCase()}@x.test`, status, roles: [], invitedAt: '', createdBy: '',
})
const grant = (id: string, role: string) => ({
  id: `a-${id}`, userId: `u-${id}`, role, status: 'active', allLocations: true, locations: [],
})
const useStaffPage = vi.fn((tenantId: string) => ({
  data: tenantId ? { count: 1, results: [member('4', 'Dara', 'removed')] } : undefined,
  isLoading: false,
}))
const { mutation } = vi.hoisted(() => ({ mutation: () => ({ mutate: () => {}, isPending: false }) }))

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }))
vi.mock('@/i18n/hooks', () => ({ useDateTime: () => ({ format: () => '' }) }))
vi.mock('@/hooks', () => ({
  useStaff: () => ({
    data: [member('1', 'Anna', 'active'), member('2', 'Babak', 'active'), member('3', 'Cyrus', 'suspended')],
    isLoading: false,
  }),
  useStaffPage: (tenantId: string) => useStaffPage(tenantId),
  useInvites: () => ({ data: [{ ...member('5', 'Elham', 'pending') }], isLoading: false }),
  useAssignments: () => ({ data: { results: [grant('1', 'waiter'), grant('2', 'cashier'), grant('5', 'waiter')] } }),
  useSuspendStaff: mutation, useActivateStaff: mutation, useRemoveStaff: mutation,
  useCancelInvite: mutation, useResendInvite: mutation, useTransferOwnership: mutation,
  useSelectedBranch: () => null, useBranchState: () => 'empty',
  usePermission: () => true, useConsoleTenantId: () => 't1',
}))
vi.mock('@/components/auth/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('@/components/admin/RealtimeDashboardWidgets', () => ({ BranchContextIndicator: () => null }))
vi.mock('@/components/admin/StaffInviteModal', () => ({ StaffInviteModal: () => null }))
vi.mock('@/components/admin/StaffEditAssignmentModal', () => ({ StaffEditAssignmentModal: () => null }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}))

import StaffManagementPage from '@/app/console/staff/page'
import { staffService } from '@/services/staff.service'

const shown = () =>
  ['Anna', 'Babak', 'Cyrus', 'Dara', 'Elham'].filter((name) => screen.queryByText(`${name} X`))

describe('staff page after the users page merged into it', () => {
  beforeEach(() => {
    useStaffPage.mockClear()
    render(<StaffManagementPage />)
  })

  it('lists active, invited and suspended people, with a profile link', () => {
    expect(shown()).toEqual(['Anna', 'Babak', 'Cyrus', 'Elham'])
    expect(document.querySelector('a[href="/console/staff/1"]')).not.toBeNull()
  })

  it('searches by name or email', () => {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ANNA@' } })
    expect(shown()).toEqual(['Anna'])
  })

  it('filters by role, invitations included', () => {
    fireEvent.change(screen.getByLabelText('rolesTabLabel'), { target: { value: 'waiter' } })
    expect(shown()).toEqual(['Anna', 'Elham'])
  })

  it('filters by status and loads removed people only when asked', () => {
    const status = screen.getByLabelText('tableHeaders.status')
    fireEvent.change(status, { target: { value: 'suspended' } })
    expect(shown()).toEqual(['Cyrus'])
    expect(useStaffPage).not.toHaveBeenCalledWith('t1')
    fireEvent.change(status, { target: { value: 'removed' } })
    expect(shown()).toEqual(['Dara'])
  })
})

it('getStaff follows every page', async () => {
  const spy = vi.spyOn(staffService, 'listStaffPage').mockImplementation(async (_tenant, params) => ({
    count: 2,
    next: params?.page === 1 ? 'next' : null,
    previous: null,
    results: [member(String(params?.page), 'P', 'active')] as never,
  }))
  expect((await staffService.getStaff('t1')).map((m) => m.id)).toEqual(['1', '2'])
  spy.mockRestore()
})
