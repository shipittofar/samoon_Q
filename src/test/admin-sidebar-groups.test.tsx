import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'
import type { NavItem } from '@/types'

const state = vi.hoisted(() => ({ pathname: '/console', nav: [] as unknown[], superuser: false }))

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/hooks', () => ({
  useAdminModuleNav: () => state.nav,
  useLogout: () => ({ mutate: vi.fn(), isPending: false }),
  usePermissions: () => [],
}))
vi.mock('@/hooks/console-workspace', () => ({ useConsoleTenantId: () => null }))
vi.mock('@/hooks/console-realtime', () => ({
  usePendingOrdersCount: () => ({ data: { count: 2 }, isSuccess: true }),
  usePendingReservationsCount: () => ({ data: { count: 3 }, isSuccess: true }),
}))
vi.mock('@/lib/platform-admin-access', () => ({ isPlatformSuperuser: () => state.superuser }))
vi.mock('@/services/superadmin.service', () => ({
  superadminService: { overview: () => Promise.resolve({ pending_business_requests: 0 }) },
}))

import { AdminSidebar } from '@/components/admin/AdminSidebar'
import { getModules, RESTAURANT_MODULE } from '@/modules/registry'
import { ADMIN_NAV_GROUPS, activeNavHref, groupAdminNav } from '@/lib/admin-nav-groups'

const tree = () => (
  <NextIntlClientProvider locale="en" messages={en}>
    <AdminSidebar open={false} onClose={() => {}} />
  </NextIntlClientProvider>
)
const openGroups = () =>
  screen.getAllByRole('button').filter((b) => b.getAttribute('aria-expanded') === 'true').map((b) => b.textContent)
const group = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

beforeEach(() => {
  state.pathname = '/console'
  state.nav = [...(RESTAURANT_MODULE.adminNavItems ?? [])]
  state.superuser = false
})

describe('side menu families', () => {
  it('every page of every business type has a family', () => {
    for (const mod of getModules()) {
      expect(groupAdminNav(mod.adminNavItems ?? []).find((g) => g.key === 'other')?.items ?? []).toEqual([])
    }
  })

  it('no page is in two families, and no page is lost', () => {
    const hrefs = ADMIN_NAV_GROUPS.flatMap((g) => [...g.hrefs]) as string[]
    expect(new Set(hrefs).size).toBe(hrefs.length)
    const items = RESTAURANT_MODULE.adminNavItems ?? []
    expect(groupAdminNav(items).flatMap((g) => g.items)).toHaveLength(items.length)
  })

  it('a page is matched to its own link, not a shorter one', () => {
    const hrefs = ['/console/branches', '/console/branches/analytics']
    expect(activeNavHref('/console/branches/analytics', hrefs)).toBe('/console/branches/analytics')
    expect(activeNavHref('/console/branches/7/edit', hrefs)).toBe('/console/branches')
  })
})

describe('side menu drop-downs', () => {
  it('opening one closes the other, and pressing again closes it', () => {
    render(tree())
    expect(openGroups()).toEqual([])
    fireEvent.click(group('Business'))
    expect(openGroups()).toEqual(['Business'])
    fireEvent.click(group('Money'))
    expect(openGroups()).toEqual(['Money'])
    fireEvent.click(group('Money'))
    expect(openGroups()).toEqual([])
  })

  it('opens the group of the current page, also after moving to another page', () => {
    state.pathname = '/console/branches/analytics'
    const { rerender } = render(tree())
    expect(openGroups()).toEqual(['Analytics and reports'])
    state.pathname = '/console/staff/12'
    rerender(tree())
    expect(openGroups()).toEqual(['Staff and access'])
  })

  it('opens the group when the pages arrive late', () => {
    state.pathname = '/console/menu'
    const late = state.nav
    state.nav = []
    const { rerender } = render(tree())
    state.nav = late
    rerender(tree())
    expect(openGroups()).toEqual(['Menu and services'])
  })

  it('a closed group shows what waits inside', () => {
    render(tree())
    expect(group('Daily work')).toHaveTextContent('5')
    fireEvent.click(group('Daily work'))
    expect(group('Daily work')).not.toHaveTextContent('5')
  })

  it('a group with one page is a plain link', () => {
    state.nav = (state.nav as NavItem[]).filter((i) => i.href === '/console/kitchen')
    render(tree())
    expect(screen.queryByRole('button', { name: /^Daily work/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Kitchen Display' })).toBeInTheDocument()
  })

  it('the platform group shares the one-open rule', () => {
    state.superuser = true
    state.pathname = '/console/platform/ai'
    render(tree())
    expect(openGroups()).toHaveLength(1)
    fireEvent.click(group('Business'))
    expect(openGroups()).toEqual(['Business'])
  })
})
