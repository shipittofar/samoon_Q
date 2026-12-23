/**
 * Wire contract for GET /api/public/discover/
 */

import type { TenantStatus, TenantBranding, TenantTheme } from '@/types'
import type { BranchCheckout, BranchBusinessHours, BranchServiceArea } from '@/types/branch'
import type { TenantMarketplaceSettings } from '@/types/marketplace'

/** Branch summary embedded in a discover tenant result. */
export interface DiscoverBranch {
  id: string
  slug: string
  name: string
  description?: string
  /** Branch logo. */
  image?: string
  coverImage?: string
  heroImage?: string
  openNow: boolean
  todayHours?: string
  phone_number?: string
  email?: string
  location: {
    address: string
    /** For showing: street and city in the page's language and order. Forms edit `address`. */
    displayAddress?: string
    city: string
    country?: string
    /** Phase L3 — needed for distance / map pins. */
    latitude?: number
    longitude?: number
  }
  /** Phase L1 — custom service area; omitted/null = fallback chain. */
  serviceArea?: BranchServiceArea | null
  /** The border of the branch's city (fetched from /public/city-areas/). */
  cityAreaId?: number | null
  /** Phase L2 — pin confirmation time; null = unverified. */
  locationVerifiedAt?: string | null
  checkout?: BranchCheckout
  businessHours?: BranchBusinessHours[]
  /** IANA zone of the branch; missing or "UTC" means the platform's zone. */
  timeZone?: string
  currency?: string
  marketplaceVisible?: boolean
  reservationsEnabled?: boolean
  maxCapacity?: number
  categories?: import('@/services/business-types.service').ChosenCategory[]
  amenities?: string[]
  /** Phase L3 — menu item names (normalized server-side optional) for item search. */
  menuItemNames?: string[]
  /** Phase L3 — menu category names (e.g. "Pizza") for item search. */
  menuCategoryNames?: string[]
}

/**
 * Discover marketplace projection: tenant listing metadata plus optional
 * computed fields provided by the public Discover API (not Tenant.settings).
 */
export type DiscoverMarketplace = TenantMarketplaceSettings & {
  openNow?: boolean
  branchCount?: number
  primaryBranchSlug?: string
}

/** Single tenant entry in the discover response. */
export interface DiscoverTenant {
  id: string
  slug: string
  name: string
  /** Tenant-owned public description. Independent of Branch.description. */
  description?: string
  /** Public visibility — prefer over `status` for catalog show/hide. */
  is_active?: boolean
  /** Operational state only — not used for discover visibility. */
  status: TenantStatus
  created_at: string
  businessTypes: string[]
  categories?: import('@/services/business-types.service').ChosenCategory[]
  /** Tenant logo. Not Discover avatar or cover. */
  image?: string
  discoverAvatar?: string
  discoverCover?: string
  heroImage?: string
  featureFlags?: Record<string, boolean>
  contactEmail?: string
  contactPhone?: string
  /** Canonical tenant branding (colors/fonts). Prefer over legacy `theme`. */
  branding?: TenantBranding
  /**
   * Legacy Discover branding mirror — compatibility only.
   * New frontend logic must prefer `branding`.
   */
  theme?: TenantTheme
  marketplace?: DiscoverMarketplace
  branches?: DiscoverBranch[]
}

export interface DiscoverResponse {
  count: number
  results: DiscoverTenant[]
}
