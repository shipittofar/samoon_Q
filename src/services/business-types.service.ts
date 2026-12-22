/**
 * Business types and their categories. Each type names its own category
 * section ("Cuisine", "Fitness Type") and owns its categories; superusers
 * keep both in /console/platform/business-types. A business stores type slugs
 * and category ids. Amenities are a separate list (amenities.service).
 */
import api from './axios.instance'
import { mockBusinessTypes } from './business-types.mock'

export const CATALOG_LANGUAGES = ['fa', 'en', 'ar'] as const
export type CatalogLanguage = (typeof CATALOG_LANGUAGES)[number]
export type CatalogNames = Partial<Record<CatalogLanguage, string>>

export interface CategoryOption {
  id: number
  slug: string
  name: string
  /** False: businesses that have it keep it, nobody can newly choose it. */
  active: boolean
}

/** One business type as owners and visitors see it: named in the page language. */
export interface BusinessTypeOption {
  slug: string
  name: string
  icon: string
  /** Title of its category section. */
  categoryLabel: string
  active: boolean
  categories: CategoryOption[]
}

/** A category a business or branch has. */
export interface ChosenCategory {
  id: number
  slug: string
  name: string
  businessType: string
  /** Title of its section: the type's category label. */
  label: string
}

export interface CategoryRow {
  id: number
  slug: string
  names: CatalogNames
  missing: CatalogLanguage[]
  is_active: boolean
  sort_order: number
  usage: { businesses: number; branches: number; requests: number }
}

/** One business type on the superuser page: every language. */
export interface BusinessTypeRow {
  id: number
  slug: string
  names: CatalogNames
  category_labels: CatalogNames
  missing: CatalogLanguage[]
  icon: string
  is_active: boolean
  sort_order: number
  /** Named in code: can be turned off, not deleted. */
  built_in: boolean
  businesses: number
  categories: CategoryRow[]
}

export interface BusinessTypeInput {
  names?: CatalogNames
  category_labels?: CatalogNames
  icon?: string
  is_active?: boolean
}
export type CategoryInput = Pick<BusinessTypeInput, 'names' | 'is_active'>

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const TYPES = '/superadmin/business-types/'
const CATEGORIES = '/superadmin/business-categories/'

/**
 * The chosen ids that still fit these business types. An id the catalog does
 * not know (added a moment ago) stays; the server has the last word.
 */
export function categoriesFor(catalog: readonly BusinessTypeOption[], types: readonly string[], ids: readonly number[]): number[] {
  const typeOf = new Map(catalog.flatMap((t) => t.categories.map((c) => [c.id, t.slug] as const)))
  return ids.filter((id) => {
    const type = typeOf.get(id)
    return type === undefined || types.includes(type)
  })
}

/** Chosen categories under their section titles, in order: [["Cuisine", […]]]. */
export function groupCategories(categories: readonly ChosenCategory[] | undefined): [string, ChosenCategory[]][] {
  const groups = new Map<string, ChosenCategory[]>()
  for (const category of categories ?? []) groups.set(category.label, [...(groups.get(category.label) ?? []), category])
  return [...groups]
}

export const businessTypesService = {
  /** Every business type with its categories, named in the page language; disabled ones too. */
  async list(locale: string): Promise<BusinessTypeOption[]> {
    if (USE_MOCK) return mockBusinessTypes(locale)
    const { data } = await api.get<BusinessTypeOption[]>('/public/business-types/', {
      params: { include_inactive: '1' },
      headers: { 'Accept-Language': locale },
    })
    return Array.isArray(data) ? data : []
  },
}

/** Every change answers with the whole list, so counts and order stay right. */
export const businessTypesAdminService = {
  async list() {
    return (await api.get<BusinessTypeRow[]>(TYPES)).data
  },
  async create(input: BusinessTypeInput) {
    return (await api.post<BusinessTypeRow[]>(TYPES, input)).data
  },
  async update(id: number, input: BusinessTypeInput) {
    return (await api.patch<BusinessTypeRow[]>(`${TYPES}${id}/`, input)).data
  },
  async remove(id: number) {
    return (await api.delete<BusinessTypeRow[]>(`${TYPES}${id}/`)).data
  },
  async reorder(ids: number[]) {
    return (await api.post<BusinessTypeRow[]>(`${TYPES}reorder/`, { ids })).data
  },
  /** AI fills the empty languages of a type and its categories, or of all of them. */
  async translate(ids?: number[]) {
    return (await api.post<{ translated: number; results: BusinessTypeRow[] }>(`${TYPES}translate/`, ids ? { ids } : {})).data
  },
  async addCategory(typeId: number, input: CategoryInput) {
    return (await api.post<BusinessTypeRow[]>(`${TYPES}${typeId}/categories/`, input)).data
  },
  async updateCategory(id: number, input: CategoryInput) {
    return (await api.patch<BusinessTypeRow[]>(`${CATEGORIES}${id}/`, input)).data
  },
  async reorderCategories(typeId: number, ids: number[]) {
    return (await api.post<BusinessTypeRow[]>(`${TYPES}${typeId}/categories/reorder/`, { ids })).data
  },
  /** A category in use needs `replaceWith`: whoever has it gets that one instead. */
  async removeCategory(id: number, replaceWith?: number) {
    return (await api.delete<BusinessTypeRow[]>(`${CATEGORIES}${id}/`, { params: replaceWith ? { replace_with: replaceWith } : {} })).data
  },
}
