/**
 * Branch amenities (Wi-Fi, parking, …): a list superusers keep in
 * /console/platform/amenities, each tied to business types and named in
 * fa / en / ar. Branches store the amenity key; old free-text values
 * ("WiFi", "Outdoor Seating") still match their key.
 */
import api from './axios.instance'
import type { BusinessTypeValue } from './superadmin.service'

export const AMENITY_LANGUAGES = ['fa', 'en', 'ar'] as const
export type AmenityLanguage = (typeof AMENITY_LANGUAGES)[number]
export type AmenityNames = Partial<Record<AmenityLanguage, string>>

/** One amenity as owners and visitors see it: named in the page language. */
export interface Amenity {
  key: string
  name: string
  icon: string
  businessTypes: string[]
  /** False for one a superuser turned off (only in `includeInactive` lists). */
  active?: boolean
}

/** One amenity on the superuser page: every language. */
export interface AmenityRow {
  id: number
  key: string
  icon: string
  business_types: BusinessTypeValue[]
  names: AmenityNames
  missing: AmenityLanguage[]
  is_active: boolean
  sort_order: number
}

export interface AmenityInput {
  key?: string
  icon?: string
  business_types?: BusinessTypeValue[]
  names?: AmenityNames
  is_active?: boolean
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const ADMIN = '/superadmin/amenities/'

const FOOD = ['restaurant', 'cafe', 'bar', 'food_truck', 'food_court', 'mobile_cafe']
const ALL = [...FOOD, 'gym', 'beauty_salon', 'clinic']

/** The list the backend seeds (mock mode and tests use it as the catalog). */
export const MOCK_AMENITIES: { key: string; icon: string; businessTypes: string[]; names: Required<AmenityNames> }[] = [
  { key: 'wifi', icon: 'wifi', businessTypes: ALL, names: { fa: 'وای‌فای', en: 'Wi-Fi', ar: 'واي فاي' } },
  { key: 'parking', icon: 'parking', businessTypes: ALL, names: { fa: 'پارکینگ', en: 'Parking', ar: 'موقف سيارات' } },
  { key: 'outdoor_seating', icon: 'outdoor', businessTypes: FOOD, names: { fa: 'فضای باز', en: 'Outdoor Seating', ar: 'جلسات خارجية' } },
  { key: 'accessible', icon: 'accessible', businessTypes: ALL, names: { fa: 'دسترسی برای معلولان', en: 'Accessible', ar: 'مناسب لذوي الإعاقة' } },
  { key: 'pet_friendly', icon: 'pet', businessTypes: FOOD, names: { fa: 'ورود حیوان خانگی آزاد', en: 'Pet Friendly', ar: 'يسمح بالحيوانات الأليفة' } },
  { key: 'family_area', icon: 'family', businessTypes: ['restaurant', 'cafe', 'food_court'], names: { fa: 'فضای خانوادگی', en: 'Family Area', ar: 'قسم العائلات' } },
]

function languageOf(locale: string): AmenityLanguage {
  const code = locale.slice(0, 2) as AmenityLanguage
  return AMENITY_LANGUAGES.includes(code) ? code : 'fa'
}

/** The mock catalog for some business types, named in `locale`. */
export function mockAmenities(businessTypes: readonly string[] | undefined, locale: string): Amenity[] {
  const lang = languageOf(locale)
  const wanted = new Set((businessTypes ?? []).filter(Boolean))
  return MOCK_AMENITIES.filter((a) => !wanted.size || a.businessTypes.some((t) => wanted.has(t))).map((a) => ({
    key: a.key,
    icon: a.icon,
    businessTypes: a.businessTypes,
    name: a.names[lang] || a.names.fa,
  }))
}

/** A key from the English name: "Prayer room" → "prayer_room". */
export function keyFromName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

const fold = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** The catalog key a stored value stands for ("WiFi" → "wifi"), or null for free text. */
export function amenityKeyOf(catalog: readonly Amenity[], value: string): string | null {
  if (catalog.some((a) => a.key === value)) return value
  const folded = fold(value)
  if (!folded) return null
  return catalog.find((a) => fold(a.key) === folded || fold(a.name) === folded)?.key ?? null
}

/** A stored value's name: the catalog name in the page language, or the value as written. */
export function amenityName(catalog: readonly Amenity[], value: string): string {
  const key = amenityKeyOf(catalog, value)
  return (key && catalog.find((a) => a.key === key)?.name) || value
}

export const amenitiesService = {
  /** Active amenities for these business types (all of them when none), named in the page language. */
  async list(businessTypes: readonly string[] | undefined, locale: string, includeInactive = false): Promise<Amenity[]> {
    if (USE_MOCK) return mockAmenities(businessTypes, locale)
    const types = (businessTypes ?? []).filter(Boolean)
    const params: Record<string, string> = {}
    if (types.length) params.business_types = types.join(',')
    if (includeInactive) params.include_inactive = '1'
    const { data } = await api.get<Amenity[]>('/branches/amenities/', {
      params,
      headers: { 'Accept-Language': languageOf(locale) },
    })
    return Array.isArray(data) ? data : []
  },
}

export const amenitiesAdminService = {
  async list() {
    const { data } = await api.get<AmenityRow[]>(ADMIN)
    return data
  },
  async create(input: AmenityInput) {
    const { data } = await api.post<AmenityRow>(ADMIN, input)
    return data
  },
  async update(id: number, input: AmenityInput) {
    const { data } = await api.patch<AmenityRow>(`${ADMIN}${id}/`, input)
    return data
  },
  async remove(id: number) {
    await api.delete(`${ADMIN}${id}/`)
  },
  async reorder(ids: number[]) {
    const { data } = await api.post<AmenityRow[]>(`${ADMIN}reorder/`, { ids })
    return data
  },
  /** AI fills the empty languages (of `ids`, or of every amenity). */
  async translate(ids?: number[]) {
    const { data } = await api.post<{ translated: number; results: AmenityRow[] }>(`${ADMIN}translate/`, ids?.length ? { ids } : {})
    return data
  },
}
