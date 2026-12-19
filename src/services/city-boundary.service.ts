/**
 * City / region borders for a branch's service area. The backend looks the
 * place up on the map server, simplifies the border and caches it; the
 * branch then stores it as a named polygon (see BranchServiceArea).
 */
import api from './axios.instance'
import type { GeoPoint } from '@/types/branch'

export interface CityBoundary {
  id: string
  /** Short name, e.g. "تهران". */
  name: string
  /** Full name with province and country, to tell places apart. */
  displayName: string
  points: GeoPoint[]
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

/** Rough borders so the editor can be tried without a backend. */
const MOCK_CITIES: CityBoundary[] = [
  {
    id: 'mock:tehran',
    name: 'تهران',
    displayName: 'تهران، استان تهران، ایران',
    points: [
      { lat: 35.815, lng: 51.21 }, { lat: 35.83, lng: 51.39 }, { lat: 35.805, lng: 51.53 },
      { lat: 35.735, lng: 51.61 }, { lat: 35.63, lng: 51.56 }, { lat: 35.58, lng: 51.42 },
      { lat: 35.62, lng: 51.25 }, { lat: 35.71, lng: 51.19 },
    ],
  },
  {
    id: 'mock:karaj',
    name: 'کرج',
    displayName: 'کرج، استان البرز، ایران',
    points: [
      { lat: 35.87, lng: 50.9 }, { lat: 35.865, lng: 51.06 }, { lat: 35.79, lng: 51.08 },
      { lat: 35.77, lng: 50.93 },
    ],
  },
]

export const cityBoundaryService = {
  async search(query: string, lang: string): Promise<CityBoundary[]> {
    const q = query.trim()
    if (q.length < 2) return []
    if (USE_MOCK) {
      const needle = q.toLowerCase()
      return MOCK_CITIES.filter((c) => c.displayName.toLowerCase().includes(needle) || c.id.includes(needle))
    }
    const { data } = await api.get<{ results: CityBoundary[] }>('/branches/city-boundaries/', { params: { q, lang } })
    return data.results ?? []
  },
}
