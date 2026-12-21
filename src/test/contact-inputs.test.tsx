import { useState, type ReactNode } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import { ContactPhoneInput, PrefixInput } from '@/components/ui'
import { Input } from '@/components/ui/Input'
import { websiteRest } from '@/lib/prefixed-input'
import RegisterBusinessPage from '@/app/business/register/page'
import fa from '@/i18n/locales/fa.json'

const mocks = vi.hoisted(() => ({ mine: vi.fn(), create: vi.fn() }))
vi.mock('@/services/superadmin.service', async (original) => ({
  ...(await original<typeof import('@/services/superadmin.service')>()),
  businessRequestService: mocks,
}))
vi.mock('@/components/auth/AuthGuard', () => ({ AuthGuard: ({ children }: { children: ReactNode }) => children }))
vi.mock('@/components/maps', () => ({ MapViewLazy: () => null }))
vi.mock('@/services/geo.service', () => ({
  geoService: {
    provinces: async () => [],
    citiesByIds: async () => [],
    cities: async () => [
      { id: 112931, name: 'تهران', canonical: 'تهران', countryCode: 'IR', provinceCode: 'IR.26', provinceName: 'تهران', provinceCanonical: 'تهران', timeZone: 'Asia/Tehran' },
    ],
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

function Phone({ country, start = '' }: { country?: string; start?: string }) {
  const [value, setValue] = useState(start)
  return (
    <NextIntlClientProvider locale="fa" messages={fa}>
      <ContactPhoneInput id="p" label="تلفن" country={country} value={value} onChange={setValue} />
      <output>{value}</output>
    </NextIntlClientProvider>
  )
}

const saved = (container: HTMLElement) => container.querySelector('output')!.textContent

describe('contact fields of a business', () => {
  it('shows the dial code of the country and saves it with the number', () => {
    const { container } = render(<Phone country="AE" />)
    expect(screen.getByText('+971')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('تلفن'), { target: { value: '0501234567' } })
    expect(saved(container)).toBe('+971501234567')
  })

  it('reads an old number without a country code as a local one', () => {
    render(<Phone country="IR" start="02188001122" />)
    expect(screen.getByText('+98')).toBeInTheDocument()
    expect((screen.getByLabelText('تلفن') as HTMLInputElement).value.replace(/\D/g, '')).toBe('2188001122')
  })

  it('takes Persian digits, a leading 0 and a pasted international number', () => {
    const { container } = render(<Phone country="IR" />)
    const field = screen.getByLabelText('تلفن')
    fireEvent.change(field, { target: { value: '۰۹۱۲۳۴۵۶۷۸۹' } })
    expect(saved(container)).toBe('+989123456789')
    fireEvent.paste(field, { clipboardData: { getData: () => '+90 532 123 4567' } })
    expect(saved(container)).toBe('+905321234567')
    expect(screen.getByText('+90')).toBeInTheDocument()
  })

  it('an email field drops letters of other languages', () => {
    let value = ''
    render(<Input id="e" type="email" label="ایمیل" defaultValue="" onChange={(e) => { value = e.target.value }} />)
    fireEvent.change(screen.getByLabelText('ایمیل'), { target: { value: 'infoسلام@glow.example' } })
    expect(value).toBe('info@glow.example')
  })

  it('the fixed part is not in the field and does not double', () => {
    function Site() {
      const [value, setValue] = useState('glow.example')
      return <PrefixInput id="w" label="وب‌سایت" prefix="www." value={value} onChange={(v) => setValue(websiteRest(v))} />
    }
    render(<Site />)
    const field = screen.getByRole('textbox', { name: 'وب‌سایت' })
    expect(field).toHaveValue('glow.example')
    expect(screen.getByText('www.')).toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'https://www.samoon.example' } })
    expect(field).toHaveValue('samoon.example')
  })
})

describe('registering a business', () => {
  it('asks for the phone with +98 already there and sends it whole', async () => {
    mocks.mine.mockResolvedValue([])
    mocks.create.mockResolvedValue({})
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="fa" messages={fa}>
          <RegisterBusinessPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    )
    const phone = await screen.findByLabelText(/^شماره تماس|^تلفن/)
    expect(screen.getByText('+98')).toBeInTheDocument()
    fireEvent.change(phone, { target: { value: '02188001122' } })
    fireEvent.change(document.querySelector('form input')!, { target: { value: 'Glow' } })
    // The city is picked from the list, never typed.
    fireEvent.click(document.getElementById('register-city')!)
    fireEvent.click(await screen.findByRole('option', { name: /تهران/ }))
    fireEvent.submit(phone.closest('form')!)
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ phone: '+982188001122', city: 'تهران', city_id: 112931 })),
    )
  })
})
