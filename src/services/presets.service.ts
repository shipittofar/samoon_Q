/**
 * Platform presets — ready-made settings superusers prepare for owners:
 * weekly working hours, reservation rules and website designs. An owner
 * applies one by filling their own form with it and saving as usual.
 */
import api from './axios.instance'
import type { BranchBusinessHours } from '@/types/branch'
import type { RuleValues } from './reservation-rules.service'
import type { BusinessTypeValue } from './superadmin.service'
import type { HeroConfig, HomepageLayout } from '@/types/website-builder'

export type PresetKind = 'working_hours' | 'reservation_rules' | 'website_layout'
export const PRESET_KINDS: PresetKind[] = ['working_hours', 'reservation_rules', 'website_layout']

/** Design-only part of a website layout (never the owner's texts or photos). */
export type WebsiteDesign = Partial<Pick<HomepageLayout, 'brandTheme' | 'theme' | 'sectionTemplates' | 'sections' | 'navItems'>> & {
  /** Hero layout only: background photos/videos are never part of a design. */
  heroConfig?: Partial<HeroConfig>
}

export interface PresetDataByKind {
  working_hours: { days: BranchBusinessHours[] }
  reservation_rules: RuleValues
  website_layout: WebsiteDesign
}

export interface PlatformPreset<K extends PresetKind = PresetKind> {
  id: string
  kind: K
  name: string
  description: string
  translations: Partial<Record<'en' | 'ar', { name?: string; description?: string }>>
  business_types: BusinessTypeValue[]
  is_active: boolean
  sort_order: number
  data: PresetDataByKind[K]
  created_at?: string
  updated_at?: string
}

export type PresetInput<K extends PresetKind> = Pick<
  PlatformPreset<K>,
  'name' | 'description' | 'translations' | 'business_types' | 'is_active' | 'sort_order' | 'data'
>

/** What an owner sees: text already in their language. */
export interface OwnerPreset<K extends PresetKind = PresetKind> {
  id: string
  name: string
  description: string
  data: PresetDataByKind[K]
}

export const presetAdminService = {
  async list<K extends PresetKind>(kind: K) {
    const { data } = await api.get<PlatformPreset<K>[]>(`/superadmin/presets/${kind}/`)
    return data
  },
  async create<K extends PresetKind>(kind: K, body: PresetInput<K>) {
    const { data } = await api.post<PlatformPreset<K>>(`/superadmin/presets/${kind}/`, body)
    return data
  },
  async update<K extends PresetKind>(kind: K, id: string, body: Partial<PresetInput<K>>) {
    const { data } = await api.patch<PlatformPreset<K>>(`/superadmin/presets/${kind}/${id}/`, body)
    return data
  },
  async remove(kind: PresetKind, id: string) {
    await api.delete(`/superadmin/presets/${kind}/${id}/`)
  },
}

export const presetService = {
  async list<K extends PresetKind>(kind: K, params: { businessTypes?: string[]; language?: string } = {}) {
    const { data } = await api.get<OwnerPreset<K>[]>(`/platform/presets/${kind}/`, {
      params: {
        ...(params.businessTypes?.length ? { business_types: params.businessTypes.join(',') } : {}),
        ...(params.language ? { language: params.language } : {}),
      },
    })
    return data
  },
}
