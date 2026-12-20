/**
 * Branch service area: the whole city by default; the owner may only add a
 * part outside it or take a part of it away. No circle / shape choice.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'
import type { BranchServiceArea, GeoPoint } from '@/types/branch'
import { isInServiceArea, resolveBranchServiceArea, serviceAreaForSave } from '@/lib/geo'

type MapProps = { onMapClick?: (p: GeoPoint) => void; polygons?: { id: string }[]; circles?: unknown[] }
const mapProps: { current: MapProps } = { current: {} }
vi.mock('@/components/maps', () => ({
  MapViewLazy: (props: MapProps) => {
    mapProps.current = props
    return <div data-testid="area-map" />
  },
}))
const VERTICAL = { key: 'restaurant', emoji: '🍽️', defaultServiceArea: { mode: 'visit_only', radiusKm: 5 } }
vi.mock('@/hooks/verticals', () => ({ useTenantVertical: () => VERTICAL }))

// A square "city" around (35.7, 51.4).
const BORDER: GeoPoint[] = [
  { lat: 35.6, lng: 51.3 },
  { lat: 35.6, lng: 51.5 },
  { lat: 35.8, lng: 51.5 },
  { lat: 35.8, lng: 51.3 },
]
const borders = { data: new Map<number, GeoPoint[]>([[7, BORDER]]) as Map<number, GeoPoint[]> | undefined, isLoading: false }
vi.mock('@/hooks/city-areas', () => ({ useCityAreas: () => borders }))

import { ServiceAreaEditor } from '@/components/console/ServiceAreaEditor'

const CHECKOUT = { orderTypes: { delivery: true }, delivery: { radius: 9 } } as never

function renderEditor(value: BranchServiceArea | null, opts: { city?: string; savedCity?: string; areaId?: number | null } = {}) {
  const onChange = vi.fn()
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ServiceAreaEditor
        value={value}
        checkout={CHECKOUT}
        latitude={35.7}
        longitude={51.4}
        city={opts.city ?? 'Tehran'}
        cityAreaCity={opts.savedCity ?? 'Tehran'}
        cityAreaId={opts.areaId === undefined ? 7 : opts.areaId}
        onChange={onChange}
      />
    </NextIntlClientProvider>,
  )
  return onChange
}

const tapCorners = (points: GeoPoint[]) => {
  for (const p of points) act(() => mapProps.current.onMapClick?.(p))
}

describe('service area editor', () => {
  beforeEach(() => {
    mapProps.current = {}
    borders.data = new Map([[7, BORDER]])
    borders.isLoading = false
  })

  it('shows the whole city with no shape choice', () => {
    renderEditor(null)
    expect(screen.queryByText(/radius around/i)).toBeNull()
    expect(screen.queryByRole('radio', { name: /draw on the map/i })).toBeNull()
    expect(screen.getByTestId('service-area-summary').textContent).toBe('Delivery across all of Tehran')
    expect(mapProps.current.polygons?.map((p) => p.id)).toEqual(['city'])
    expect(mapProps.current.circles).toEqual([])
  })

  it('adds a drawn part outside the city once it has three corners', () => {
    const onChange = renderEditor(null)
    fireEvent.click(screen.getByRole('button', { name: /add a part outside the city/i }))
    tapCorners([{ lat: 35.9, lng: 51.4 }, { lat: 35.9, lng: 51.6 }])
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled()
    tapCorners([{ lat: 36, lng: 51.5 }])
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onChange).toHaveBeenLastCalledWith({
      mode: 'delivery',
      shape: { type: 'city', add: [[{ lat: 35.9, lng: 51.4 }, { lat: 35.9, lng: 51.6 }, { lat: 36, lng: 51.5 }]] },
    })
  })

  it('takes a part away and can go back to the whole city', () => {
    const part = [{ lat: 35.65, lng: 51.35 }, { lat: 35.65, lng: 51.4 }, { lat: 35.7, lng: 51.4 }]
    const onChange = renderEditor({ mode: 'delivery', shape: { type: 'city', remove: [part] } })
    expect(screen.getByTestId('service-area-summary').textContent).toBe('Delivery across all of Tehran, except 1 part')
    expect(mapProps.current.polygons?.map((p) => p.id)).toEqual(['city', 'remove-0'])
    fireEvent.click(screen.getByRole('button', { name: /back to the whole city/i }))
    // The usual mode and no parts is no edit at all.
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('cancelling a drawing saves nothing', () => {
    const onChange = renderEditor(null)
    fireEvent.click(screen.getByRole('button', { name: /take a part of the city away/i }))
    tapCorners(BORDER.slice(0, 3))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByTestId('service-area-drawing')).toBeNull()
  })

  it('offers to replace an older circle with the whole city', () => {
    const onChange = renderEditor({ mode: 'delivery', shape: { type: 'circle', radiusKm: 4 } })
    expect(screen.getByTestId('service-area-legacy').textContent).toContain('4 km')
    expect(screen.queryByRole('button', { name: /add a part/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /whole of tehran/i }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('says when the city changed and is not saved yet', () => {
    renderEditor(null, { city: 'Karaj' })
    expect(screen.getByRole('status').textContent).toContain('Karaj')
    expect(screen.queryByRole('button', { name: /add a part/i })).toBeNull()
  })

  it('falls back to the delivery radius while the border is unknown', () => {
    borders.data = new Map()
    renderEditor(null)
    expect(screen.getByRole('status').textContent).toContain('9 km')
    expect(mapProps.current.circles).toHaveLength(1)
  })
})

describe('whole-city area rule', () => {
  const center = { lat: 35.7, lng: 51.4 }
  const hole = [{ lat: 35.65, lng: 51.35 }, { lat: 35.65, lng: 51.45 }, { lat: 35.75, lng: 51.45 }, { lat: 35.75, lng: 51.35 }]
  const extra = [{ lat: 35.8, lng: 51.4 }, { lat: 35.9, lng: 51.4 }, { lat: 35.9, lng: 51.45 }]
  const area = resolveBranchServiceArea(
    { serviceArea: { mode: 'delivery', shape: { type: 'city', add: [extra], remove: [hole] } }, checkout: {} as never, cityArea: BORDER, city: 'Tehran' },
    VERTICAL as never,
  )

  it('is the city border with the owner’s parts', () => {
    expect(area.shape).toMatchObject({ type: 'city', border: BORDER, name: 'Tehran' })
    expect(isInServiceArea(area, center, { lat: 35.62, lng: 51.32 })).toBe(true) // inside the city
    expect(isInServiceArea(area, center, { lat: 35.7, lng: 51.4 })).toBe(false) // taken away
    expect(isInServiceArea(area, center, { lat: 35.85, lng: 51.42 })).toBe(true) // added
    expect(isInServiceArea(area, center, { lat: 36.5, lng: 52 })).toBe(false) // elsewhere
  })

  it('needs no edit for a branch to serve its city', () => {
    const plain = resolveBranchServiceArea({ checkout: {} as never, cityArea: BORDER }, VERTICAL as never)
    expect(plain).toMatchObject({ mode: 'visit_only', shape: { type: 'city', border: BORDER } })
  })

  it('saves only the owner’s edit', () => {
    expect(serviceAreaForSave(area)).toEqual({ mode: 'delivery', shape: { type: 'city', add: [extra], remove: [hole] } })
  })
})
