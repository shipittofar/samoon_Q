import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import fa from '@/i18n/locales/fa.json'
import { CITIES, cityName, findCity } from '@/data/cities'
import { CitySelect, ProvinceSelect, TimeZoneSelect, countryCodeOf } from '@/components/address/CitySelect'
import { isValidTimeZone } from '@/lib/datetime'
import type { GeoCity } from '@/services/geo.service'

const geo = { provinces: vi.fn(), cities: vi.fn(), citiesByIds: vi.fn() }
vi.mock('@/services/geo.service', () => ({
  geoService: {
    provinces: (...a: unknown[]) => geo.provinces(...a),
    cities: (...a: unknown[]) => geo.cities(...a),
    citiesByIds: (...a: unknown[]) => geo.citiesByIds(...a),
  },
}))

const withIntl = (ui: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="fa" messages={fa}>{ui}</NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

const city = (id: number, name: string, canonical: string, province: string, timeZone = 'Asia/Tehran'): GeoCity => ({
  id, name, canonical, countryCode: 'IR', provinceCode: province, provinceName: province === 'IR.35' ? 'مازندران' : 'تهران',
  provinceCanonical: province === 'IR.35' ? 'مازندران' : 'تهران', timeZone,
})
const BABOL = city(142363, 'بابل', 'بابل', 'IR.35')
const TEHRAN = city(112931, 'تهران', 'تهران', 'IR.26')

beforeEach(() => {
  geo.provinces.mockReset().mockResolvedValue([
    { code: 'IR.35', name: 'مازندران', canonical: 'مازندران', countryCode: 'IR' },
    { code: 'IR.26', name: 'تهران', canonical: 'تهران', countryCode: 'IR' },
  ])
  geo.cities.mockReset().mockResolvedValue([TEHRAN, BABOL])
  geo.citiesByIds.mockReset().mockResolvedValue([])
})

describe('city list', () => {
  it('gives every fallback city a real time zone', () => {
    for (const [code, cities] of Object.entries(CITIES)) {
      for (const c of cities) expect(isValidTimeZone(c.zone), `${code} ${c.en} ${c.zone}`).toBe(true)
    }
  })

  it('finds a stored city by its Persian or English name', () => {
    expect(findCity('IR', 'تهران')?.en).toBe('Tehran')
    expect(findCity('IR', 'tehran')?.fa).toBe('تهران')
    expect(findCity('IR', 'Atlantis')).toBeNull()
    expect(cityName(findCity('CA', 'Toronto')!, 'fa')).toBe('تورنتو')
  })

  it('reads a country stored by name or code', () => {
    expect(countryCodeOf('Iran')).toBe('IR')
    expect(countryCodeOf('ae')).toBe('AE')
    expect(countryCodeOf('')).toBeNull()
  })
})

describe('CitySelect', () => {
  it("lists the country's cities from the backend and hands back id, canonical name and time zone", async () => {
    const onChange = vi.fn()
    withIntl(<CitySelect id="c" country="Iran" value="" onChange={onChange} />)
    await waitFor(() => expect(geo.cities).toHaveBeenCalledWith(expect.objectContaining({ country: 'IR' }), 'fa'))
    fireEvent.click(document.getElementById('c')!)
    fireEvent.click(await screen.findByRole('option', { name: /بابل/ }))
    expect(onChange).toHaveBeenCalledWith('بابل', expect.objectContaining({ id: 142363, timeZone: 'Asia/Tehran', provinceCanonical: 'مازندران' }))
  })

  it('lists only the chosen province', async () => {
    withIntl(<CitySelect id="c" country="IR" province="IR.35" value="" onChange={() => {}} />)
    await waitFor(() => expect(geo.cities).toHaveBeenCalledWith(expect.objectContaining({ country: 'IR', province: 'IR.35' }), 'fa'))
  })

  it('shows a saved city by its id in the page language', async () => {
    geo.cities.mockResolvedValue([TEHRAN])
    geo.citiesByIds.mockResolvedValue([BABOL])
    withIntl(<CitySelect id="c" country="Iran" value="Babol" cityId={142363} onChange={() => {}} />)
    await waitFor(() => expect(document.getElementById('c')!.textContent).toContain('بابل'))
  })

  it('has no typing box: typing searches every city of the country on the backend', async () => {
    vi.useFakeTimers()
    geo.cities.mockImplementation(async (params: { q?: string }) => (params.q ? [city(1, 'آمل', 'آمل', 'IR.35')] : [TEHRAN]))
    const onChange = vi.fn()
    withIntl(<CitySelect id="c" country="Iran" value="" onChange={onChange} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(document.getElementById('c')!)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'آمل' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    vi.useRealTimers()
    expect(geo.cities).toHaveBeenCalledWith(expect.objectContaining({ country: 'IR', q: 'آمل' }), 'fa')
    fireEvent.click(await screen.findByRole('option', { name: /آمل/ }))
    expect(onChange).toHaveBeenCalledWith('آمل', expect.objectContaining({ id: 1 }))
  })

  it('waits for a country before offering cities', () => {
    withIntl(<CitySelect id="c" country="" value="" onChange={() => {}} />)
    expect((document.getElementById('c') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ProvinceSelect', () => {
  it("lists the country's provinces and hands back the picked one", async () => {
    const onChange = vi.fn()
    withIntl(<ProvinceSelect id="p" country="Iran" value="" onChange={onChange} />)
    await waitFor(() => expect(geo.provinces).toHaveBeenCalledWith('IR'))
    fireEvent.click(document.getElementById('p')!)
    fireEvent.click(await screen.findByRole('option', { name: 'مازندران' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ code: 'IR.35', canonical: 'مازندران' }))
  })

  it('shows a saved province by its stored name', async () => {
    withIntl(<ProvinceSelect id="p" country="IR" value="تهران" onChange={() => {}} />)
    await waitFor(() => expect(document.getElementById('p')!.textContent).toContain('تهران'))
  })
})

describe('TimeZoneSelect', () => {
  it('offers searchable zones and reads the "UTC" default as not set', () => {
    const onChange = vi.fn()
    withIntl(<TimeZoneSelect id="z" value="UTC" onChange={onChange} />)
    expect(document.getElementById('z')!.textContent).not.toContain('UTC')
    fireEvent.click(document.getElementById('z')!)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'tehran' } })
    fireEvent.click(screen.getByRole('option', { name: 'Asia/Tehran' }))
    expect(onChange).toHaveBeenCalledWith('Asia/Tehran')
  })
})
