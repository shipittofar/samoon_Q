/** Money of cancelled orders still to go back, and refunds given per branch. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import en from '@/i18n/locales/en.json'

const getRefundsDue = vi.fn()
const list = vi.fn()
const set = vi.fn()
vi.mock('@/services/admin.service', () => ({ adminService: { getRefundsDue: (...a: unknown[]) => getRefundsDue(...a) } }))
vi.mock('@/api/authorization', () => ({
  listBranchPermissions: (...a: unknown[]) => list(...a),
  setBranchPermission: (...a: unknown[]) => set(...a),
}))

import { RefundsDueNotice } from '@/components/admin/orders/RefundsDueNotice'
import { StaffRefundBranchesSection } from '@/components/admin/StaffRefundBranchesSection'
import { getPermissionsForRole } from '@/services/permission.service'

function show(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}><NextIntlClientProvider locale="en" messages={en}>{ui}</NextIntlClientProvider></QueryClientProvider>,
  )
}

const branch = (can_refund: boolean) => ({ branch_id: 'b', branch_name: 'B', orders: 2, currency: 'IRT', amount: '400', oldest: null, can_refund })
const row = (over = {}) => ({
  permission: 'payments.refund', branch_id: 'a', branch_name: 'North', allowed: false, refused: false,
  given_by_name: null, given_at: null, can_change: true, ...over,
})

beforeEach(() => { getRefundsDue.mockReset(); list.mockReset(); set.mockReset() })

describe('RefundsDueNotice', () => {
  it('says how many and how much, and shows only those on request', async () => {
    getRefundsDue.mockResolvedValue({ orders: 2, totals: [{ currency: 'IRT', amount: '400' }], oldest: null, branches: [branch(true)] })
    const toggle = vi.fn()
    show(<RefundsDueNotice tenantId="t" branchId="b" active={false} onToggle={toggle} />)
    expect(await screen.findByText(/2 cancelled orders/)).toHaveTextContent('400')
    expect(screen.getByText(/choose Refund/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show these orders' }))
    expect(toggle).toHaveBeenCalled()
    expect(getRefundsDue).toHaveBeenCalledWith('t', 'b')
  })

  it('tells someone who may not refund whom to ask, and is silent when nothing is due', async () => {
    getRefundsDue.mockResolvedValueOnce({ orders: 1, totals: [{ currency: 'IRT', amount: '200' }], oldest: null, branches: [branch(false)] })
    const first = show(<RefundsDueNotice tenantId="t" active={false} onToggle={() => {}} />)
    expect(await screen.findByText(/tell the owner/)).toBeInTheDocument()
    first.unmount()
    getRefundsDue.mockResolvedValueOnce({ orders: 0, totals: [], oldest: null, branches: [] })
    show(<RefundsDueNotice tenantId="t" active={false} onToggle={() => {}} />)
    await waitFor(() => expect(getRefundsDue).toHaveBeenCalledTimes(2))
    expect(screen.queryByTestId('refunds-due')).toBeNull()
  })
})

describe('StaffRefundBranchesSection', () => {
  it('gives refunds at one branch, not at the other', async () => {
    const other = row({ branch_id: 'b', branch_name: 'South' })
    list.mockResolvedValue([row(), other])
    set.mockResolvedValue([row({ allowed: true, given_by_name: 'Sara', given_at: '2026-12-24T08:00:00Z' }), other])
    show(<StaffRefundBranchesSection tenantId="t" membershipId="m" />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /North/ }))
    expect(set).toHaveBeenCalledWith('t', 'm', { permission: 'payments.refund', branch_id: 'a', allowed: true })
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /North/ })).toBeChecked())
    expect(screen.getByText(/Given by Sara/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /South/ })).not.toBeChecked()
  })

  it('takes it away again', async () => {
    list.mockResolvedValue([row({ allowed: true, given_by_name: 'Sara', given_at: '2026-12-24T08:00:00Z' })])
    set.mockResolvedValue([row()])
    show(<StaffRefundBranchesSection tenantId="t" membershipId="m" />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /North/ }))
    expect(set).toHaveBeenCalledWith('t', 'm', { permission: 'payments.refund', branch_id: 'a', allowed: false })
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /North/ })).not.toBeChecked())
  })

  it('no role brings it, admin included', () => {
    expect(getPermissionsForRole(['admin', 'manager', 'cashier'])).not.toContain('payments.refund')
    expect(getPermissionsForRole(['admin'])).toContain('payments.process')
  })

  it('is read-only for a manager and for someone who is refused', async () => {
    list.mockResolvedValueOnce([row({ can_change: false })])
    const first = show(<StaffRefundBranchesSection tenantId="t" membershipId="m" />)
    expect(await screen.findByRole('checkbox')).toBeDisabled()
    expect(screen.getByText(/Only the business owner/)).toBeInTheDocument()
    first.unmount()
    list.mockResolvedValueOnce([row({ refused: true })])
    show(<StaffRefundBranchesSection tenantId="t" membershipId="m" />)
    expect(await screen.findByText(/Remove the refusal/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).toBeDisabled()
  })
})
