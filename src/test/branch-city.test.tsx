import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import fa from '@/i18n/locales/fa.json'
import { CITIES, cityName, findCity } from '@/data/cities'
import { CitySelect, TimeZoneSelect, countryCodeOf } from '@/components/address/CitySelect'
import { isValidTimeZone } from '@/lib/datetime'

const search = vi.fn()
vi.mock('@/services/city-boundary.service', () => ({ cityBoundaryService: { search: (...a: unknown[]) => search(...a) } }))

const withIntl = (ui: React.ReactElement) => render(<NextIntlClientProvider locale="fa" messages={fa}>{ui}</NextIntlClientProvider>)

describe('city list', () => {
  it('gives every city a real time zone', () => {
    for (const [code, cities] of Object.entries(CITIES)) {
      for (const c of cities) expect(isValidTimeZone(c.zone), `${code} ${c.en} ${c.zone}`).toBe(true)
    }
  })

  it('finds a stored city by its Persian or English name', () => {
    expect(findCity('IR', 'تهران')?.en).toBe('Tehran')
    expect(findCity('IR', 'tehran')?.fa).toBe('تهران')
    expect(findCity('AE', 'Dubai')?.zone).toBe('Asia/Dubai')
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
  it("lists the country's cities, searchable, and hands back the city's time zone", () => {
    const onChange = vi.fn()
    withIntl(<CitySelect id="c" country="United Arab Emirates" value="" onChange={onChange} />)
    fireEvent.click(document.getElementById('c')!)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'dubai' } })
    fireEvent.click(screen.getByRole('option', { name: 'دبی' }))
    expect(onChange).toHaveBeenCalledWith('دبی', expect.objectContaining({ en: 'Dubai', zone: 'Asia/Dubai' }))
  })

  it('shows a city saved in English under its Persian name', () => {
    withIntl(<CitySelect id="c" country="Iran" value="Shiraz" onChange={() => {}} />)
    expect(document.getElementById('c')!.textContent).toContain('شیراز')
  })

  it('has no typing box: a country with no list finds its cities on the map server', async () => {
    vi.useFakeTimers()
    search.mockResolvedValue([{ name: 'Reykjavík', displayName: 'Reykjavík, Iceland', points: [] }])
    const onChange = vi.fn()
    withIntl(<CitySelect id="c" country="Iceland" value="" onChange={onChange} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(document.getElementById('c')!)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'reyk' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    vi.useRealTimers()
    expect(search).toHaveBeenCalledWith('reyk', 'fa', 'IS')
    fireEvent.click(screen.getByRole('option', { name: /Reykjavík/ }))
    expect(onChange).toHaveBeenCalledWith('Reykjavík', null)
  })

  it('waits for a country before offering cities', () => {
    withIntl(<CitySelect id="c" country="" value="" onChange={() => {}} />)
    expect((document.getElementById('c') as HTMLButtonElement).disabled).toBe(true)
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
