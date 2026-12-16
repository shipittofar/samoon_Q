/** Branch editing: the location bug, saving only what changed, and the in-place editors. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderWithIntl } from '@/test/test-utils'
import { BranchSectionCard } from '@/app/console/branches/BranchSectionCard'
import { BRANCH_TABS } from '@/app/console/branches/branch-sections'
import { BRANCH_SECTIONS, branchFormPatch, branchToFormInput, type BranchSection } from '@/types/branch-form'
import type { Branch } from '@/types/branch'

type Geo = { formatted_address: string; city: string; country: string; postal_code: string }
const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  lookup: vi.fn(),
  pick: { latitude: 35.70123456789012, longitude: 51.40987654321098 },
}))

vi.mock('@/components/address/MapSelector', () => ({
  MapSelector: ({ latitude, longitude, onChange }: { latitude: number | null; longitude: number | null; onChange: (p: unknown) => void }) => (
    <button type="button" data-testid="map" onClick={() => onChange(mocks.pick)}>{`${latitude},${longitude}`}</button>
  ),
}))
vi.mock('@/components/maps', () => ({ MapViewLazy: () => <div data-testid="pin-map" /> }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useUpdateBranch: () => ({ mutateAsync: mocks.update, isPending: false }),
  useReverseGeocode: () => ({ mutate: mocks.lookup }),
}))

const branch = {
  id: 'b1', tenantId: 't1', name: 'Main', slug: 'main', type: 'physical', status: 'active', isDefault: true,
  description: 'Old text', currency: 'IRR', language: 'fa', timeZone: 'Asia/Tehran', marketplaceVisible: true,
  location: { address: '1 First Street', city: 'Tehran', country: 'IR', postalCode: '111', latitude: 35.7, longitude: 51.4 },
  contact: { phone_number: '+982112345678', email: 'a@example.com', website: '' },
  checkout: {
    orderingEnabled: true,
    orderTypes: { delivery: true, pickup: true, dineIn: false, default: 'pickup' },
    payments: { cash: true, card: false, default: 'cash' },
    delivery: { sameDay: true, scheduled: false, contactless: false, radius: 5 },
  },
  reservationsEnabled: true, maxCapacity: 40, cuisines: [], amenities: ['WiFi'], businessHours: [],
} as unknown as Branch

function renderSection(section: BranchSection, canEdit = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithIntl(
    <QueryClientProvider client={qc}>
      <BranchSectionCard section={section} branch={branch} canEdit={canEdit} showCuisines={false} />
    </QueryClientProvider>,
  )
  return within(screen.getByTestId(`branch-section-${section}`))
}
const open = (card: ReturnType<typeof within>) => fireEvent.click(card.getByRole('button', { name: /^Edit / }))
const save = (card: ReturnType<typeof within>) => fireEvent.click(card.getByRole('button', { name: /^save changes$/i }))
const answerLookup = (found: Geo) => act(() => mocks.lookup.mock.calls[0][1].onSuccess(found))
const FOUND: Geo = { formatted_address: '9 Other Road', city: 'Tehran', country: 'Iran', postal_code: '999' }

beforeEach(() => {
  mocks.update.mockReset().mockResolvedValue(branch)
  mocks.lookup.mockReset()
})

describe('what is sent', () => {
  const initial = branchToFormInput(branch)

  it('nothing when nothing changed', () => {
    expect(branchFormPatch(initial, initial)).toEqual({})
  })

  it('only the section that changed', () => {
    const patch = branchFormPatch({ ...initial, description: 'New' }, initial)
    expect(patch.description).toBe('New')
    expect(patch).not.toHaveProperty('location')
    expect(patch).not.toHaveProperty('checkout')
  })

  it('emptied fields as empty, so the server clears them', () => {
    const patch = branchFormPatch({ ...initial, description: '', postalCode: '', maxCapacity: undefined }, initial)
    expect(patch.description).toBe('')
    expect(patch.location).toMatchObject({ postalCode: '' })
    expect(patch.maxCapacity).toBeNull()
  })
})

describe('location section', () => {
  it('moves the pin before the address lookup answers, and saves 6 decimals', async () => {
    const card = renderSection('location')
    open(card)
    fireEvent.click(card.getByTestId('map'))
    expect(card.getByTestId('map')).toHaveTextContent('35.701235,51.409877')
    save(card)
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1))
    expect(mocks.update.mock.calls[0][0].payload.location).toMatchObject({ latitude: 35.701235, longitude: 51.409877 })
  })

  it('a late lookup answer does not overwrite what was typed meanwhile', () => {
    const card = renderSection('location')
    open(card)
    fireEvent.click(card.getByTestId('map'))
    const address = card.getByLabelText(/address/i)
    fireEvent.change(address, { target: { value: '2 Typed Street' } })
    answerLookup(FOUND)
    expect(address).toHaveValue('2 Typed Street')
    expect(card.getByTestId('map')).toHaveTextContent('35.701235,51.409877')
    fireEvent.click(card.getByRole('button', { name: 'Use this one' }))
    expect(address).toHaveValue('9 Other Road')
  })

  it('shows a country stored as a code by its name', () => {
    expect(renderSection('location').getByText('Iran')).toBeInTheDocument()
  })
})

describe('in-place editing on the branch page', () => {
  it('every section belongs to one tab and can be opened', () => {
    expect(Object.values(BRANCH_TABS).flat().sort()).toEqual([...BRANCH_SECTIONS].sort())
  })

  it.each([...BRANCH_SECTIONS])('%s opens with save and cancel, and cancel closes it', (section) => {
    const card = renderSection(section)
    open(card)
    expect(card.getByRole('button', { name: /^save changes$/i })).toBeDisabled()
    fireEvent.click(card.getByRole('button', { name: 'Cancel' }))
    expect(card.getByRole('button', { name: /^Edit / })).toHaveFocus()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('has no edit button without the permission', () => {
    expect(renderSection('basics', false).queryByRole('button', { name: /^Edit / })).toBeNull()
  })

  it('refuses an empty name, then saves and closes', async () => {
    const card = renderSection('basics')
    open(card)
    const name = card.getByLabelText(/^name/i)
    fireEvent.change(name, { target: { value: '' } })
    save(card)
    expect(mocks.update).not.toHaveBeenCalled()
    expect(name).toHaveFocus()
    fireEvent.change(name, { target: { value: 'Second' } })
    save(card)
    await waitFor(() => expect(card.getByRole('button', { name: /^Edit / })).toBeInTheDocument())
    expect(mocks.update.mock.calls[0][0]).toMatchObject({ id: 'b1', payload: { name: 'Second' } })
  })

  it('stays open with the text kept when the save fails', async () => {
    mocks.update.mockRejectedValueOnce(new Error('x'))
    const card = renderSection('basics')
    open(card)
    fireEvent.change(card.getByLabelText(/^name/i), { target: { value: 'Second' } })
    save(card)
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    await waitFor(() => expect(card.getByRole('button', { name: /^save changes$/i })).toBeEnabled())
    expect(card.getByLabelText(/^name/i)).toHaveValue('Second')
  })
})
