import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import fa from '@/i18n/locales/fa.json'
import { distanceToPolygonKm, isInRegion, polygonCenter } from '@/lib/geo'
import { sameCity } from '@/data/cities'
import { useLocationStore } from '@/stores/location-store'
import { WherePanel } from '@/components/location/WherePanel'
import { readGuestHistory } from '@/lib/search-history'
import type { UseUserLocationResult } from '@/hooks/location'

const search = vi.fn()
vi.mock('@/services/city-boundary.service', () => ({ cityBoundaryService: { search: (...a: unknown[]) => search(...a) } }))
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/components/location/LocationPickerModal', () => ({ LocationPickerModal: () => null }))
// A real element (the shared mock returns a DOM node React can't render).
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, 'data-testid': testId }: { src: string; 'data-testid'?: string }) => <img src={src} alt="" data-testid={testId} />,
}))

// A ~10 km square around central Tehran.
const SQUARE = [
  { lat: 35.65, lng: 51.33 },
  { lat: 35.65, lng: 51.44 },
  { lat: 35.74, lng: 51.44 },
  { lat: 35.74, lng: 51.33 },
]

describe('city region geometry', () => {
  it('is 0 km inside and measures the gap to the border outside', () => {
    expect(distanceToPolygonKm({ lat: 35.7, lng: 51.39 }, SQUARE)).toBe(0)
    // ~0.01° of latitude south of the bottom edge ≈ 1.1 km
    const d = distanceToPolygonKm({ lat: 35.64, lng: 51.39 }, SQUARE)
    expect(d).toBeGreaterThan(1)
    expect(d).toBeLessThan(1.3)
  })

  it('keeps "the city and around it": inside, or within the margin', () => {
    expect(isInRegion({ lat: 35.64, lng: 51.39 }, SQUARE, 3)).toBe(true)
    expect(isInRegion({ lat: 35.5, lng: 51.39 }, SQUARE, 3)).toBe(false) // ~16 km away
  })

  it('finds a centre for the border', () => {
    const c = polygonCenter(SQUARE)!
    expect(c.lat).toBeCloseTo(35.695, 3)
    expect(c.lng).toBeCloseTo(51.385, 3)
  })
})

describe('sameCity', () => {
  it('matches a city stored in either language', () => {
    expect(sameCity('Tehran', 'تهران')).toBe(true)
    expect(sameCity('ramsar', 'رامسر')).toBe(true)
    expect(sameCity('Tehran', 'Karaj')).toBe(false)
    expect(sameCity('', 'Tehran')).toBe(false)
  })
})

describe('WherePanel', () => {
  const loc = {} as UseUserLocationResult
  beforeEach(() => {
    search.mockReset()
    localStorage.clear()
    useLocationStore.getState()._reset()
  })

  const renderPanel = (onClose = vi.fn(), onEverywhere = vi.fn()) =>
    render(
      <NextIntlClientProvider locale="fa" messages={fa}>
        <WherePanel open onClose={onClose} loc={loc} businessCities={['Tehran', 'Ramsar']} cityCenter={() => null} onEverywhere={onEverywhere} />
      </NextIntlClientProvider>,
      // The panel's recent places use React Query, as under the app's providers.
      { wrapper: ({ children }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider> },
    )

  it('offers each city once, in Persian, without typing', () => {
    renderPanel()
    expect(screen.getAllByRole('button', { name: 'تهران' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Tehran' })).toBeNull()
    expect(screen.getByRole('button', { name: 'رامسر' })).toBeInTheDocument()
  })

  it('choosing a city stores its border so results stay inside it', async () => {
    search.mockResolvedValue([{ id: 'r', name: 'رامسر', displayName: 'رامسر، مازندران', points: SQUARE }])
    const onClose = vi.fn()
    renderPanel(onClose)
    fireEvent.click(screen.getByRole('button', { name: 'رامسر' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const manual = useLocationStore.getState().manual!
    expect(manual.city).toBe('رامسر')
    expect(manual.border).toHaveLength(4)
    expect(manual.point.lat).toBeCloseTo(35.695, 3)
    // A guest's recent places live in a cookie on this device.
    expect(readGuestHistory('place', 'where').map((e) => e.label)).toEqual(['رامسر'])
  })

  it('searches the list as the customer types', async () => {
    search.mockResolvedValue([])
    renderPanel()
    await act(async () => {
      fireEvent.change(screen.getByTestId('where-input'), { target: { value: 'شیر' } })
    })
    expect(screen.getByRole('option', { name: /شیراز/ })).toBeInTheDocument()
  })

  it('"everywhere" lifts the place limit', () => {
    const onEverywhere = vi.fn()
    renderPanel(vi.fn(), onEverywhere)
    fireEvent.click(screen.getByTestId('where-all'))
    expect(onEverywhere).toHaveBeenCalled()
  })
})

describe('placeholder picture per business type', () => {
  it('draws the type when no picture is set, and uses the superuser picture when there is one', async () => {
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
    const { TypePlaceholder } = await import('@/components/marketplace/TypePlaceholder')
    const { TYPE_PICTURES_KEY } = await import('@/hooks/useTypePictures')
    const client = new QueryClient()
    client.setQueryData(TYPE_PICTURES_KEY, {})
    const view = render(
      <QueryClientProvider client={client}>
        <TypePlaceholder businessTypes={['cafe']} />
      </QueryClientProvider>,
    )
    expect(screen.getByTestId('type-placeholder')).toHaveAttribute('data-type', 'cafe')
    expect(screen.getByTestId('type-placeholder').textContent).toBe('☕')

    // With a superuser picture for cafés the drawing gives way to it.
    act(() => client.setQueryData(TYPE_PICTURES_KEY, { cafe: 'https://cdn.test/cafe.png' }))
    // React Query tells its readers on the next tick.
    await waitFor(() => expect(screen.queryByTestId('type-placeholder')).toBeNull())
    expect(screen.getByTestId('type-picture')).toHaveAttribute('src', 'https://cdn.test/cafe.png')
    view.unmount()
  })
})
