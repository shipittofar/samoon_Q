/**
 * Floor plan defaults a platform superuser sets (backend
 * floorplans/services/defaults.py): the fixed things the editor's palette
 * offers, and the table QR cards' template.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { FLOOR_PLAN_CHOICES } from './floor-plan.service'
import type { FixtureKind } from '@/types/floor-plan'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

export const CARD_SIZES = ['small', 'medium', 'large'] as const
export type CardSize = (typeof CARD_SIZES)[number]
export const HINT_LANGUAGES = ['fa', 'en', 'ar'] as const
export type HintLanguage = (typeof HINT_LANGUAGES)[number]

export interface PrintDefaults {
  size: CardSize
  show_branch: boolean
  show_details: boolean
  /** The line under the QR per language; empty = the built-in wording. */
  hint: Record<HintLanguage, string>
}

export interface FloorPlanDefaults {
  fixture_kinds: FixtureKind[]
  print: PrintDefaults
}

export interface PlatformFloorPlanDefaults extends FloorPlanDefaults {
  built_in: FloorPlanDefaults
  choices: { fixture_kinds: FixtureKind[]; card_sizes: CardSize[]; languages: HintLanguage[] }
  limits: { hint: number }
}

export const BUILT_IN_DEFAULTS: FloorPlanDefaults = {
  fixture_kinds: [...FLOOR_PLAN_CHOICES.fixture_kinds],
  print: { size: 'medium', show_branch: true, show_details: true, hint: { fa: '', en: '', ar: '' } },
}

/** The custom hint for a language, if the platform wrote one. */
export function printHint(print: PrintDefaults, locale: string): string {
  return (HINT_LANGUAGES as readonly string[]).includes(locale) ? print.hint[locale as HintLanguage].trim() : ''
}

// ── Mock (NEXT_PUBLIC_USE_MOCK): kept in memory ─────────────────────────────
let mockValue: FloorPlanDefaults = structuredClone(BUILT_IN_DEFAULTS)
const mockAdmin = (): PlatformFloorPlanDefaults => ({
  ...structuredClone(mockValue),
  built_in: BUILT_IN_DEFAULTS,
  choices: { fixture_kinds: [...FLOOR_PLAN_CHOICES.fixture_kinds], card_sizes: [...CARD_SIZES], languages: [...HINT_LANGUAGES] },
  limits: { hint: 120 },
})

export const floorPlanDefaultsService = {
  async current(): Promise<FloorPlanDefaults> {
    if (USE_MOCK) return structuredClone(mockValue)
    const { data } = await api.get<FloorPlanDefaults>(ENDPOINTS.FLOOR_PLANS.CONSOLE_DEFAULTS)
    return data
  },
  async platform(): Promise<PlatformFloorPlanDefaults> {
    if (USE_MOCK) return mockAdmin()
    const { data } = await api.get<PlatformFloorPlanDefaults>(ENDPOINTS.FLOOR_PLANS.PLATFORM_DEFAULTS)
    return data
  },
  async savePlatform(body: FloorPlanDefaults): Promise<PlatformFloorPlanDefaults> {
    if (USE_MOCK) {
      const order = FLOOR_PLAN_CHOICES.fixture_kinds
      mockValue = {
        fixture_kinds: order.filter((k) => body.fixture_kinds.includes(k)),
        print: {
          ...body.print,
          hint: Object.fromEntries(HINT_LANGUAGES.map((l) => [l, body.print.hint[l].split(/\s+/).filter(Boolean).join(' ')])) as PrintDefaults['hint'],
        },
      }
      return mockAdmin()
    }
    const { data } = await api.put<PlatformFloorPlanDefaults>(ENDPOINTS.FLOOR_PLANS.PLATFORM_DEFAULTS, body)
    return data
  },
}
