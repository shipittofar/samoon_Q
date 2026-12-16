/**
 * Follow-ups to "the branch switch is the only rule":
 *  - site header "Reservations" item (withReservationNavItem / useModuleNav);
 *  - console reservations page says when customers can't book.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import { withReservationNavItem } from '@/lib/reservation-nav'

describe('withReservationNavItem', () => {
  const restaurant = [
    { href: '/menu', label: 'Menu' },
    { href: '/reservation', label: 'Reservation', featureFlagKey: 'reservations.enabled' },
    { href: '/restaurant', label: 'About' },
  ]

  it('drops the business-type item when no branch takes reservations', () => {
    expect(withReservationNavItem(restaurant, false).map((i) => i.href)).toEqual(['/menu', '/restaurant'])
  })

  it('keeps it in place, without the tenant flag gate, when a branch does', () => {
    const nav = withReservationNavItem(restaurant, true)
    expect(nav.map((i) => i.href)).toEqual(['/menu', '/reservation', '/restaurant'])
    expect(nav[1]!.featureFlagKey).toBeUndefined()
    expect(nav[1]!.label).toBe('Reservation')
  })

  it('adds it for a business type that never listed it', () => {
    const truck = [{ href: '/menu', label: 'Menu' }, { href: '/location', label: 'Location' }]
    expect(withReservationNavItem(truck, true).map((i) => i.href)).toEqual(['/menu', '/reservation', '/location'])
  })
})

// ── Console reservations page notice ─────────────────────────────────────────

let branches: { id: string; name: string; reservationsEnabled: boolean }[] = []

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/console/reservations',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/components/auth/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/components/admin/PreviewButton', () => ({ PreviewButton: () => null }))
vi.mock('@/components/qr/QrManagementPanel', () => ({
  QrManagementPanel: ({ scope, entityId }: { scope: string; entityId: string }) => <p data-testid="qr-panel">{`${scope}:${entityId}`}</p>,
}))
vi.mock('@/hooks', () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false })
  return {
    useConsoleTenantId: () => 'tenant-1',
    usePermission: () => false,
    useAdminBranches: () => ({ data: branches }),
    useAdminReservations: () => ({ data: { count: 0, results: [] }, isLoading: false, isError: false, refetch: vi.fn() }),
    useConfirmReservation: mutation,
    useCancelReservation: mutation,
    useBulkConfirmReservations: mutation,
    useBulkCancelReservations: mutation,
  }
})

async function renderPage() {
  const { default: Page } = await import('@/app/console/reservations/page')
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Page />
    </NextIntlClientProvider>,
  )
}

describe('console reservations page notice', () => {
  beforeEach(() => {
    branches = []
  })

  it('no branch takes reservations → notice with a link to branches', async () => {
    branches = [{ id: 'b1', name: 'Main', reservationsEnabled: false }]
    await renderPage()
    const notice = screen.getByTestId('reservations-off-notice')
    expect(notice.textContent).toMatch(/No branch takes reservations/)
    expect(notice.querySelector('a')?.getAttribute('href')).toBe('/console/branches')
  })

  it('some branch takes reservations → no notice until an off branch is filtered', async () => {
    const user = userEvent.setup()
    branches = [
      { id: 'b1', name: 'Main', reservationsEnabled: true },
      { id: 'b2', name: 'Garden', reservationsEnabled: false },
    ]
    await renderPage()
    expect(screen.queryByTestId('reservations-off-notice')).toBeNull()

    const select = screen.getAllByRole('combobox').find((el) =>
      Array.from((el as HTMLSelectElement).options).some((o) => o.value === 'b2'),
    ) as HTMLSelectElement
    await user.selectOptions(select, 'b2')
    const notice = screen.getByTestId('reservations-off-notice')
    expect(notice.textContent).toMatch(/Garden doesn’t take reservations/)
    expect(notice.querySelector('a')?.getAttribute('href')).toBe('/console/branches/b2')
  })

  it('the reservation QR opens in a modal for a branch, never for the business', async () => {
    const user = userEvent.setup()
    branches = [
      { id: 'b1', name: 'Main', reservationsEnabled: true },
      { id: 'b2', name: 'Garden', reservationsEnabled: true },
    ]
    await renderPage()
    expect(screen.queryByTestId('qr-panel')).toBeNull()
    await user.click(screen.getByRole('button', { name: en.console.reservationQrTitle }))
    const dialog = await screen.findByRole('dialog')
    // Two branches and none chosen: asks, instead of guessing one.
    expect(within(dialog).queryByTestId('qr-panel')).toBeNull()
    await user.selectOptions(within(dialog).getByRole('combobox'), 'b2')
    expect(within(dialog).getByTestId('qr-panel').textContent).toBe('reservation:b2')
  })
})
