import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CITIES, cityName, findCity } from '@/data/cities'
import { CitySelect, TimeZoneSelect, countryCodeOf } from '@/components/address/CitySelect'
import { isValidTimeZone } from '@/lib/datetime'

vi.mock('next-intl', () => ({ useLocale: () => 'fa' }))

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
  it("lists the country's cities and hands back the city's time zone", () => {
    const onChange = vi.fn()
    render(<CitySelect id="c" country="United Arab Emirates" value="" onChange={onChange} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'دبی' } })
    expect(onChange).toHaveBeenCalledWith('دبی', expect.objectContaining({ en: 'Dubai', zone: 'Asia/Dubai' }))
  })

  it('shows a city saved in English under its Persian name', () => {
    render(<CitySelect id="c" country="Iran" value="Shiraz" onChange={() => {}} />)
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('شیراز')
  })

  it('lets the name be written for a country with no list yet', () => {
    render(<CitySelect id="c" country="Iceland" value="" onChange={() => {}} />)
    expect(screen.getByRole('textbox')).toBeTruthy()
  })
})

describe('TimeZoneSelect', () => {
  it('offers zones from a list and reads the "UTC" default as not set', () => {
    render(<TimeZoneSelect id="z" value="UTC" onChange={() => {}} />)
    const select = screen.getByRole('combobox') as HTMLSelectElement
    expect(select.value).toBe('')
    expect([...select.options].some((o) => o.value === 'Asia/Tehran')).toBe(true)
  })
})
