/**
 * Platform configuration (/console/settings/configuration) is for platform
 * superusers only: business owners with settings.view see "access denied"
 * and no menu entry. The old "Storage" module is gone (real storage settings
 * live at /console/platform/storage).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithIntl as render } from './test-utils'
import { useAuthStore } from '@/stores'
import { platformConfigurationRegistry } from '@/config'
import { getAdminNavForBusinessTypes } from '@/modules/registry'
import type { User } from '@/types'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ moduleId: 'languages' }),
  usePathname: () => '/console/settings/configuration',
}))
vi.mock('@/components/admin/configuration/ConfigurationStudioLayout', () => ({
  ConfigurationStudioLayout: () => <div data-testid="studio" />,
}))

import ConfigurationIndexPage from '@/app/console/settings/configuration/page'
import ConfigurationModuleRoute from '@/app/console/settings/configuration/[moduleId]/page'

function setUser(isSuperuser: boolean) {
  const user = {
    id: 'u-1',
    email: 'owner@example.com',
    first_name: 'Pat',
    last_name: 'Owner',
    accountType: 'business',
    is_verified: true,
    created_at: '2024-01-01T00:00:00Z',
    is_superuser: isSuperuser,
  } as User
  useAuthStore.setState({ user, isAuthenticated: true, isLoading: false, sessionCheckFailed: false })
}

describe('platform configuration is superuser only', () => {
  beforeEach(() => useAuthStore.setState({ user: null, isLoading: false }))

  it('turns a business owner away from the index and module pages', () => {
    setUser(false)
    const { unmount } = render(<ConfigurationIndexPage />)
    expect(screen.queryByTestId('studio')).toBeNull()
    unmount()
    render(<ConfigurationModuleRoute />)
    expect(screen.queryByTestId('studio')).toBeNull()
  })

  it('opens for a platform superuser', () => {
    setUser(true)
    render(<ConfigurationIndexPage />)
    expect(screen.getByTestId('studio')).toBeTruthy()
  })

  it('marks the menu entry superuser-only', () => {
    const item = getAdminNavForBusinessTypes(['restaurant']).find((i) => i.href === '/console/settings/configuration')
    expect(item?.superuserOnly).toBe(true)
  })

  it('no longer lists a Storage module', () => {
    expect(platformConfigurationRegistry.getModules().some((m) => m.id === 'storage')).toBe(false)
  })
})
