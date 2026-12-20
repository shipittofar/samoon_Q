/**
 * Places and city borders from the map server (via the backend, cached):
 *  - `search` — places by name, for city pickers (a city not in data/cities.ts);
 *  - `areas`  — the border of each branch's city, its default service area.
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

/** A branch's city border: its service area unless the owner edited it. */
export interface CityAreaBorder {
  id: number
  name: string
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

/** Mock borders: id 1 = Tehran, 2 = Karaj (mock branches use these). */
const MOCK_AREAS: CityAreaBorder[] = MOCK_CITIES.map((c, i) => ({ id: i + 1, name: c.name, points: c.points }))

/** Mock mode: the border id a branch in this city would get from the backend. */
export function mockCityAreaIdFor(city: string | null | undefined): number | null {
  const name = (city ?? '').trim().toLowerCase()
  if (name === 'tehran' || name === 'تهران') return 1
  if (name === 'karaj' || name === 'کرج') return 2
  return null
}

export const cityBoundaryService = {
  /** Places named like `query`, optionally only in one country (ISO code). */
  async search(query: string, lang: string, country?: string | null): Promise<CityBoundary[]> {
    const q = query.trim()
    if (q.length < 2) return []
    if (USE_MOCK) {
      const needle = q.toLowerCase()
      return MOCK_CITIES.filter((c) => c.displayName.toLowerCase().includes(needle) || c.id.includes(needle))
    }
    const { data } = await api.get<{ results: CityBoundary[] }>('/branches/city-boundaries/', {
      params: { q, lang, ...(country ? { country } : {}) },
    })
    return data.results ?? []
  },

  /** Borders of the cities branches are in (cityAreaId), by id. Missing ones are left out. */
  async areas(ids: readonly number[]): Promise<CityAreaBorder[]> {
    const wanted = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0).sort((a, b) => a - b)
    if (!wanted.length) return []
    if (USE_MOCK) return MOCK_AREAS.filter((a) => wanted.includes(a.id))
    const { data } = await api.get<{ results: CityAreaBorder[] }>('/public/city-areas/', { params: { ids: wanted.join(',') } })
    return data.results ?? []
  },
}
