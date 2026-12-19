/**
 * Branch service area: radius, a region drawn on the map, or a city/region
 * picked by name (stored as a named polygon).
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'
import type { BranchServiceArea, GeoPoint } from '@/types/branch'

const mapProps: { current: { onMapClick?: (p: GeoPoint) => void; polygons?: unknown[] } } = { current: {} }
vi.mock('@/components/maps', () => ({
  MapViewLazy: (props: { onMapClick?: (p: GeoPoint) => void; polygons?: unknown[] }) => {
    mapProps.current = props
    return <div data-testid="area-map" />
  },
}))
vi.mock('@/hooks/verticals', () => ({
  useTenantVertical: () => ({ key: 'restaurant', emoji: '🍽️', defaultServiceArea: { mode: 'visit_only', radiusKm: 5 } }),
}))
const search = vi.fn()
vi.mock('@/services/city-boundary.service', () => ({ cityBoundaryService: { search: (...a: unknown[]) => search(...a) } }))

import { ServiceAreaEditor, serviceAreaKind } from '@/components/console/ServiceAreaEditor'

const CHECKOUT = {} as never
const CIRCLE: BranchServiceArea = { mode: 'delivery', shape: { type: 'circle', radiusKm: 4 } }

function renderEditor(value: BranchServiceArea | null, onChange = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ServiceAreaEditor value={value} checkout={CHECKOUT} latitude={35.7} longitude={51.4} onChange={onChange} />
    </NextIntlClientProvider>,
  )
  return onChange
}

describe('service area shapes', () => {
  beforeEach(() => {
    search.mockReset()
    mapProps.current = {}
  })

  it('tells the shapes apart', () => {
    expect(serviceAreaKind(CIRCLE)).toBe('circle')
    expect(serviceAreaKind({ mode: 'delivery', shape: { type: 'polygon', points: [] } })).toBe('region')
    expect(serviceAreaKind({ mode: 'delivery', shape: { type: 'polygon', points: [], name: 'Tehran' } })).toBe('city')
  })

  it('saves a drawn region once it has three corners', () => {
    const onChange = renderEditor(CIRCLE)
    fireEvent.click(screen.getByRole('radio', { name: 'Draw on the map' }))
    expect(onChange).not.toHaveBeenCalled()
    act(() => mapProps.current.onMapClick?.({ lat: 35.7, lng: 51.3 }))
    act(() => mapProps.current.onMapClick?.({ lat: 35.8, lng: 51.4 }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('At least 3 points are needed before the area is saved.')).toBeInTheDocument()
    act(() => mapProps.current.onMapClick?.({ lat: 35.6, lng: 51.5 }))
    expect(onChange).toHaveBeenLastCalledWith({
      mode: 'delivery',
      shape: { type: 'polygon', points: [{ lat: 35.7, lng: 51.3 }, { lat: 35.8, lng: 51.4 }, { lat: 35.6, lng: 51.5 }] },
    })
  })

  it('saves a picked city as a named polygon', async () => {
    vi.useFakeTimers()
    const points = [{ lat: 35.8, lng: 51.2 }, { lat: 35.8, lng: 51.5 }, { lat: 35.6, lng: 51.4 }]
    search.mockResolvedValue([{ id: 'r:1', name: 'Tehran', displayName: 'Tehran, Iran', points }])
    const onChange = renderEditor(CIRCLE)
    fireEvent.click(screen.getByRole('radio', { name: 'A city or region' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search a city or region' }), { target: { value: 'Tehr' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    vi.useRealTimers()
    expect(search).toHaveBeenCalledWith('Tehr', 'en')
    fireEvent.click(screen.getByRole('button', { name: /Tehran, Iran/ }))
    expect(onChange).toHaveBeenLastCalledWith({ mode: 'delivery', shape: { type: 'polygon', name: 'Tehran', points } })
  })

  it('shows a saved city by name', () => {
    renderEditor({ mode: 'visit_only', shape: { type: 'polygon', name: 'Karaj', points: [{ lat: 1, lng: 1 }, { lat: 2, lng: 1 }, { lat: 2, lng: 2 }] } })
    expect(screen.getByText('Area: all of Karaj')).toBeInTheDocument()
    expect(screen.getByTestId('service-area-summary').textContent).toContain('Karaj')
    expect(mapProps.current.polygons).toHaveLength(1)
  })
})
