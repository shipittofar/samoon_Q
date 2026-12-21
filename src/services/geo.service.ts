/**
 * Provinces and cities of every country (backend /api/geo/, GeoNames data).
 *
 * Names come back in the page's language (Accept-Language). Forms store the
 * city by `id` and send `canonical` as the text, so a city is saved the same
 * way whatever language the person filling the form uses.
 *
 * Without a backend (mock mode) or when it can't be reached, the short
 * built-in list (data/cities.ts) stands in: those cities have no id.
 */
import api from './axios.instance'
import { CITIES, cityName } from '@/data/cities'

export interface GeoProvince {
  code: string
  name: string
  /** Stored text (Persian when known). */
  canonical: string
  countryCode: string
}

export interface GeoCity {
  /** GeoNames id; null only for the offline fallback list. */
  id: number | null
  name: string
  canonical: string
  countryCode: string
  provinceCode: string
  provinceName: string
  /** The province's stored text. */
  provinceCanonical: string
  timeZone: string
  latitude?: number | null
  longitude?: number | null
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

function fallbackCities(country: string, locale: string, query = ''): GeoCity[] {
  const q = query.trim().toLowerCase()
  return (CITIES[country.toUpperCase()] ?? [])
    .filter((c) => !q || c.fa.includes(q) || c.en.toLowerCase().includes(q))
    .map((c) => ({
      id: null,
      name: cityName(c, locale),
      canonical: c.fa || c.en,
      countryCode: country.toUpperCase(),
      provinceCode: '',
      provinceName: '',
      provinceCanonical: '',
      timeZone: c.zone,
    }))
}

export const geoService = {
  async provinces(country: string): Promise<GeoProvince[]> {
    if (!country || USE_MOCK) return []
    const { data } = await api.get<{ results: GeoProvince[] }>('/geo/provinces/', { params: { country } })
    return data.results ?? []
  },

  async cities(
    params: { country: string; province?: string; q?: string; limit?: number },
    locale: string,
  ): Promise<GeoCity[]> {
    if (!params.country) return []
    if (USE_MOCK) return fallbackCities(params.country, locale, params.q)
    try {
      const { data } = await api.get<{ results: GeoCity[] }>('/geo/cities/', {
        params: { country: params.country, province: params.province || undefined, q: params.q || undefined, limit: params.limit },
      })
      return data.results ?? []
    } catch (error) {
      // The picker still works with the short list when the backend is down.
      if (!params.province) return fallbackCities(params.country, locale, params.q)
      throw error
    }
  },

  async citiesByIds(ids: number[]): Promise<GeoCity[]> {
    const wanted = [...new Set(ids.filter((id) => id > 0))]
    if (!wanted.length || USE_MOCK) return []
    const { data } = await api.get<{ results: GeoCity[] }>('/geo/cities/', { params: { ids: wanted.join(',') } })
    return data.results ?? []
  },
}
