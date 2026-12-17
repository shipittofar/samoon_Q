import api from './axios.instance'
import { langParam } from '@/lib/menu-language'
import { ENDPOINTS } from './endpoints'
import { MOCK_BRANCH_CATEGORIES, MOCK_BRANCH_ITEMS, MOCK_BRANCH_EXTRA_GROUPS, MOCK_BRANCH_EXTRAS, MOCK_BRANCH_AVAILABLE_TAGS, getMockConsoleTags, setMockConsoleTags } from '@/lib/mock-data'
import {
  normalizeExtra,
  normalizeExtras,
  normalizeMenuItem,
  normalizeMenuItems,
  normalizePaginatedMenuItems,
  type BranchMenuItemsResponse,
  type ExtraWire,
  type MenuItemWire,
  type MenuItemsEnvelope,
} from '@/lib/menu-normalizers'
import { buildDrfPaginationParams, DEFAULT_PAGE_SIZE, paginateList } from '@/utils/pagination'
import type { Category, ConsoleMenuTag, DrfPaginationParams, Extra, ExtraGroup, MenuItem, MenuTag, PaginatedResponse } from '@/types'
import type { MenuItemWriteRequest } from '@/types/menu-item'
import type { CategoryWriteRequest } from '@/types/category'
import type { ExtraWriteRequest } from '@/types/extra'
import type { TagWriteRequest } from '@/types/tag'
const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 600) => new Promise((r) => setTimeout(r, ms))

export interface MenuFilters {
  category?: string
  search?: string
  min_price?: number
  max_price?: number
  min_rating?: number
  available?: boolean
  sort?: 'price_asc' | 'price_desc' | 'rating' | 'newest' | 'popular'
  /** Numeric tag IDs — sent as comma-separated `tags` query param. */
  tags?: number[]
  /** Only items that list every one of these ingredients. */
  ingredients?: string[]
  page?: number
  page_size?: number
}

/**
 * Query params for `getConsoleItems`.
 * Pagination defaults are applied in the service via `buildDrfPaginationParams`.
 *
 * Server-side search/category/status are not documented on
 * `GET /menu/console-menu/items/{branchId}/` — see `console-menu-client-filters.ts`.
 */
export type ConsoleMenuItemsParams = DrfPaginationParams

/** Query params for `getConsoleTags`. */
export type ConsoleMenuTagsParams = DrfPaginationParams & {
  search?: string
  ordering?: string
  is_active?: boolean
}

const DEFAULT_MOCK_BRANCH_ID = 'branch-rest-01'

/** Maps storefront MenuFilters to query params for GET /menu/items/branches/{branchId}/. */
function buildMenuItemQueryParams(filters?: MenuFilters): Record<string, string | number | boolean> {
  if (!filters) return {}

  const params: Record<string, string | number | boolean> = {}
  if (filters.category) params.category = filters.category
  if (filters.search) params.search = filters.search
  if (filters.min_price != null) params.min_price = filters.min_price
  if (filters.max_price != null) params.max_price = filters.max_price
  if (filters.min_rating != null) params.min_rating = filters.min_rating
  if (filters.available !== undefined) params.available = filters.available
  if (filters.sort) params.sort = filters.sort
  if (filters.tags?.length) params.tags = [...filters.tags].sort((a, b) => a - b).join(',')
  if (filters.ingredients?.length) params.ingredients = [...filters.ingredients].sort().join(',')
  if (filters.page != null) params.page = filters.page
  if (filters.page_size != null) params.page_size = filters.page_size
  return params
}

function mockImageFromRequest(payload: { image_asset_id?: string | null }, fallback = ''): string {
  if (payload.image_asset_id === null) return ''
  if (payload.image_asset_id) return `https://cdn.mock.local/assets/${payload.image_asset_id}`
  return fallback
}

function menuItemFromWriteRequest(
  branchId: string,
  payload: MenuItemWriteRequest,
  overrides: Partial<MenuItem> = {},
): MenuItem {
  const { image_asset_id: _image, ...fields } = payload
  return {
    id: overrides.id ?? `item-${Date.now()}`,
    branch_id: branchId,
    name: fields.name ?? 'New Item',
    slug: overrides.slug ?? `new-item-${Date.now()}`,
    description: fields.description ?? '',
    price: fields.price ?? 0,
    image: mockImageFromRequest(payload, overrides.image ?? ''),
    category_id: fields.category_id ?? '',
    available: fields.available ?? true,
    is_active: fields.is_active ?? true,
    rating: overrides.rating ?? 0,
    rating_count: overrides.rating_count ?? 0,
    preparation_time: fields.preparation_time ?? 15,
    is_featured: fields.is_featured ?? false,
    is_popular: fields.is_popular ?? false,
    tags: overrides.tags ?? [],
    extras: overrides.extras ?? [],
    discount: fields.discount,
    calories: fields.calories,
    // Phase 1 — service verticals (absent for food payloads).
    ...(fields.item_kind ? { item_kind: fields.item_kind } : {}),
    ...(fields.attributes ? { attributes: fields.attributes } : {}),
  }
}

/** Every menu-domain request is branch-scoped — there is no global/shared menu. */
function mockCategories(branchId: string): Category[] {
  return MOCK_BRANCH_CATEGORIES[branchId] ?? MOCK_BRANCH_CATEGORIES[DEFAULT_MOCK_BRANCH_ID]
}

function mockAvailableTags(branchId: string): MenuTag[] {
  return MOCK_BRANCH_AVAILABLE_TAGS[branchId] ?? MOCK_BRANCH_AVAILABLE_TAGS[DEFAULT_MOCK_BRANCH_ID]
}

function mockItems(branchId: string): MenuItem[] {
  return MOCK_BRANCH_ITEMS[branchId] ?? MOCK_BRANCH_ITEMS[DEFAULT_MOCK_BRANCH_ID]
}

function mockExtraGroups(branchId: string): ExtraGroup[] {
  return MOCK_BRANCH_EXTRA_GROUPS[branchId] ?? MOCK_BRANCH_EXTRA_GROUPS[DEFAULT_MOCK_BRANCH_ID]
}

function mockExtras(branchId: string): Extra[] {
  return MOCK_BRANCH_EXTRAS[branchId] ?? MOCK_BRANCH_EXTRAS[DEFAULT_MOCK_BRANCH_ID]
}

/** Public and console category lists are either a bare array or a DRF `{ results }` page. */
function categoryRows(data: unknown): unknown[] | null {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object' && Array.isArray((data as { results?: unknown }).results)) {
    return (data as { results: unknown[] }).results
  }
  return null
}

function normalizeCategory(raw: unknown): Category {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Partial<Category>
  return {
    id: String(row.id ?? ''),
    branch_id: String(row.branch_id ?? ''),
    name: row.name ?? '',
    slug: row.slug ?? '',
    description: row.description,
    image: row.image,
    icon: row.icon,
    sort_order: row.sort_order ?? 0,
    translations: row.translations,
    items_count: row.items_count,
    is_active: row.is_active ?? true,
    created_at: row.created_at ?? '',
  }
}

function isRetriableListError(err: unknown): boolean {
  const axiosErr = err as { isAxiosError?: boolean; code?: string; message?: string }
  const message = axiosErr?.message ?? (err instanceof Error ? err.message : '')
  if (message === 'Categories response did not include a list') return true
  return (
    axiosErr?.code === 'ECONNABORTED' ||
    axiosErr?.code === 'ECONNRESET' ||
    axiosErr?.code === 'ERR_BAD_RESPONSE' ||
    /aborted|empty response/i.test(message)
  )
}

/**
 * GET a branch category list. A 200 with an empty body makes `data.results`
 * undefined, which React Query rejects. Retry that once, then throw.
 */
async function fetchCategoryList(
  url: string,
  params?: Record<string, string | number>,
): Promise<Category[]> {
  const read = async () => {
    const { data } = await api.get<unknown>(url, params ? { params } : undefined)
    const rows = categoryRows(data)
    if (!rows) throw new Error('Categories response did not include a list')
    return rows.map(normalizeCategory)
  }
  try {
    return await read()
  } catch (err) {
    if (!isRetriableListError(err)) throw err
    return await read()
  }
}

export const menuService = {
  async getCategories(branchId: string, lang?: string): Promise<Category[]> {
    if (USE_MOCK) {
      await delay(400)
      return mockCategories(branchId)
    }
    // Public category list is paginated. Request the shared page size so All-view
    // section headings can name every category represented on the loaded item page.
    // A missing list still throws — never return undefined to React Query.
    return fetchCategoryList(ENDPOINTS.MENU.CATEGORY(branchId), {
      page: 1,
      page_size: DEFAULT_PAGE_SIZE,
      ...langParam(lang),
    })
  },

  async getAvailableTags(branchId: string, lang?: string): Promise<MenuTag[]> {
    if (USE_MOCK) {
      await delay(300)
      return mockAvailableTags(branchId)
    }
    const { data } = await api.get<MenuTag[]>(ENDPOINTS.MENU.AVAILABLE_TAGS(branchId), {
      params: langParam(lang),
    })
    return data
  },

  /** Ingredients of the published items, the most used first. */
  async getAvailableIngredients(branchId: string): Promise<{ name: string; count: number }[]> {
    if (USE_MOCK) {
      const counts = new Map<string, number>()
      mockItems(branchId).forEach((i) => i.ingredients?.forEach((n) => counts.set(n, (counts.get(n) ?? 0) + 1)))
      return [...counts].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count)
    }
    const { data } = await api.get<{ name: string; count: number }[]>(ENDPOINTS.MENU.AVAILABLE_INGREDIENTS(branchId))
    return data
  },

  async getConsoleCategories(branchId: string): Promise<Category[]> {
    if (USE_MOCK) {
      await delay(400)
      return mockCategories(branchId)
    }
    return fetchCategoryList(ENDPOINTS.MENU.CONSOLE_CATEGORY(branchId))
  },

  async getItems(branchId: string, filters?: MenuFilters, lang?: string): Promise<PaginatedResponse<MenuItem>> {
    if (USE_MOCK) {
      await delay(600)
      let items = [...mockItems(branchId)]

      if (filters?.category) {
        const cat = mockCategories(branchId).find(
          (c) => c.slug === filters.category || c.id === filters.category,
        )
        if (cat) items = items.filter((i) => i.category_id === cat.id)
      }

      if (filters?.search) {
        const q = filters.search.toLowerCase()
        items = items.filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.description.toLowerCase().includes(q) ||
            (i.ingredients ?? []).some((name) => name.toLowerCase().includes(q)),
        )
      }

      if (filters?.min_price) items = items.filter((i) => i.price >= filters.min_price!)
      if (filters?.max_price) items = items.filter((i) => i.price <= filters.max_price!)
      if (filters?.min_rating) items = items.filter((i) => i.rating >= filters.min_rating!)
      if (filters?.available !== undefined) items = items.filter((i) => i.available === filters.available)

      if (filters?.ingredients?.length) {
        items = items.filter((i) => filters.ingredients!.every((name) => i.ingredients?.includes(name)))
      }

      if (filters?.tags?.length) {
        const tagSlugs = mockAvailableTags(branchId)
          .filter((t) => filters.tags!.includes(t.id))
          .map((t) => t.slug.toLowerCase())
        if (tagSlugs.length > 0) {
          items = items.filter((item) =>
            tagSlugs.every((slug) =>
              (item.tags ?? []).some((t) => t.slug.toLowerCase() === slug),
            ),
          )
        }
      }

      if (filters?.sort) {
        switch (filters.sort) {
          case 'price_asc': items.sort((a, b) => a.price - b.price); break
          case 'price_desc': items.sort((a, b) => b.price - a.price); break
          case 'rating': items.sort((a, b) => b.rating - a.rating); break
          case 'popular': items.sort((a, b) => b.rating_count - a.rating_count); break
        }
      }

      return { count: items.length, next: null, previous: null, results: normalizeMenuItems(items) }
    }

    const { data } = await api.get<BranchMenuItemsResponse>(
      ENDPOINTS.MENU.PUBLIC_ITEMS(branchId),
      { params: { ...buildMenuItemQueryParams(filters), ...langParam(lang) } },
    )
    return normalizePaginatedMenuItems(data)
  },

  async getConsoleItems(
    branchId: string,
    params?: ConsoleMenuItemsParams,
  ): Promise<PaginatedResponse<MenuItem>> {
    const paginationParams = buildDrfPaginationParams(params)

    if (USE_MOCK) {
      await delay(400)
      return paginateList(
        mockItems(branchId),
        paginationParams.page,
        paginationParams.page_size,
      )
    }

    const { data } = await api.get<PaginatedResponse<MenuItemWire>>(ENDPOINTS.MENU.CONSOLE_ITEMS(branchId), {
      params: paginationParams,
    })
    return normalizePaginatedMenuItems(data)
  },
  async getItem(branchId: string, id: string, lang?: string): Promise<MenuItem> {
    if (USE_MOCK) {
      await delay(400)
      const item = mockItems(branchId).find((i) => i.id === id || i.slug === id)
      if (!item) throw new Error('Item not found')
      return normalizeMenuItem(item)
    }
    const { data } = await api.get<MenuItemWire>(ENDPOINTS.MENU.ITEM(id), {
      params: { branch_id: branchId, ...langParam(lang) },
    })
    return normalizeMenuItem(data)
  },

  async getConsoleItem(branchId: string): Promise<MenuItem[]> {
    if (USE_MOCK) {
      await delay(400)
      const item = mockItems(branchId).find((i) => i.id === branchId || i.slug === branchId)
      if (!item) throw new Error('Item not found')
      return [item]
    }
    const { data } = await api.get<PaginatedResponse<MenuItemWire>>(ENDPOINTS.MENU.CONSOLE_ITEM(branchId))
    return normalizeMenuItems(data.results)
  },

  async getFeatured(branchId: string, lang?: string): Promise<MenuItem[]> {
    if (USE_MOCK) {
      await delay(400)
      return mockItems(branchId).filter((i) => i.is_featured)
    }
    const { data } = await api.get<MenuItemsEnvelope>(ENDPOINTS.MENU.FEATURED, {
      params: { branch_id: branchId, ...langParam(lang) },
    })
    return normalizeMenuItems(data.results)
  },

  async getPopular(branchId: string, lang?: string): Promise<MenuItem[]> {
    if (USE_MOCK) {
      await delay(400)
      return mockItems(branchId).filter((i) => i.is_popular)
    }
    const { data } = await api.get<MenuItemsEnvelope>(ENDPOINTS.MENU.POPULAR, {
      params: { branch_id: branchId, ...langParam(lang) },
    })
    return normalizeMenuItems(data.results)
  },

  async getRelated(branchId: string, id: string, lang?: string): Promise<MenuItem[]> {
    if (USE_MOCK) {
      await delay(400)
      const items = mockItems(branchId)
      const item = items.find((i) => i.id === id)
      if (!item) return []
      return items.filter(
        (i) => i.category_id === item.category_id && i.id !== id,
      ).slice(0, 4)
    }
    const { data } = await api.get<MenuItemsEnvelope>(ENDPOINTS.MENU.RELATED(id), {
      params: { branch_id: branchId, ...langParam(lang) },
    })
    return normalizeMenuItems(data.results)
  },

  async search(branchId: string, query: string, lang?: string): Promise<MenuItem[]> {
    if (USE_MOCK) {
      await delay(300)
      const q = query.toLowerCase()
      return mockItems(branchId).filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.tags?.some(
            (t) =>
              t.name.toLowerCase().includes(q) ||
              t.slug.toLowerCase().includes(q),
          ),
      )
    }
    const { data } = await api.get<MenuItemsEnvelope>(ENDPOINTS.MENU.SEARCH, {
      params: { branch_id: branchId, q: query, ...langParam(lang) },
    })
    return normalizeMenuItems(data.results)
  },

  // ── Admin CRUD (P5.1) ──────────────────────────────────────────────────────

  async createItem(branchId: string, payload: MenuItemWriteRequest): Promise<MenuItem> {
    if (USE_MOCK) {
      await delay(800)
      return menuItemFromWriteRequest(branchId, payload)
    }
    const { data } = await api.post<MenuItemWire>(ENDPOINTS.MENU.ITEMS, { ...payload, branch_id: branchId })
    return normalizeMenuItem(data)
  },

  async consoleCreateItem(branchId: string, payload: MenuItemWriteRequest): Promise<MenuItem> {
    if (USE_MOCK) {
      await delay(800)
      return menuItemFromWriteRequest(branchId, payload)
    }
    const { data } = await api.post<MenuItemWire>(
      ENDPOINTS.MENU.CONSOLE_CREATE_ITEMS,
      { ...payload, branch_id: branchId },
    )
    return normalizeMenuItem(data)
  },

  async updateItem(branchId: string, id: string, payload: MenuItemWriteRequest): Promise<MenuItem> {
    if (USE_MOCK) {
      await delay(600)
      const existing = mockItems(branchId).find((i) => i.id === id)
      const { image_asset_id: _image, ...fields } = payload
      const image = mockImageFromRequest(payload, existing?.image ?? '')
      return {
        ...(existing as MenuItem),
        ...fields,
        image,
        id,
        branch_id: branchId,
      }
    }
    const { data } = await api.patch<MenuItemWire>(ENDPOINTS.MENU.ITEM(id), payload, {
      params: { branch_id: branchId },
    })
    return normalizeMenuItem(data)
  },

  async deleteItem(branchId: string, id: string): Promise<void> {
    if (USE_MOCK) {
      await delay(400)
      return
    }
    await api.delete(ENDPOINTS.MENU.ITEM(id), { params: { branch_id: branchId } })
  },

  // ── Category Admin CRUD ────────────────────────────────────────────────────
  // Same conventions as the MenuItem admin CRUD above: branch-scoped, and in
  // mock mode returns a plausible response object without mutating the
  // underlying MOCK_BRANCH_CATEGORIES array (the caller's optimistic cache
  // update is what makes the change visible — identical to createItem/
  // updateItem/deleteItem's existing mock behavior).

  async createCategory(branchId: string, payload: CategoryWriteRequest): Promise<Category> {
    if (USE_MOCK) {
      await delay(600)
      const existing = mockCategories(branchId)
      const { image_asset_id: _image, ...fields } = payload
      const newCategory: Category = {
        id: `cat-${Date.now()}`,
        branch_id: branchId,
        name: fields.name ?? 'New Category',
        slug: `new-category-${Date.now()}`,
        description: fields.description,
        image: mockImageFromRequest(payload),
        icon: undefined,
        sort_order: fields.sort_order ?? existing.length + 1,
        is_active: fields.is_active ?? true,
        translations: fields.translations,
        created_at: new Date().toISOString(),
      }
      return newCategory
    }
    const { data } = await api.post<Category>(ENDPOINTS.MENU.CATEGORIES, { ...payload, branch_id: branchId })
    return data
  },

  async updateCategory(branchId: string, id: string, payload: CategoryWriteRequest): Promise<Category> {
    if (USE_MOCK) {
      await delay(500)
      const existing = mockCategories(branchId).find((c) => c.id === id)
      const { image_asset_id: _image, ...fields } = payload
      return {
        ...(existing as Category),
        ...fields,
        image: mockImageFromRequest(payload, existing?.image),
        id,
        branch_id: branchId,
      }
    }
    const { data } = await api.patch<Category>(ENDPOINTS.MENU.UPDATE_CATEGORY(branchId, id), payload)
    return normalizeCategory(data)
  },

  async deleteCategory(branchId: string, id: string): Promise<void> {
    if (USE_MOCK) {
      await delay(400)
      return
    }
    await api.delete(ENDPOINTS.MENU.DELETE_CATEGORY(branchId, id))
  },

  /** Persists a new sort order for a branch's categories (drag/up-down reorder in the Console). */
  async reorderCategories(branchId: string, orderedIds: string[]): Promise<Category[]> {
    if (USE_MOCK) {
      await delay(500)
      const byId = new Map(mockCategories(branchId).map((c) => [c.id, c]))
      return orderedIds
        .map((id, index) => {
          const cat = byId.get(id)
          return cat ? { ...cat, sort_order: index + 1 } : undefined
        })
        .filter((c): c is Category => !!c)
    }
    // The API has no bulk reorder: save the ones whose place changed.
    const current = new Map((await this.getConsoleCategories(branchId)).map((c) => [c.id, c]))
    const moved: Category[] = []
    for (const [index, id] of orderedIds.entries()) {
      const category = current.get(id)
      if (!category) continue
      moved.push(
        category.sort_order === index + 1
          ? category
          : await this.updateCategory(branchId, id, { sort_order: index + 1 }),
      )
    }
    return moved
  },

  // ── Extra Group Admin CRUD ─────────────────────────────────────────────────
  // Same conventions as Category/MenuItem admin CRUD: branch-scoped, mock mode
  // returns a plausible response object without mutating the underlying
  // MOCK_BRANCH_EXTRA_GROUPS array.

  async getExtraGroups(branchId: string, lang?: string): Promise<ExtraGroup[]> {
    if (USE_MOCK) {
      await delay(400)
      return mockExtraGroups(branchId)
    }
    const { data } = await api.get<ExtraGroup[]>(ENDPOINTS.MENU.EXTRA_GROUPS, {
      params: { branch_id: branchId, ...langParam(lang) },
    })
    return data
  },

  async getConsoleExtraGroups(branchId: string): Promise<ExtraGroup[]> {
    if (USE_MOCK) {
      await delay(400)
      return mockExtraGroups(branchId)
    }
    const { data } = await api.get<PaginatedResponse<ExtraGroup>>(ENDPOINTS.MENU.CONSOLE_EXTRA_GROUPS(branchId))
    return data.results
  },

  async createExtraGroup(branchId: string, payload: Partial<ExtraGroup>): Promise<ExtraGroup> {
    const scopedPayload = { ...payload, branch_id: branchId }
    if (USE_MOCK) {
      await delay(600)
      const existing = mockExtraGroups(branchId)
      const newGroup: ExtraGroup = {
        id: `grp-${Date.now()}`,
        branch_id: branchId,
        name: payload.name ?? 'New Group',
        description: payload.description,
        selection_type: payload.selection_type ?? 'multiple',
        required: payload.required ?? false,
        min_selection: payload.min_selection ?? 0,
        max_selection: payload.max_selection ?? 1,
        order: payload.order ?? existing.length + 1,
        is_active: payload.is_active ?? true,
        created_at: new Date().toISOString(),
        ...payload,
      }
      return newGroup
    }
    const { data } = await api.post<ExtraGroup>(ENDPOINTS.MENU.EXTRA_GROUPS, scopedPayload)
    return data
  },

  async updateExtraGroup(branchId: string, id: string, payload: Partial<ExtraGroup>): Promise<ExtraGroup> {
    if (USE_MOCK) {
      await delay(500)
      const existing = mockExtraGroups(branchId).find((g) => g.id === id)
      return { ...(existing as ExtraGroup), ...payload, id, branch_id: branchId }
    }
    const { data } = await api.patch<ExtraGroup>(ENDPOINTS.MENU.EXTRA_GROUP(id), payload, {
      params: { branch_id: branchId },
    })
    return data
  },

  async deleteExtraGroup(branchId: string, id: string): Promise<void> {
    if (USE_MOCK) {
      await delay(400)
      return
    }
    await api.delete(ENDPOINTS.MENU.EXTRA_GROUP(id), { params: { branch_id: branchId } })
  },

  /** Persists a new sort order for a branch's Extra Groups. */
  async reorderExtraGroups(branchId: string, orderedIds: string[]): Promise<ExtraGroup[]> {
    if (USE_MOCK) {
      await delay(500)
      const byId = new Map(mockExtraGroups(branchId).map((g) => [g.id, g]))
      return orderedIds
        .map((id, index) => {
          const grp = byId.get(id)
          return grp ? { ...grp, order: index + 1 } : undefined
        })
        .filter((g): g is ExtraGroup => !!g)
    }
    const { data } = await api.patch<ExtraGroup[]>(ENDPOINTS.MENU.EXTRA_GROUPS, { order: orderedIds }, {
      params: { branch_id: branchId },
    })
    return data
  },

  // ── Extra Admin CRUD ───────────────────────────────────────────────────────

  async getExtras(branchId: string, groupId?: string, lang?: string): Promise<Extra[]> {
    if (USE_MOCK) {
      await delay(400)
      const all = mockExtras(branchId)
      return groupId ? all.filter((e) => e.group_id === groupId) : all
    }
    const { data } = await api.get<Extra[]>(ENDPOINTS.MENU.EXTRAS, {
      params: { branch_id: branchId, group_id: groupId, ...langParam(lang) },
    })
    return data
  },

  async createExtra(branchId: string, payload: ExtraWriteRequest & { group_id: string }): Promise<Extra> {
    if (USE_MOCK) {
      await delay(600)
      const existing = mockExtras(branchId).filter((e) => e.group_id === payload.group_id)
      const { image_asset_id: _image, group_id, ...fields } = payload
      const newExtra: Extra = {
        id: `ext-${Date.now()}`,
        branch_id: branchId,
        group_id,
        name: fields.name ?? 'New Extra',
        description: fields.description,
        image: mockImageFromRequest(payload),
        price: fields.price ?? 0,
        available: fields.available ?? true,
        order: fields.order ?? existing.length + 1,
        created_at: new Date().toISOString(),
      }
      return newExtra
    }
    const { data } = await api.post<Extra>(ENDPOINTS.MENU.EXTRAS, { ...payload, branch_id: branchId })
    return data
  },

  async updateExtra(branchId: string, id: string, payload: ExtraWriteRequest): Promise<Extra> {
    if (USE_MOCK) {
      await delay(500)
      const existing = mockExtras(branchId).find((e) => e.id === id)
      const { image_asset_id: _image, ...fields } = payload
      return {
        ...(existing as Extra),
        ...fields,
        image: mockImageFromRequest(payload, existing?.image),
        id,
        branch_id: branchId,
      }
    }
    const { data } = await api.patch<Extra>(ENDPOINTS.MENU.EXTRA(id), payload, {
      params: { branch_id: branchId },
    })
    return data
  },

  async deleteExtra(branchId: string, id: string): Promise<void> {
    if (USE_MOCK) {
      await delay(400)
      return
    }
    await api.delete(ENDPOINTS.MENU.EXTRA(id), { params: { branch_id: branchId } })
  },

  // ── Tag Admin CRUD ─────────────────────────────────────────────────────────

  async getConsoleTags(
    branchId: string,
    params?: ConsoleMenuTagsParams,
  ): Promise<PaginatedResponse<ConsoleMenuTag>> {
    const paginationParams = buildDrfPaginationParams(params)

    if (USE_MOCK) {
      await delay(400)
      let tags = [...getMockConsoleTags(branchId)]

      if (params?.search) {
        const q = params.search.toLowerCase()
        tags = tags.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.slug.toLowerCase().includes(q) ||
            (t.description ?? '').toLowerCase().includes(q),
        )
      }

      if (params?.is_active !== undefined) {
        tags = tags.filter((t) => t.is_active === params.is_active)
      }

      if (params?.ordering) {
        const desc = params.ordering.startsWith('-')
        const field = desc ? params.ordering.slice(1) : params.ordering
        const readField = (tag: ConsoleMenuTag): string | number => {
          if (field === 'display_order') return tag.display_order
          if (field === 'name') return tag.name
          if (field === 'created_at') return tag.created_at
          if (field === 'item_count') return tag.item_count ?? 0
          return ''
        }
        tags.sort((a, b) => {
          const av = readField(a)
          const bv = readField(b)
          if (av < bv) return desc ? 1 : -1
          if (av > bv) return desc ? -1 : 1
          return 0
        })
      } else {
        tags.sort((a, b) => a.display_order - b.display_order)
      }

      return paginateList(tags, paginationParams.page, paginationParams.page_size)
    }

    const { data } = await api.get<PaginatedResponse<ConsoleMenuTag>>(
      ENDPOINTS.MENU.CONSOLE_TAGS(branchId),
      {
        params: {
          ...paginationParams,
          ...(params?.search ? { search: params.search } : {}),
          ...(params?.ordering ? { ordering: params.ordering } : {}),
          ...(params?.is_active !== undefined ? { is_active: params.is_active } : {}),
        },
      },
    )
    return data
  },

  async getConsoleTag(branchId: string, id: number): Promise<ConsoleMenuTag> {
    if (USE_MOCK) {
      await delay(300)
      const tag = getMockConsoleTags(branchId).find((t) => t.id === id)
      if (!tag) throw new Error('Tag not found')
      return tag
    }
    const { data } = await api.get<ConsoleMenuTag>(ENDPOINTS.MENU.CONSOLE_TAG(branchId, id))
    return data
  },

  async createTag(branchId: string, payload: TagWriteRequest): Promise<ConsoleMenuTag> {
    if (USE_MOCK) {
      await delay(600)
      const existing = getMockConsoleTags(branchId)
      const { image_asset_id: _image, ...fields } = payload
      const newTag: ConsoleMenuTag = {
        id: Date.now(),
        branch_id: branchId,
        name: fields.name ?? 'New Tag',
        slug: fields.slug ?? `tag-${Date.now()}`,
        description: fields.description ?? '',
        icon: fields.icon ?? '',
        image: mockImageFromRequest(payload),
        color: fields.color ?? '#f97316',
        is_active: fields.is_active ?? true,
        display_order: fields.display_order ?? existing.length + 1,
        item_count: 0,
        created_at: new Date().toISOString(),
      }
      setMockConsoleTags(branchId, [...existing, newTag])
      return newTag
    }
    const { data } = await api.post<ConsoleMenuTag>(
      ENDPOINTS.MENU.CONSOLE_TAGS(branchId),
      payload,
    )
    return data
  },

  async updateTag(branchId: string, id: number, payload: TagWriteRequest): Promise<ConsoleMenuTag> {
    if (USE_MOCK) {
      await delay(500)
      const existing = getMockConsoleTags(branchId)
      const current = existing.find((t) => t.id === id)
      const { image_asset_id: _image, ...fields } = payload
      const updated: ConsoleMenuTag = {
        ...(current as ConsoleMenuTag),
        ...fields,
        image: mockImageFromRequest(payload, current?.image),
        id,
        branch_id: branchId,
      }
      setMockConsoleTags(
        branchId,
        existing.map((t) => (t.id === id ? updated : t)),
      )
      return updated
    }
    const { data } = await api.patch<ConsoleMenuTag>(
      ENDPOINTS.MENU.CONSOLE_TAG(branchId, id),
      payload,
    )
    return data
  },

  async deleteTag(branchId: string, id: number): Promise<void> {
    if (USE_MOCK) {
      await delay(400)
      const existing = getMockConsoleTags(branchId)
      const tag = existing.find((t) => t.id === id)
      if (tag && (tag.item_count ?? 0) > 0) {
        throw Object.assign(new Error('Cannot delete tag assigned to menu items'), {
          response: { data: { detail: 'Cannot delete tag that is assigned to menu items.' } },
        })
      }
      setMockConsoleTags(
        branchId,
        existing.filter((t) => t.id !== id),
      )
      return
    }
    await api.delete(ENDPOINTS.MENU.CONSOLE_TAG(branchId, id))
  },

  // ── Menu Item ↔ Extra Group assignment ────────────────────────────────────

  /**
   * Attaches/detaches Extra Groups on a menu item and re-materializes the
   * item's flat `extras` field from the active extras across all currently
   * assigned groups — the exact shape FoodDetailModal/CartDrawer/checkout/
   * useCartStore already consume, so none of those need to change.
   */
  async assignExtraGroupsToItem(branchId: string, itemId: string, groupIds: string[]): Promise<MenuItem> {
    if (USE_MOCK) {
      await delay(500)
      const item = mockItems(branchId).find((i) => i.id === itemId)
      const allExtras = mockExtras(branchId)
      const materializedExtras = allExtras.filter((e) => groupIds.includes(e.group_id ?? '') && e.available)
      return {
        ...(item as MenuItem),
        id: itemId,
        branch_id: branchId,
        extra_group_ids: groupIds,
        extras: materializedExtras,
      }
    }
    const { data } = await api.patch<MenuItem>(ENDPOINTS.MENU.ITEM(itemId), { extra_group_ids: groupIds }, {
      params: { branch_id: branchId },
    })
    return data
  },
}
