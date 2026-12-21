/** A signed-in customer's search history (backend /api/search-history/). */
import api from './axios.instance'
import type { SearchHistoryEntry, SearchHistoryKind, SearchHistoryScope } from '@/lib/search-history'

interface Row {
  id: number
  label: string
  count: number
  lastUsedAt: string
}

const toEntry = (r: Row): SearchHistoryEntry => ({ id: r.id, label: r.label, count: r.count, lastUsedAt: Date.parse(r.lastUsedAt) || 0 })

export const searchHistoryService = {
  /** Most used first, then most recent. */
  async list(kind: SearchHistoryKind, scope: SearchHistoryScope, limit = 8): Promise<SearchHistoryEntry[]> {
    const { data } = await api.get<{ results: Row[] }>('/search-history/', { params: { kind, scope, limit } })
    return (data.results ?? []).map(toEntry)
  },

  async add(kind: SearchHistoryKind, scope: SearchHistoryScope, label: string): Promise<void> {
    await api.post('/search-history/', { kind, scope, label })
  },

  async remove(id: number): Promise<void> {
    await api.delete(`/search-history/${id}/`)
  },

  async clear(kind: SearchHistoryKind, scope: SearchHistoryScope): Promise<void> {
    await api.delete('/search-history/', { params: { kind, scope } })
  },

  async merge(items: Array<{ kind: SearchHistoryKind; scope: SearchHistoryScope; label: string; count: number; lastUsedAt: string }>) {
    if (!items.length) return
    await api.post('/search-history/merge/', { items })
  },
}
