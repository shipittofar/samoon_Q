/**
 * Staff invitations from both sides: the invitee's "My invitations" page
 * (accept / decline) and the console calls behind resend and cancel.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/services/axios.instance', () => ({
  default: { get: h.get, post: h.post, delete: h.del, patch: vi.fn(), put: vi.fn() },
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/dashboard/invitations',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/live-updates', () => ({ refreshSession: h.refresh }))

import DashboardInvitationsPage from '@/app/dashboard/invitations/page'
import { cancelInvite, listMyInvitations, resendInvite } from '@/api/invitations'

const INVITE = {
  id: 'm-1',
  status: 'pending',
  invited_at: '2026-12-14T08:00:00Z',
  business: { id: 't-1', name: 'Cafe Vanak', slug: 'cafe-vanak' },
  invited_by: 'Sara Karimi',
  roles: [
    {
      name: 'Waiter', slug: 'waiter', mode: 'manage', all_locations: false,
      locations: ['Vanak', 'Tajrish'], valid_from: null, valid_until: null,
    },
  ],
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">
        <DashboardInvitationsPage />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  h.get.mockResolvedValue({ data: [INVITE] })
  h.post.mockResolvedValue({ data: { id: 'm-1', status: 'active' } })
})

describe('listMyInvitations', () => {
  it('reads business, inviter and the role with its branches', async () => {
    const [inv] = await listMyInvitations()
    expect(h.get.mock.calls[0]![0]).toContain('/authorization/my-invitations/')
    expect(inv).toMatchObject({
      id: 'm-1',
      business: { name: 'Cafe Vanak' },
      invitedBy: 'Sara Karimi',
      roles: [{ name: 'Waiter', mode: 'manage', allLocations: false, locations: ['Vanak', 'Tajrish'] }],
    })
  })
})

describe('My invitations page', () => {
  it('shows each invitation with its business, role and branches', async () => {
    renderPage()
    expect(await screen.findByText('Cafe Vanak')).toBeTruthy()
    expect(screen.getByText('Waiter')).toBeTruthy()
    expect(screen.getByText(/Vanak.*Tajrish/)).toBeTruthy()
  })

  it('says so when there are none', async () => {
    h.get.mockResolvedValue({ data: [] })
    renderPage()
    expect(await screen.findByText('No invitations')).toBeTruthy()
  })

  it('Accept joins, refreshes the session and opens the console', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/console'))
    expect(h.post.mock.calls[0]![0]).toContain('/authorization/my-invitations/m-1/accept/')
    expect(h.refresh).toHaveBeenCalled()
  })

  it('Decline asks first, then declines', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Decline' }))
    await waitFor(() => expect(h.post).toHaveBeenCalled())
    expect(h.post.mock.calls[0]![0]).toContain('/authorization/my-invitations/m-1/decline/')
    expect(confirm).toHaveBeenCalled()
    expect(h.push).not.toHaveBeenCalled()
  })
})

describe('console resend and cancel', () => {
  it('resend posts to the resend endpoint', async () => {
    h.post.mockResolvedValue({ data: { id: 'm-1', tenant: 't-1', email: 'a@b.co', status: 'pending' } })
    const invite = await resendInvite('t-1', 'm-1')
    expect(h.post.mock.calls[0]![0]).toContain('/authorization/tenants/t-1/staff-memberships/m-1/resend/')
    expect(invite.id).toBe('m-1')
  })

  it('cancel removes the membership in one call', async () => {
    h.del.mockResolvedValue({ data: { id: 'm-1', tenant: 't-1', email: 'a@b.co', status: 'removed' } })
    const invite = await cancelInvite('t-1', 'm-1')
    expect(h.del).toHaveBeenCalledTimes(1)
    expect(h.get).not.toHaveBeenCalled()
    expect(invite.status).toBe('cancelled')
  })
})
