/**
 * Placeholder picture per business type: what a card shows when the business
 * has no cover of its own. Superusers set them in
 * /console/platform/type-pictures; a type without one uses the built-in drawing.
 */
import api from './axios.instance'
import type { BusinessTypeValue } from './superadmin.service'
import { resolveMediaUrl } from '@/utils/media-url'

export type TypePictures = Partial<Record<string, string>>

export interface TypePictureRow {
  business_type: BusinessTypeValue
  label: string
  image_url: string | null
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const ADMIN = '/superadmin/type-pictures/'

export const typePicturesService = {
  async all(): Promise<TypePictures> {
    if (USE_MOCK) return {}
    const { data } = await api.get<Record<string, string>>('/branches/type-pictures/')
    const out: TypePictures = {}
    for (const [type, url] of Object.entries(data ?? {})) {
      const resolved = resolveMediaUrl(url)
      if (resolved) out[type] = resolved
    }
    return out
  },
}

const withUrls = (rows: TypePictureRow[]) => rows.map((r) => ({ ...r, image_url: resolveMediaUrl(r.image_url) ?? null }))

export const typePicturesAdminService = {
  async list() {
    const { data } = await api.get<TypePictureRow[]>(ADMIN)
    return withUrls(data)
  },
  async set(type: BusinessTypeValue, imageAssetId: string) {
    const { data } = await api.put<TypePictureRow[]>(`${ADMIN}${type}/`, { image_asset_id: imageAssetId })
    return withUrls(data)
  },
  async remove(type: BusinessTypeValue) {
    const { data } = await api.delete<TypePictureRow[]>(`${ADMIN}${type}/`)
    return withUrls(data)
  },
}
