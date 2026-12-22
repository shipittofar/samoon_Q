import type { ReferralStatus } from '@/services/referral.service'

export const STATUS_BADGE: Record<ReferralStatus, 'success' | 'warning' | 'danger' | 'secondary' | 'info'> = {
  pending: 'secondary',
  qualified: 'info',
  review: 'warning',
  rewarded: 'success',
  rejected: 'danger',
  reversed: 'danger',
  expired: 'secondary',
}
