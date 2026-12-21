'use client'

/**
 * Search history lists (see lib/search-history).
 *
 * Signed in: the server's list, most used first. A guest: the cookie on
 * this device, most recent first; it moves to the account at sign-in.
 * Every entry can be removed, and the whole list cleared.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/stores'
import {
  addToGuestHistory,
  clearGuestHistory,
  readGuestHistory,
  removeFromGuestHistory,
  searchKey,
  takeAllGuestHistory,
  type SearchHistoryEntry,
  type SearchHistoryKind,
  type SearchHistoryScope,
} from '@/lib/search-history'
import { searchHistoryService } from '@/services/search-history.service'

/** Without a backend (mock mode) everyone keeps the cookie history. */
const isMockMode = () => process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const SHOWN = 8
const queryKey = (kind: SearchHistoryKind, scope: SearchHistoryScope) => ['search-history', kind, scope] as const

/** A guest's history joins the account once per sign-in, whichever list asks first. */
let merging: Promise<void> | null = null

function mergeGuestHistory(): Promise<void> {
  if (merging) return merging
  const lists = takeAllGuestHistory()
  if (!lists.length) return Promise.resolve()
  const items = lists.flatMap(({ kind, scope, entries }) =>
    entries.map((e) => ({ kind, scope, label: e.label, count: e.count, lastUsedAt: new Date(e.lastUsedAt || Date.now()).toISOString() })),
  )
  merging = searchHistoryService
    .merge(items)
    .then(() => lists.forEach(({ kind, scope }) => clearGuestHistory(kind, scope)))
    .catch(() => undefined) // kept in the cookie; tried again next time
    .finally(() => {
      merging = null
    })
  return merging
}

export function useSearchHistory(kind: SearchHistoryKind, scope: SearchHistoryScope) {
  const signedIn = useAuthStore((s) => s.isAuthenticated) && !isMockMode()
  const client = useQueryClient()
  const key = queryKey(kind, scope)
  const [guest, setGuest] = useState<SearchHistoryEntry[]>([])

  // Cookies are read after mount (the server render has none).
  useEffect(() => {
    if (!signedIn) setGuest(readGuestHistory(kind, scope))
  }, [signedIn, kind, scope])

  const [merged, setMerged] = useState(false)
  useEffect(() => {
    if (!signedIn) {
      setMerged(false)
      return
    }
    let live = true
    void mergeGuestHistory().then(() => {
      if (live) setMerged(true)
    })
    return () => {
      live = false
    }
  }, [signedIn])

  const server = useQuery({
    queryKey: key,
    queryFn: () => searchHistoryService.list(kind, scope, SHOWN),
    enabled: signedIn && merged,
    staleTime: 60_000,
  })

  const entries = useMemo(() => (signedIn ? server.data ?? [] : guest).slice(0, SHOWN), [signedIn, server.data, guest])

  const refresh = useCallback(() => client.invalidateQueries({ queryKey: key }), [client, key])

  const add = useCallback(
    (label: string) => {
      const text = label.trim()
      if (!text) return
      if (!signedIn) {
        setGuest(addToGuestHistory(kind, scope, text))
        return
      }
      void searchHistoryService.add(kind, scope, text).then(refresh, () => undefined)
    },
    [signedIn, kind, scope, refresh],
  )

  const remove = useCallback(
    (label: string) => {
      if (!signedIn) {
        setGuest(removeFromGuestHistory(kind, scope, label))
        return
      }
      const k = searchKey(label)
      const hit = (server.data ?? []).find((e) => searchKey(e.label) === k)
      if (!hit?.id) return
      client.setQueryData<SearchHistoryEntry[]>(key, (rows) => rows?.filter((e) => e.id !== hit.id))
      void searchHistoryService.remove(hit.id).catch(refresh)
    },
    [signedIn, kind, scope, server.data, client, key, refresh],
  )

  const clear = useCallback(() => {
    if (!signedIn) {
      clearGuestHistory(kind, scope)
      setGuest([])
      return
    }
    client.setQueryData<SearchHistoryEntry[]>(key, [])
    void searchHistoryService.clear(kind, scope).catch(refresh)
  }, [signedIn, kind, scope, client, key, refresh])

  return { entries, items: entries.map((e) => e.label), add, remove, clear }
}

/** Words typed in a search box (Discover, a menu). */
export function useRecentSearches(scope: 'discover' | 'menu') {
  return useSearchHistory('query', scope)
}
