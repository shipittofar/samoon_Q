import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useAuthStore } from '@/stores'
import {
  GUEST_MAX_ENTRIES,
  addToGuestHistory,
  clearGuestHistory,
  readGuestHistory,
  removeFromGuestHistory,
} from '@/lib/search-history'
import { useSearchHistory } from '@/components/search/useRecentSearches'

const api = vi.hoisted(() => ({ list: vi.fn(), add: vi.fn(), remove: vi.fn(), clear: vi.fn(), merge: vi.fn() }))
vi.mock('@/services/search-history.service', () => ({ searchHistoryService: api }))

function clearCookies() {
  for (const part of document.cookie.split('; ')) {
    const name = part.split('=')[0]
    if (name) document.cookie = `${name}=;path=/;max-age=0`
  }
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)

beforeEach(() => {
  clearCookies()
  localStorage.clear()
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue(undefined))
  api.list.mockResolvedValue([])
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false, sessionCheckFailed: false })
})
afterEach(() => {
  clearCookies()
  vi.unstubAllEnvs()
})

describe('guest history (cookie)', () => {
  it('keeps the latest first, one entry per place however it is spelled, and counts uses', () => {
    addToGuestHistory('place', 'where', 'تهران')
    addToGuestHistory('place', 'where', 'اسلام آباد')
    addToGuestHistory('place', 'where', 'اسلام‌آباد')
    expect(readGuestHistory('place', 'where').map((e) => [e.label, e.count])).toEqual([
      ['اسلام‌آباد', 2],
      ['تهران', 1],
    ])
    expect(document.cookie).toContain('samoon_sh_place_where=')
  })

  it('removes one, clears all, and keeps each list apart', () => {
    addToGuestHistory('place', 'where', 'تهران')
    addToGuestHistory('place', 'where', 'رشت')
    addToGuestHistory('query', 'discover', 'پیتزا')
    removeFromGuestHistory('place', 'where', 'تهران')
    expect(readGuestHistory('place', 'where').map((e) => e.label)).toEqual(['رشت'])
    clearGuestHistory('place', 'where')
    expect(readGuestHistory('place', 'where')).toEqual([])
    expect(readGuestHistory('query', 'discover').map((e) => e.label)).toEqual(['پیتزا'])
  })

  it('stays small enough for a cookie', () => {
    for (let i = 0; i < 20; i++) addToGuestHistory('place', 'where', `شهر شماره ${i} با نامی نسبتاً بلند`)
    expect(readGuestHistory('place', 'where')).toHaveLength(GUEST_MAX_ENTRIES)
    const value = document.cookie.split('; ').find((c) => c.startsWith('samoon_sh_place_where='))!
    expect(value.length).toBeLessThan(3000)
  })

  it('moves the old localStorage history into the cookie once', () => {
    localStorage.setItem('samoon-recent-cities', JSON.stringify(['شیراز', 'کیش']))
    expect(readGuestHistory('place', 'where').map((e) => e.label)).toEqual(['شیراز', 'کیش'])
    expect(localStorage.getItem('samoon-recent-cities')).toBeNull()
    expect(readGuestHistory('place', 'where').map((e) => e.label)).toEqual(['شیراز', 'کیش'])
  })
})

describe('useSearchHistory', () => {
  it('a guest adds, removes and clears in the cookie, without the server', async () => {
    const { result } = renderHook(() => useSearchHistory('place', 'where'), { wrapper })
    act(() => result.current.add('بابل'))
    act(() => result.current.add('تهران'))
    expect(result.current.items).toEqual(['تهران', 'بابل'])
    act(() => result.current.remove('تهران'))
    expect(result.current.items).toEqual(['بابل'])
    act(() => result.current.clear())
    expect(result.current.items).toEqual([])
    expect(api.add).not.toHaveBeenCalled()
  })

  it('signing in moves the guest history to the account, then lists the most used from the server', async () => {
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    addToGuestHistory('place', 'where', 'بابل')
    api.list.mockResolvedValue([
      { id: 2, label: 'بابل', count: 5, lastUsedAt: 2 },
      { id: 1, label: 'تهران', count: 2, lastUsedAt: 3 },
    ])
    useAuthStore.setState({ isAuthenticated: true })
    const { result } = renderHook(() => useSearchHistory('place', 'where'), { wrapper })
    await waitFor(() => expect(result.current.items).toEqual(['بابل', 'تهران']))
    expect(api.merge).toHaveBeenCalledWith([expect.objectContaining({ kind: 'place', scope: 'where', label: 'بابل', count: 1 })])
    expect(readGuestHistory('place', 'where')).toEqual([])

    act(() => result.current.remove('تهران'))
    expect(api.remove).toHaveBeenCalledWith(1)
    await waitFor(() => expect(result.current.items).toEqual(['بابل']))
    act(() => result.current.add('رشت'))
    expect(api.add).toHaveBeenCalledWith('place', 'where', 'رشت')
    act(() => result.current.clear())
    expect(api.clear).toHaveBeenCalledWith('place', 'where')
  })
})
