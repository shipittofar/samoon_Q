/**
 * Platform catalog — ready-made categories, items, tags and option groups.
 *
 * Superusers build it (/console/platform/catalog); owners pick entries from
 * "Suggestions" on their menu pages and the backend copies them into the
 * branch (an item brings its category, tags and option groups along).
 */
import api from './axios.instance'
import type { BusinessTypeValue } from './superadmin.service'

export type CatalogKind = 'categories' | 'items' | 'tags' | 'extra-groups'
export const CATALOG_KINDS: CatalogKind[] = ['categories', 'items', 'tags', 'extra-groups']
export type CatalogLanguage = 'en' | 'ar'
export const CATALOG_TRANSLATION_LANGUAGES: CatalogLanguage[] = ['en', 'ar']

export type CatalogTranslations = Partial<Record<CatalogLanguage, { name?: string; description?: string }>>

interface CatalogEntryBase {
  id: string
  name: string
  description: string
  translations: CatalogTranslations
  /** Empty = offered to every kind of business. */
  business_types: BusinessTypeValue[]
  is_active: boolean
  sort_order: number
  /** Picture (catalog_image upload); categories, items and tags only. */
  image_url?: string | null
  /** Write-only: an uploaded catalog_image asset id, or null to remove. */
  image_asset_id?: string | null
  created_at?: string
  updated_at?: string
}

export interface CatalogCategory extends CatalogEntryBase {
  item_count?: number
}
export interface CatalogTag extends CatalogEntryBase {
  icon: string
  color: string
}
export interface CatalogExtraOption {
  name: string
  price: string
  translations?: Partial<Record<CatalogLanguage, { name?: string }>>
}
export interface CatalogExtraGroup extends CatalogEntryBase {
  selection_type: 'single' | 'multiple'
  required: boolean
  min_selection: number
  max_selection: number
  extras: CatalogExtraOption[]
}
export interface CatalogItem extends CatalogEntryBase {
  category: string
  category_name?: string
  suggested_price: string
  calories: number | null
  preparation_time: number | null
  tags: string[]
  extra_groups: string[]
}

export interface CatalogEntryByKind {
  categories: CatalogCategory
  items: CatalogItem
  tags: CatalogTag
  'extra-groups': CatalogExtraGroup
}

export type CatalogInput<K extends CatalogKind> = Omit<CatalogEntryByKind[K], 'id' | 'created_at' | 'updated_at' | 'item_count' | 'category_name' | 'image_url'>

/** One row of an owner's suggestion list (text already in their language). */
export interface CatalogSuggestion {
  id: string
  name: string
  description: string
  already_added: boolean
  image_url?: string | null
  // items
  category?: string
  category_id?: string
  suggested_price?: string
  calories?: number | null
  preparation_time?: number | null
  tags?: string[]
  extra_groups?: string[]
  // tags
  icon?: string
  color?: string
  // extra groups
  selection_type?: 'single' | 'multiple'
  required?: boolean
  extras?: { name: string; price: string }[]
}

export interface CatalogImportResult {
  branches: number
  created: Record<CatalogKind, number>
  skipped: Record<CatalogKind, number>
}

export const catalogAdminService = {
  async list<K extends CatalogKind>(kind: K, params: { business_type?: string; category?: string } = {}) {
    const { data } = await api.get<CatalogEntryByKind[K][]>(`/superadmin/catalog/${kind}/`, { params })
    return data
  },
  async create<K extends CatalogKind>(kind: K, body: CatalogInput<K>) {
    const { data } = await api.post<CatalogEntryByKind[K]>(`/superadmin/catalog/${kind}/`, body)
    return data
  },
  async update<K extends CatalogKind>(kind: K, id: string, body: Partial<CatalogInput<K>>) {
    const { data } = await api.patch<CatalogEntryByKind[K]>(`/superadmin/catalog/${kind}/${id}/`, body)
    return data
  },
  async remove(kind: CatalogKind, id: string) {
    await api.delete(`/superadmin/catalog/${kind}/${id}/`)
  },
}

/** Kinds that can be imported/exported as CSV (option groups have nested options). */
export type CsvKind = Exclude<CatalogKind, 'extra-groups'>
export const CSV_KINDS: CsvKind[] = ['items', 'categories', 'tags']

export interface CsvRowReport {
  line: number
  name: string
  action: 'create' | 'update' | 'skip' | 'error'
  errors: string[]
  notes: string[]
}

export interface CsvReport {
  kind: CsvKind
  summary: { create: number; update: number; skip: number; error: number; new_categories: number; new_tags: number }
  unknown_columns: string[]
  rows: CsvRowReport[]
  result?: { created: number; updated: number; skipped: number; new_categories: number; new_tags: number }
}

/** Check / import / download CSV against `${base}/${kind}/import|export/`. */
function makeCsvService(base: string, filePrefix: string) {
  return {
    /** dryRun: check only (nothing is written); otherwise import (refused if any row has an error). */
    async upload(kind: CsvKind, file: File, options: { dryRun: boolean; onExisting: 'skip' | 'update' }) {
      const body = new FormData()
      body.append('file', file)
      body.append('dry_run', options.dryRun ? 'true' : 'false')
      body.append('on_existing', options.onExisting)
      const { data } = await api.post<CsvReport>(`${base}/${kind}/import/`, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      return data
    },
    /** Save the current entries (or, with template, an example file) as CSV. */
    async download(kind: CsvKind, { template = false }: { template?: boolean } = {}) {
      const { data } = await api.get<Blob>(`${base}/${kind}/export/`, {
        params: template ? { template: 1 } : undefined,
        responseType: 'blob',
      })
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = `${filePrefix}-${kind}${template ? '-template' : ''}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    },
  }
}

export type CsvService = ReturnType<typeof makeCsvService>

/** The platform menu library (superusers). */
export const catalogCsvService = makeCsvService('/superadmin/catalog', 'menu-library')

/** A branch's own menu (menu.manage to import, menu.view to download). */
export function branchMenuCsvService(branchId: string): CsvService {
  return makeCsvService(`/menu/branches/${branchId}/csv`, 'menu')
}

export const catalogService = {
  async suggestions(branchId: string, kind: CatalogKind, params: { search?: string; language?: string } = {}) {
    const { data } = await api.get<CatalogSuggestion[]>(`/menu/branches/${branchId}/catalog/${kind}/`, { params })
    return data
  },
  async importSelection(
    branchId: string,
    body: { kind: CatalogKind; ids: string[]; branch_ids?: string[]; prices?: Record<string, string>; language?: string },
  ) {
    const { data } = await api.post<CatalogImportResult>(`/menu/branches/${branchId}/catalog/import/`, body)
    return data
  },
}
