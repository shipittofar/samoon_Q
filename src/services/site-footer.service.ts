/**
 * Site footer settings: GET /platform/footer/ (public) → { footer, stats };
 * PUT saves (platform superusers), DELETE goes back to the built-in footer.
 */
import { useQuery } from '@tanstack/react-query'
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import type { SiteFooterConfig, SiteFooterStats } from '@/lib/site-footer'

export interface SiteFooterResponse {
  footer: SiteFooterConfig | null
  stats: SiteFooterStats | null
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

export const SITE_FOOTER_QUERY_KEY = ['site-footer'] as const

export const siteFooterService = {
  async get(): Promise<SiteFooterResponse> {
    if (USE_MOCK) return { footer: null, stats: null }
    const { data } = await api.get<SiteFooterResponse>(ENDPOINTS.SITE_FOOTER)
    return data
  },
  async save(footer: SiteFooterConfig): Promise<SiteFooterResponse> {
    const { data } = await api.put<SiteFooterResponse>(ENDPOINTS.SITE_FOOTER, footer)
    return data
  },
  async reset(): Promise<SiteFooterResponse> {
    const { data } = await api.delete<SiteFooterResponse>(ENDPOINTS.SITE_FOOTER)
    return data
  },
}

/** The footer for visitors; a failed read just means the built-in footer. */
export function useSiteFooter() {
  return useQuery({
    queryKey: SITE_FOOTER_QUERY_KEY,
    queryFn: () => siteFooterService.get().catch(() => ({ footer: null, stats: null })),
    staleTime: 5 * 60_000,
  })
}
