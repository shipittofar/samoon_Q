import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { mockServiceability } from '@/lib/address-mock-data'
import { withoutEmpty } from '@/lib/delivery-address'
import type { CheckServiceabilityPayload, ServiceabilityResult } from '@/types/address'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 500) => new Promise((r) => setTimeout(r, ms))

/** POST /users/addresses/check-serviceability/ response (decimals as strings). */
interface ServiceabilityWire {
  serviceable: boolean
  assigned_branch?: { id: string; name: string } | null
  estimated_delivery_time?: number | null
  distance?: number | string | null
  minimum_order?: number | string | null
  reason?: string | null
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value == null || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * `delivery_fee` is left out on purpose: the backend's value is a fixed
 * placeholder that no business sets and that is not added to the order total.
 */
function fromWire(raw: ServiceabilityWire): ServiceabilityResult {
  return {
    deliverable: raw.serviceable === true,
    eta_minutes: raw.estimated_delivery_time ?? null,
    minimum_order: toNumber(raw.minimum_order),
    reason: raw.reason ?? null,
    branch: raw.assigned_branch
      ? {
          id: raw.assigned_branch.id,
          name: raw.assigned_branch.name,
          distance_km: toNumber(raw.distance) ?? undefined,
          status: 'active',
        }
      : null,
  }
}

export const serviceabilityService = {
  async check(payload: CheckServiceabilityPayload): Promise<ServiceabilityResult> {
    const latitude = payload.latitude ?? payload.delivery_address?.latitude ?? undefined
    const longitude = payload.longitude ?? payload.delivery_address?.longitude ?? undefined
    if (USE_MOCK) {
      await delay()
      return mockServiceability(payload.branch_id, latitude, longitude)
    }
    const { data } = await api.post<ServiceabilityWire>(ENDPOINTS.SERVICEABILITY.CHECK, {
      branch_id: payload.branch_id,
      ...(payload.address_id
        ? { address_id: payload.address_id }
        : { delivery_address: withoutEmpty({ ...payload.delivery_address, latitude, longitude }) }),
    })
    return fromWire(data)
  },
}
