// ============================================================
// P7.2 — Staff Management Domain Types
// ============================================================
import type { Role } from './rbac'
import type { AssignmentMode } from './rbac-api'

export type StaffStatus = 'pending' | 'active' | 'suspended' | 'removed'
export type InviteStatus = 'pending' | 'accepted' | 'expired' | 'cancelled'

export type StaffAuditAction =
  | 'staff.invited'
  | 'staff.role_changed'
  | 'staff.suspended'
  | 'staff.activated'
  | 'staff.removed'
  | 'staff.ownership_transferred'

/**
 * A staff member record.
 * Never conflated with the auth User — staff is a workforce concern, not an identity concern.
 *
 * P7.3 branch readiness: branchIds is optional and currently unused.
 *
 * P10.2.1: per docs/P10.1_OWNERSHIP_RBAC_ARCHITECTURE.md §1.1, Staff's
 * primary identity is moving from "belongs to one Tenant" to "belongs to
 * one Owner, independently scoped into any number of that Owner's Tenants
 * via StaffAssignment (src/types/ownership.ts)." `tenantId` is kept,
 * unchanged and required, for backward compatibility with every existing
 * consumer (staff.service.ts, the Staff Management console pages,
 * branch-access.service.ts) — it is NOT removed. It should be read as
 * "this staff member's original/home tenant record" going forward, not as
 * an access grant; access is determined by `StaffAssignment` rows once
 * P10.2.2 wires permission resolution to read them (§4.4), not by this
 * field. New code should prefer `ownerId` + `StaffAssignment` over
 * `tenantId` wherever a choice exists.
 */
export interface StaffMember {
  id: string
  tenantId: string
  userId: string
  email: string
  firstName: string
  lastName: string
  avatar?: string
  status: StaffStatus
  roles: Role[]
  invitedAt: string
  activatedAt?: string
  lastSeenAt?: string
  createdBy: string
  /** Location ids granted by assignments (D2). */
  locationIds?: string[]
  /** Tenant membership id for assignment CRUD (D2). */
  membershipId?: string
  /**
   * Legacy alias — prefer `locationIds`. Kept for mock fixtures only.
   */
  branchIds?: string[]
  /**
   * P10.2.1 — FK to Owner.ownerId (src/types/ownership.ts). Additive and
   * optional during the migration window (P10.1 §10.2/§10.3). Backfilled
   * via `ownership-migration.service.ts`'s `backfillTenantOwnership()`,
   * which also derives the matching value for this field.
   */
  ownerId?: string
  metadata?: Record<string, unknown>
}

/**
 * A pending invitation to join a tenant's staff.
 * Lifecycle: pending → accepted | expired | cancelled.
 */
export interface StaffInvite {
  id: string
  tenantId: string
  /** Email, or the phone number for a phone-only account. */
  email: string
  /** The invited account — for its role grants and for editing them. */
  userId?: string
  firstName?: string
  lastName?: string
  /** When the invitation was sent (or last resent). */
  invitedAt?: string
  /** Initial role slug/name from assignment preview (D2). */
  role?: string
  roleId?: string
  mode?: AssignmentMode
  allLocations?: boolean
  validFrom?: string | null
  validUntil?: string | null
  /** Legacy mock display — not used in production UI. */
  roles?: Role[]
  invitedBy: string
  expiresAt: string
  status: InviteStatus
  locationIds?: string[]
  /** @deprecated mock compat */
  branchIds?: string[]
}

/**
 * Represents a user's membership record for a specific tenant.
 * Supports the multi-tenant scenario: one User → many TenantMemberships.
 */
export interface TenantMembership {
  userId: string
  tenantId: string
  staffMemberId: string
  roles: Role[]
  status: StaffStatus
  joinedAt: string
}

/**
 * Aggregate analytics for the staff management dashboard.
 * Derived client-side from the staff list — no separate endpoint needed.
 */
export interface StaffAnalytics {
  totalStaff: number
  activeStaff: number
  pendingInvites: number
  suspendedStaff: number
  byRole: Record<Role, number>
}

// ── DTOs ─────────────────────────────────────────────────────────────────────

/** One of the signed-in person's own pending invitations to join a business's staff. */
export interface MyInvitation {
  id: string
  invitedAt: string
  business: { id: string; name: string; slug: string }
  invitedBy: string | null
  roles: Array<{
    name: string
    slug: string
    mode: AssignmentMode
    allLocations: boolean
    /** Branch names; empty when allLocations. */
    locations: string[]
    validFrom: string | null
    validUntil: string | null
  }>
}

/** Result of looking up one account by its full email or phone number. */
export type StaffUserLookup =
  | { found: false }
  | {
      found: true
      user: {
        id: string
        firstName: string
        lastName: string
        /** Masked email or phone, e.g. "+98912***4567". */
        contact: string
      }
      /** How the person already stands in this tenant; null when not a member. */
      membershipStatus: StaffStatus | null
      isOwner: boolean
    }

export interface InviteStaffPayload {
  /** Account id from the lookup. */
  userId: string
  /** What the admin typed (email or phone) — for the audit log and mock data. */
  email: string
  role_id: string
  location_ids: string[]
  all_locations: boolean
  mode: AssignmentMode
  valid_from?: string | null
  valid_until?: string | null
}

export interface UpdateStaffRolesPayload {
  roles: Role[]
  locationIds?: string[]
  /** @deprecated use locationIds */
  branchIds?: string[]
}

export interface TransferOwnershipPayload {
  targetMemberId: string
}

/**
 * Structured audit event for staff actions.
 * Attach a listener via staffService.staffAuditHooks.subscribe() for P7.6 integration.
 */
export interface StaffAuditEvent {
  action: StaffAuditAction
  staffMemberId?: string
  inviteId?: string
  tenantId: string
  performedBy?: string
  metadata?: Record<string, unknown>
  timestamp: string
}
