import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import fa from '@/i18n/locales/fa.json'
import { useTenantStore } from '@/stores'
import type { Tenant } from '@/types'

vi.unmock('next-intl')
vi.mock('next/navigation', () => ({
  usePathname: () => '/samoon/main/reservation',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks', async (original) => ({
  ...(await original<typeof import('@/hooks')>()),
  useModuleNav: () => [
    { href: '/menu', label: 'Menu' },
    { href: '/reservation', label: 'Reservation' },
    { href: '/restaurant', label: 'About' },
  ],
}))

import { Header } from '@/components/layout/Header'

function navText() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="fa" messages={fa} timeZone="Asia/Tehran">
        <Header />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  return [...screen.getByRole('navigation').querySelectorAll('a')].map((a) => a.textContent)
}

describe('Header nav follows the chosen language', () => {
  beforeEach(() => useTenantStore.setState({ tenant: null }))

  it('translates the links of an active restaurant', () => {
    useTenantStore.setState({
      tenant: { id: 't1', slug: 'samoon', name: 'Samoon', businessTypes: ['restaurant'] } as unknown as Tenant,
    })
    const tenantNav = fa.header.tenantNav
    expect(navText()).toEqual(['منو', tenantNav.reservation, tenantNav.restaurant])
  })

  it('uses the salon wording for a salon', () => {
    useTenantStore.setState({
      tenant: { id: 't2', slug: 'salon', name: 'Salon', businessTypes: ['beauty_salon'] } as unknown as Tenant,
    })
    expect(navText()).toContain(fa.verticals.nav.service.reservation)
  })

  it('translates the platform links when no business is active', () => {
    expect(navText()).toContain(fa.header.navReservations)
  })
})
