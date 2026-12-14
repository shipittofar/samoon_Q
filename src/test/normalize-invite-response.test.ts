import { describe, it, expect } from 'vitest'
import { normalizeInvite } from '@/api/invitations'
import { normalizeStaffMember } from '@/api/staff'

// The shape StaffMembershipSerializer returns from POST staff-memberships/.
const created = {
  id: 'ca5a3e42-cd08-4a16-b2a6-3662bebd8165',
  tenant: '01428ce9-fa5e-4ba8-beab-f16e976eb746',
  user: 'fa7c8ecc-9905-4d16-a6f3-6224414ec580',
  user_id: 'fa7c8ecc-9905-4d16-a6f3-6224414ec580',
  email: 'reza@example.com',
  first_name: 'Reza',
  last_name: 'Ahmadi',
  phone_number: '+989121234567',
  status: 'pending',
  invited_by: 'owner-1',
}

describe('normalizeInvite — the real create response', () => {
  it('reads the tenant from `tenant`', () => {
    const invite = normalizeInvite(created)
    expect(invite).not.toBeNull()
    expect(invite?.tenantId).toBe(created.tenant)
    expect(invite?.status).toBe('pending')
  })

  it('accepts a phone-only account (no email)', () => {
    const invite = normalizeInvite({ ...created, email: null })
    expect(invite?.email).toBe('+989121234567')
  })

  it('falls back to the tenant it was asked about', () => {
    const { tenant: _tenant, ...rest } = created
    expect(normalizeInvite(rest, 'tenant-x')?.tenantId).toBe('tenant-x')
  })
})

describe('normalizeStaffMember — phone-only account', () => {
  it('keeps a member with no email', () => {
    const member = normalizeStaffMember({ ...created, email: null, status: 'active' })
    expect(member).not.toBeNull()
    expect(member?.email).toBe('+989121234567')
  })
})
