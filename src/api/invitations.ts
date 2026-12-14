import {
  createStaffMembership,
  listStaffMemberships,
  removeStaffMembership,
  resendStaffMembershipInvite,
  getStaffMembership,
} from './rbac'
import { normalizeStaffMember } from './staff'
import api from './client'
import { ENDPOINTS } from '@/services/endpoints'
import type { StaffInvite, InviteStatus, StaffStatus, StaffUserLookup } from '@/types/staff'
import type { Role } from '@/types/rbac'
import type { AssignmentMode } from '@/types/rbac-api'
import type { StaffMember } from '@/types/staff'

type WireRecord = Record<string, unknown>

function asRecord(value: unknown): WireRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as WireRecord)
    : null
}

function pickString(record: WireRecord, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const v = record[key]
    if (typeof v === 'string' && v.length > 0) return v
  }
  return undefined
}

/**
 * A membership row as an invite. The backend sends the tenant as `tenant` and
 * a phone-only account has no email — the phone number stands in for it.
 */
export function normalizeInvite(raw: unknown, fallbackTenantId?: string): StaffInvite | null {
  const r = asRecord(raw)
  if (!r) return null
  const id = pickString(r, 'id', 'membership_id', 'membershipId')
  const tenantId = pickString(r, 'tenantId', 'tenant_id', 'tenant') ?? fallbackTenantId
  const userObj = asRecord(r.user) ?? asRecord(r.user_data)
  const email =
    pickString(r, 'email') ??
    (userObj ? pickString(userObj, 'email') : undefined) ??
    pickString(r, 'phone_number', 'phoneNumber') ??
    (userObj ? pickString(userObj, 'phone_number', 'phoneNumber') : undefined)
  if (!id || !tenantId || !email) return null

  const rolesRaw = r.roles
  const roles: Role[] | undefined = Array.isArray(rolesRaw)
    ? rolesRaw.filter((x): x is Role => typeof x === 'string')
    : undefined

  const roleId = pickString(r, 'roleId', 'role_id')
  const roleObj = asRecord(r.role)
  const role =
    pickString(r, 'role') ??
    pickString(r, 'role_slug', 'roleSlug') ??
    (roleObj ? pickString(roleObj, 'slug', 'name') : undefined) ??
    (roles && roles.length > 0 ? roles[0] : undefined)

  const modeRaw = pickString(r, 'mode')
  const mode: AssignmentMode | undefined =
    modeRaw === 'read' || modeRaw === 'manage' ? modeRaw : undefined

  const allLocationsRaw = r.allLocations ?? r.all_locations
  const allLocations = typeof allLocationsRaw === 'boolean' ? allLocationsRaw : undefined

  const statusRaw = pickString(r, 'status') ?? 'pending'
  const status: InviteStatus =
    statusRaw === 'pending' ||
    statusRaw === 'accepted' ||
    statusRaw === 'expired' ||
    statusRaw === 'cancelled'
      ? statusRaw
      : 'pending'

  const locationIdsRaw = r.locationIds ?? r.location_ids
  const locationIds = Array.isArray(locationIdsRaw)
    ? locationIdsRaw.filter((x): x is string => typeof x === 'string')
    : undefined

  const validFrom = pickString(r, 'validFrom', 'valid_from') ?? null
  const validUntil = pickString(r, 'validUntil', 'valid_until') ?? null

  return {
    id,
    tenantId,
    email,
    role,
    roleId,
    mode,
    allLocations,
    validFrom: validFrom ?? undefined,
    validUntil: validUntil ?? undefined,
    roles,
    invitedBy: pickString(r, 'invitedBy', 'invited_by', 'created_by', 'createdBy') ?? '',
    expiresAt:
      pickString(r, 'expiresAt', 'expires_at', 'invite_expires_at', 'inviteExpiresAt') ?? '',
    status,
    locationIds,
  }
}

export interface InviteStaffBody {
  user_id: string
  role_id: string
  location_ids: string[]
  all_locations: boolean
  mode: AssignmentMode
  valid_from?: string | null
  valid_until?: string | null
}

export async function listInvites(tenantId: string): Promise<StaffInvite[]> {
  const page = await listStaffMemberships(tenantId, { status: 'pending' })
  return page.results
    .map((row) => normalizeInvite(row, tenantId))
    .filter((i): i is StaffInvite => i !== null)
}

export async function inviteStaff(tenantId: string, body: InviteStaffBody): Promise<StaffInvite> {
  const data = await createStaffMembership(tenantId, {
    user: body.user_id,
    role_id: body.role_id,
    location_ids: body.location_ids,
    all_locations: body.all_locations,
    mode: body.mode,
    valid_from: body.valid_from ?? null,
    valid_until: body.valid_until ?? null,
  })
  const invite = normalizeInvite(data, tenantId)
  if (!invite) throw new Error('Invalid invite response')
  return invite
}

/** One account by its full email or phone number; the identifier goes in the body. */
export async function lookupStaffUser(tenantId: string, identifier: string): Promise<StaffUserLookup> {
  const { data } = await api.post<unknown>(ENDPOINTS.RBAC.STAFF_USER_LOOKUP(tenantId), { identifier })
  const r = asRecord(data)
  const userObj = r ? asRecord(r.user) : null
  const userId = userObj ? pickString(userObj, 'id') : undefined
  if (!r || r.found !== true || !userObj || !userId) return { found: false }
  const statusRaw = pickString(r, 'membership_status', 'membershipStatus')
  const membershipStatus: StaffStatus | null =
    statusRaw === 'pending' || statusRaw === 'active' || statusRaw === 'suspended' || statusRaw === 'removed'
      ? statusRaw
      : null
  return {
    found: true,
    user: {
      id: userId,
      firstName: pickString(userObj, 'first_name', 'firstName') ?? '',
      lastName: pickString(userObj, 'last_name', 'lastName') ?? '',
      contact: pickString(userObj, 'contact') ?? '',
    },
    membershipStatus,
    isOwner: r.is_owner === true || r.isOwner === true,
  }
}

export async function cancelInvite(tenantId: string, membershipId: string): Promise<StaffInvite> {
  const existing = await getStaffMembership(tenantId, membershipId)
  await removeStaffMembership(tenantId, membershipId)
  const invite = normalizeInvite(existing, tenantId)
  if (!invite) throw new Error(`Invite not found: ${membershipId}`)
  return { ...invite, status: 'cancelled' }
}

export async function resendInvite(tenantId: string, membershipId: string): Promise<StaffInvite> {
  const data = await resendStaffMembershipInvite(tenantId, membershipId)
  const invite = normalizeInvite(data, tenantId)
  if (!invite) throw new Error(`Invite not found: ${membershipId}`)
  return invite
}

export async function acceptInvite(tenantId: string, membershipId: string): Promise<StaffMember | null> {
  const data = await getStaffMembership(tenantId, membershipId)
  const member = normalizeStaffMember(data)
  return member
}
