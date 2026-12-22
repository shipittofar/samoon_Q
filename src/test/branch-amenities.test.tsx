/** Branch amenities: superuser list per business type, names in the page language. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import fa from '@/i18n/locales/fa.json'
import { renderWithIntl } from '@/test/test-utils'
import { BranchSectionCard } from '@/app/console/branches/BranchSectionCard'
import AmenitiesPage from '@/app/console/platform/amenities/page'
import { collectBranchHeroFeatures } from '@/lib/branch-hero-features'
import {
  amenitiesAdminService,
  amenityKeyOf,
  amenityName,
  keyFromName,
  mockAmenities,
  type AmenityRow,
} from '@/services/amenities.service'
import type { Branch } from '@/types/branch'

const mocks = vi.hoisted(() => ({ update: vi.fn() }))

vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })
  return { default: toast }
})
vi.mock('@/components/maps', () => ({ MapViewLazy: () => <div /> }))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useUpdateBranch: () => ({ mutateAsync: mocks.update, isPending: false }),
  useReverseGeocode: () => ({ mutate: vi.fn() }),
}))

const withQuery = (ui: ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>
)

describe('amenity catalog helpers', () => {
  it('filters by business type and names in the page language', () => {
    const gym = mockAmenities(['gym'], 'en').map((a) => a.key)
    expect(gym).toContain('wifi')
    expect(gym).not.toContain('outdoor_seating')
    expect(mockAmenities(['cafe'], 'fa').find((a) => a.key === 'wifi')?.name).toBe('وای‌فای')
    expect(mockAmenities(undefined, 'ar').length).toBe(6)
  })

  it('matches old free-text values to keys and keeps unknown ones', () => {
    const catalog = mockAmenities(undefined, 'en')
    expect(amenityKeyOf(catalog, 'WiFi')).toBe('wifi')
    expect(amenityKeyOf(catalog, 'Outdoor Seating')).toBe('outdoor_seating')
    expect(amenityKeyOf(catalog, 'Rooftop')).toBeNull()
    expect(amenityName(catalog, 'pet_friendly')).toBe('Pet Friendly')
    expect(amenityName(catalog, 'Rooftop')).toBe('Rooftop')
    expect(keyFromName(' Prayer room! ')).toBe('prayer_room')
  })

  it('hero chips use the amenity names', () => {
    const catalog = mockAmenities(undefined, 'fa')
    const features = collectBranchHeroFeatures({ cuisines: [], amenities: ['wifi', 'Rooftop'] }, (v) => amenityName(catalog, v))
    expect(features.map((f) => f.name)).toEqual(['وای‌فای', 'Rooftop'])
  })
})

const branch = {
  id: 'b1', tenantId: 't1', name: 'Main', slug: 'main', type: 'physical', status: 'active', isDefault: true,
  currency: 'IRR', language: 'fa', timeZone: 'Asia/Tehran', marketplaceVisible: true,
  location: { address: '1 First Street', city: 'Tehran', country: 'IR', postalCode: '111', latitude: 35.7, longitude: 51.4 },
  contact: { phone_number: '', email: '', website: '' },
  checkout: {
    orderingEnabled: true,
    orderTypes: { delivery: true, pickup: true, dineIn: false, default: 'pickup' },
    payments: { cash: true, card: false, default: 'cash' },
    delivery: { sameDay: true, scheduled: false, contactless: false, radius: 5 },
  },
  reservationsEnabled: true, maxCapacity: 40, cuisines: [], amenities: ['WiFi', 'Rooftop'], businessHours: [],
} as unknown as Branch

describe('branch features section', () => {
  beforeEach(() => mocks.update.mockReset().mockResolvedValue(branch))

  it('shows names in the page language and offers only the business type’s amenities', async () => {
    render(
      <NextIntlClientProvider locale="fa" messages={fa}>
        {withQuery(<BranchSectionCard section="features" branch={branch} canEdit showCuisines={false} businessTypes={['gym']} />)}
      </NextIntlClientProvider>,
    )
    const card = within(screen.getByTestId('branch-section-features'))
    expect(card.getByText('وای‌فای')).toBeTruthy()
    expect(card.getByText('Rooftop')).toBeTruthy()

    fireEvent.click(card.getAllByRole('button')[0]!)
    const wifi = card.getByRole('button', { name: 'وای‌فای' })
    expect(wifi.getAttribute('aria-pressed')).toBe('true')
    expect(card.queryByRole('button', { name: 'فضای باز' })).toBeNull()
    fireEvent.click(card.getByRole('button', { name: 'پارکینگ' }))
    fireEvent.submit(wifi.closest('form')!)
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    const sent = JSON.stringify(mocks.update.mock.calls[0])
    expect(sent).toContain('"amenities":["wifi","Rooftop","parking"]')
  })
})

const ROWS: AmenityRow[] = [
  { id: 1, key: 'wifi', icon: 'wifi', business_types: ['cafe', 'gym'], names: { fa: 'وای‌فای', en: 'Wi-Fi', ar: 'واي فاي' }, missing: [], is_active: true, sort_order: 0 },
  { id: 2, key: 'showers', icon: '', business_types: ['gym'], names: { en: 'Showers' }, missing: ['fa', 'ar'], is_active: true, sort_order: 1 },
]

describe('superuser amenities page', () => {
  beforeEach(() => {
    vi.spyOn(amenitiesAdminService, 'list').mockResolvedValue(ROWS)
  })

  it('lists amenities, shows missing languages, and fills them with AI', async () => {
    const translate = vi.spyOn(amenitiesAdminService, 'translate').mockResolvedValue({
      translated: 1,
      results: [ROWS[0]!, { ...ROWS[1]!, names: { en: 'Showers', fa: 'دوش', ar: 'دش' }, missing: [] }],
    })
    renderWithIntl(withQuery(<AmenitiesPage />))
    const showers = await screen.findByTestId('amenity-showers')
    expect(within(showers).getAllByText('Not translated')).toHaveLength(2)
    expect(within(showers).getByText('Gym')).toBeTruthy()

    fireEvent.click(within(showers).getByRole('button', { name: /Translate with AI/ }))
    await waitFor(() => expect(translate).toHaveBeenCalledWith([2]))
    await waitFor(() => expect(within(screen.getByTestId('amenity-showers')).queryByText('Not translated')).toBeNull())
    expect(within(screen.getByTestId('amenity-showers')).getByText('دش')).toBeTruthy()
  })

  it('adds an amenity with a key made from the English name', async () => {
    const create = vi.spyOn(amenitiesAdminService, 'create').mockResolvedValue({
      id: 3, key: 'prayer_room', icon: '', business_types: ['clinic'], names: { en: 'Prayer room' }, missing: ['fa', 'ar'], is_active: true, sort_order: 2,
    })
    renderWithIntl(withQuery(<AmenitiesPage />))
    await screen.findByTestId('amenity-wifi')
    fireEvent.click(screen.getByRole('button', { name: /Add amenity/ }))
    fireEvent.change(screen.getByLabelText('English'), { target: { value: 'Prayer room' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Clinic' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith({
      key: 'prayer_room', icon: '', names: { en: 'Prayer room' }, business_types: ['clinic'], is_active: true,
    }))
    expect(await screen.findByTestId('amenity-prayer_room')).toBeTruthy()
  })

  it('reorders with the arrows', async () => {
    const reorder = vi.spyOn(amenitiesAdminService, 'reorder').mockResolvedValue([ROWS[1]!, ROWS[0]!])
    renderWithIntl(withQuery(<AmenitiesPage />))
    const showers = await screen.findByTestId('amenity-showers')
    fireEvent.click(within(showers).getByRole('button', { name: 'Move up' }))
    await waitFor(() => expect(reorder).toHaveBeenCalledWith([2, 1]))
  })
})
