/**
 * The customer's day route on the server, kept only for its alerts while
 * they are on it (backend day_route app). Mock mode keeps nothing.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import type { RouteAlertPayload } from '@/lib/planner/route-alerts'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

export const dayRouteService = {
  async save(payload: RouteAlertPayload): Promise<void> {
    if (USE_MOCK) return
    await api.put(ENDPOINTS.DAY_ROUTE, payload)
  },
  async end(): Promise<void> {
    if (USE_MOCK) return
    await api.delete(ENDPOINTS.DAY_ROUTE)
  },
}
