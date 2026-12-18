import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderWithIntl } from '@/test/test-utils'
import { BranchHoursEditor } from '@/components/admin/BranchHoursEditor'
import { useBranchHoursDraft } from '@/hooks/use-branch-hours-draft'
import { savedHours, sameHours, starterHours, weekFor, wrongDays } from '@/lib/branch-hours-form'
import { featureFlagsPatch, modulesFromTenant, offeredModules } from '@/lib/business-modules'
import { branchManagementService } from '@/services/branch.service'
import type { Tenant } from '@/types'
import type { Branch } from '@/types/branch'

const branch = (id: string, name: string, businessHours = starterHours()) =>
  ({ id, name, tenantId: 't1', businessHours, location: { city: 'Tehran' } }) as unknown as Branch

const tenant = (featureFlags: Record<string, boolean>) =>
  ({ id: 't1', businessTypes: ['cafe'], settings: { featureFlags } }) as unknown as Tenant

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

beforeEach(() => vi.restoreAllMocks())

describe('branch hours form', () => {
  it('starts the Persian week on Saturday', () => {
    expect(weekFor('fa')[0]).toBe('Saturday')
    expect(weekFor('fa')).toHaveLength(7)
    expect(weekFor('en')[0]).toBe('Monday')
  })

  it('a day the server leaves out is closed; no hours at all stays empty', () => {
    const hours = savedHours(branch('a', 'A', [{ day: 'Monday', open: '08:00:00', close: '20:00:00', isClosed: false }]))
    expect(hours.find((h) => h.day === 'Monday')).toMatchObject({ open: '08:00', close: '20:00', isClosed: false })
    expect(hours.find((h) => h.day === 'Friday')?.isClosed).toBe(true)
    expect(savedHours(branch('a', 'A', []))).toEqual([])
  })

  it('finds days with a missing time (closing after midnight is fine), and ignores times of closed days', () => {
    const hours = starterHours()
    hours[0] = { ...hours[0], open: '23:00' }
    expect(wrongDays(hours)).toEqual([])
    hours[0] = { ...hours[0], close: '' }
    expect(wrongDays(hours)).toEqual(['Monday'])
    const closed = starterHours().map((h) => ({ ...h, isClosed: true }))
    expect(wrongDays(closed)).toEqual([])
    expect(sameHours(closed, closed.map((h) => ({ ...h, open: '01:00' })))).toBe(true)
  })
})

describe('useBranchHoursDraft', () => {
  it('saves only the changed branches, and only their hours', async () => {
    vi.spyOn(branchManagementService, 'getTenantsBranches').mockResolvedValue([branch('a', 'A'), branch('b', 'B')])
    const update = vi.spyOn(branchManagementService, 'updateBranch').mockImplementation(async (id) => branch(id, id))
    const { result } = renderHook(() => useBranchHoursDraft('t1'), { wrapper })
    await waitFor(() => expect(result.current.rows).toHaveLength(2))
    expect(result.current.dirty).toBe(false)

    const next = starterHours().map((h) => ({ ...h, close: '23:00' }))
    act(() => result.current.setHours('b', next))
    expect(result.current.dirty).toBe(true)
    await act(() => result.current.save())
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('b', 't1', { businessHours: next })
  })

  it('keeps what is unsaved when a branch fails', async () => {
    vi.spyOn(branchManagementService, 'getTenantsBranches').mockResolvedValue([branch('a', 'A'), branch('b', 'B')])
    vi.spyOn(branchManagementService, 'updateBranch').mockImplementation(async (id) => {
      if (id === 'b') throw new Error('nope')
      return branch(id, id)
    })
    const { result } = renderHook(() => useBranchHoursDraft('t1'), { wrapper })
    await waitFor(() => expect(result.current.rows).toHaveLength(2))
    act(() => result.current.copyToAll(starterHours().map((h) => ({ ...h, open: '10:00' }))))
    await act(async () => { await expect(result.current.save()).rejects.toThrow('nope') })
    expect(result.current.rows.find((r) => r.branch.id === 'b')?.changed).toBe(true)
  })
})

describe('BranchHoursEditor', () => {
  it('copies one branch to all', async () => {
    const copyToAll = vi.fn()
    const rows = ['a', 'b'].map((id) => ({ branch: branch(id, id.toUpperCase()), hours: starterHours(), changed: false }))
    renderWithIntl(
      <BranchHoursEditor
        draft={{ rows, isLoading: false, isError: false, copyToAll, setHours: vi.fn() } as never}
      />,
    )
    const buttons = screen.getAllByRole('button', { name: 'Use for all branches' })
    expect(buttons).toHaveLength(2)
    await userEvent.setup().click(buttons[0])
    expect(copyToAll).toHaveBeenCalledWith(rows[0].hours)
  })
})

describe('business modules', () => {
  it('a patch keeps every other flag, and nothing is sent when nothing changed', () => {
    const tn = tenant({ 'custom.flag': true, 'reviews.enabled': false })
    const saved = modulesFromTenant(tn)
    expect(saved.reviews).toBe(false)
    expect(featureFlagsPatch(tn, saved, saved)).toBeUndefined()
    expect(featureFlagsPatch(tn, saved, { ...saved, reviews: true })).toEqual({ 'custom.flag': true, 'reviews.enabled': true })
  })

  const keys = (tn: Tenant) => offeredModules(tn, modulesFromTenant(tn)).map((m) => m.key)

  it('offers core pages only to bring them back', () => {
    expect(keys(tenant({}))).not.toContain('staff')
    expect(keys(tenant({ 'admin.staff.enabled': false }))).toContain('staff')
  })

  it('offers only what this kind of business has', () => {
    expect(keys(tenant({}))).toContain('ordering')
    const salon = { ...tenant({}), businessTypes: ['beauty_salon'] } as unknown as Tenant
    expect(keys(salon)).not.toContain('ordering')
    expect(keys(salon)).toContain('loyalty')
  })
})
