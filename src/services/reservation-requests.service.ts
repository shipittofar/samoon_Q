/**
 * Suggested special requests on the reservation page:
 * GET /platform/reservation-requests/ (public) → { presets, customized };
 * PUT saves (platform superusers), DELETE goes back to the built-in list.
 * Later the list is ordered per guest; `tags` leave room for that.
 */
import { useQuery } from '@tanstack/react-query'
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'

export type RequestPresetLang = 'fa' | 'en' | 'ar'
export const REQUEST_PRESET_LANGS: RequestPresetLang[] = ['fa', 'en', 'ar']

export interface RequestPreset {
  id: string
  text: Partial<Record<RequestPresetLang, string>>
  enabled: boolean
  tags: string[]
}

export interface RequestPresetsResponse {
  presets: RequestPreset[]
  customized: boolean
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

/** The server's built-in list (platform_settings/services/reservation_requests.py), for mock mode. */
const MOCK_PRESETS: RequestPreset[] = [
  { id: 'birthday', text: { fa: 'تولد داریم', en: "It's a birthday", ar: 'لدينا عيد ميلاد' }, enabled: true, tags: ['occasion'] },
  { id: 'window', text: { fa: 'میز کنار پنجره', en: 'Table by the window', ar: 'طاولة بجانب النافذة' }, enabled: true, tags: ['seating'] },
  { id: 'quiet', text: { fa: 'جای آرام', en: 'A quiet spot', ar: 'مكان هادئ' }, enabled: true, tags: ['seating'] },
  { id: 'high-chair', text: { fa: 'صندلی کودک', en: 'High chair for a child', ar: 'كرسي أطفال' }, enabled: true, tags: ['family'] },
]
export const REQUEST_PRESETS_QUERY_KEY = ['reservation-request-presets'] as const

export const reservationRequestsService = {
  async get(): Promise<RequestPresetsResponse> {
    if (USE_MOCK) return { presets: MOCK_PRESETS, customized: false }
    const { data } = await api.get<RequestPresetsResponse>(ENDPOINTS.RESERVATION_REQUEST_PRESETS)
    return data
  },
  async save(presets: RequestPreset[]): Promise<RequestPresetsResponse> {
    const { data } = await api.put<RequestPresetsResponse>(ENDPOINTS.RESERVATION_REQUEST_PRESETS, { presets })
    return data
  },
  async reset(): Promise<RequestPresetsResponse> {
    const { data } = await api.delete<RequestPresetsResponse>(ENDPOINTS.RESERVATION_REQUEST_PRESETS)
    return data
  },
}

/** A preset's text in the reader's language, falling back to any other. */
export function presetText(preset: RequestPreset, locale: string): string {
  const lang = locale.slice(0, 2) as RequestPresetLang
  return (preset.text[lang] || preset.text.fa || preset.text.en || preset.text.ar || '').trim()
}

/** The enabled suggestions for guests; a failed read just shows none. */
export function useRequestPresets() {
  return useQuery({
    queryKey: REQUEST_PRESETS_QUERY_KEY,
    queryFn: () => reservationRequestsService.get().catch(() => ({ presets: [], customized: false })),
    staleTime: 10 * 60_000,
    select: (data) => data.presets.filter((p) => p.enabled),
  })
}
