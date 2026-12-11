/**
 * Re-reading permissions for the business already loaded (returning to the
 * tab, a live session change) must not flip the store to "loading" or empty:
 * PermissionGuard would unmount the open page (the menu page jumped and the
 * menu-scan dialog lost its picked photos).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchKeys = vi.fn()
vi.mock('@/api/permissions', () => ({
  fetchMePermissionKeys: (...args: unknown[]) => fetchKeys(...args),
  fetchPermissionCatalog: vi.fn(),
}))

import { usePermissionStore } from '@/stores/permission-store'

describe('permission refresh for the same business', () => {
  beforeEach(() => {
    fetchKeys.mockReset()
    usePermissionStore.setState({ permissions: [], tenantId: null, loading: false, error: null })
  })

  it('first load shows loading', async () => {
    let resolve: (v: string[]) => void = () => undefined
    fetchKeys.mockReturnValue(new Promise<string[]>((r) => { resolve = r }))
    const done = usePermissionStore.getState().fetchPermissions('cafe', 't1')
    expect(usePermissionStore.getState().loading).toBe(true)
    resolve(['menu.view'])
    await done
    expect(usePermissionStore.getState()).toMatchObject({ loading: false, tenantId: 't1', permissions: ['menu.view'] })
  })

  it('a re-read keeps the current list until the new one arrives', async () => {
    usePermissionStore.setState({ permissions: ['menu.view'], tenantId: 't1' })
    let resolve: (v: string[]) => void = () => undefined
    fetchKeys.mockReturnValue(new Promise<string[]>((r) => { resolve = r }))
    const done = usePermissionStore.getState().fetchPermissions('cafe', 't1')
    expect(usePermissionStore.getState()).toMatchObject({ loading: false, tenantId: 't1', permissions: ['menu.view'] })
    resolve(['menu.view', 'menu.manage'])
    await done
    expect(usePermissionStore.getState().permissions).toEqual(['menu.view', 'menu.manage'])
  })

  it('a failed re-read keeps the list; another business starts empty', async () => {
    usePermissionStore.setState({ permissions: ['menu.view'], tenantId: 't1' })
    fetchKeys.mockRejectedValue(new Error('offline'))
    await expect(usePermissionStore.getState().fetchPermissions('cafe', 't1')).rejects.toThrow()
    expect(usePermissionStore.getState()).toMatchObject({ loading: false, permissions: ['menu.view'] })

    await expect(usePermissionStore.getState().fetchPermissions('other', 't2')).rejects.toThrow()
    expect(usePermissionStore.getState()).toMatchObject({ permissions: [], tenantId: 't2' })
  })
})
