/**
 * Ready-made menu pictures. Superusers keep the bank per business type
 * (/console/platform/menu-pictures); whoever adds a menu item gets the ones
 * that fit its name or category, and the business gets its own copy.
 */
import api from './axios.instance'
import type { BusinessTypeValue } from './superadmin.service'
import type { CatalogLanguage } from './catalog.service'
import { resolveMediaUrl } from '@/utils/media-url'

export interface MenuPicture {
  id: string
  name: string
  translations: Partial<Record<CatalogLanguage, { name?: string }>>
  /** Other names of what is in the picture. */
  keywords: string[]
  /** Names of the menu categories it suits. */
  category_words: string[]
  /** Empty = suggested to every kind of business. */
  business_types: BusinessTypeValue[]
  is_active: boolean
  sort_order: number
  image_url: string | null
}

export type MenuPictureInput = Omit<MenuPicture, 'id' | 'image_url'> & { image_asset_id?: string }

/** Why a picture is suggested: same name, a name like it, or the item's category. */
export type PictureReason = 'name' | 'similar' | 'category' | 'search'

export interface SuggestedPicture {
  asset: string
  name: string
  reason: PictureReason
  image_url: string
}

const ADMIN = '/superadmin/menu-pictures/'

export const menuPicturesAdminService = {
  async list() {
    const { data } = await api.get<MenuPicture[]>(ADMIN)
    return data
  },
  async create(body: Partial<MenuPictureInput> & { name: string; image_asset_id: string }) {
    const { data } = await api.post<MenuPicture>(ADMIN, body)
    return data
  },
  async update(id: string, body: Partial<MenuPictureInput>) {
    const { data } = await api.patch<MenuPicture>(`${ADMIN}${id}/`, body)
    return data
  },
  async remove(id: string) {
    await api.delete(`${ADMIN}${id}/`)
  },
}

export const menuPicturesService = {
  /** With `search` (even empty) every picture is looked through; otherwise the best matches. */
  async suggestions(branchId: string, params: { name?: string; category?: string; search?: string }) {
    const { data } = await api.get<{ results: (Omit<SuggestedPicture, 'image_url'> & { image_url: string | null })[]; total: number }>(
      `/menu/branches/${branchId}/pictures/`,
      { params },
    )
    return {
      total: data.total,
      results: data.results
        .filter((p) => p.image_url)
        .map((p): SuggestedPicture => ({ ...p, image_url: resolveMediaUrl(p.image_url) ?? '' })),
    }
  },
  /** The business's own copy, to be saved as an item's image_asset_id. */
  async copy(branchId: string, asset: string, signal?: AbortSignal) {
    const { data } = await api.post<{ asset_id: string }>(`/menu/branches/${branchId}/pictures/copy/`, { asset }, { signal })
    return data.asset_id
  },
}

/** "pizza, پیتزا، …" → its words, trimmed and without repeats. */
export function splitWords(text: string): string[] {
  return [...new Set(text.split(/[,،;؛\n]/).map((w) => w.trim()).filter(Boolean))]
}

/** A name to start from for an uploaded file; empty when the file name says nothing (IMG_1234.jpg). */
export function nameFromFile(fileName: string): string {
  const name = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return /^(img|image|dsc|dscn|photo|pxl|screenshot|whatsapp image|عکس)?[\s\d()]*$/i.test(name) ? '' : name
}
