/**
 * Referrals API (backend referrals app): the invite link preview, the
 * signed-in user's code and invited friends, and the platform superuser
 * panel (rules, campaigns, referrals, codes). Rewards are decided and paid
 * only on the server.
 */
import api from './axios.instance'

export type ReferralStatus = 'pending' | 'qualified' | 'review' | 'rewarded' | 'rejected' | 'reversed' | 'expired'
export type ReferralSource = 'link' | 'code' | 'claim' | 'admin'
export type ReferralFlag = 'ip_repeat' | 'device_repeat' | 'returning_account' | 'referrer_limit' | 'budget' | 'same_contact'

export const REFERRAL_STATUSES: ReferralStatus[] = ['pending', 'qualified', 'review', 'rewarded', 'rejected', 'reversed', 'expired']
export const REFERRAL_FLAGS: ReferralFlag[] = ['ip_repeat', 'device_repeat', 'returning_account', 'same_contact', 'referrer_limit', 'budget']

export type Terms = Partial<Record<'fa' | 'en' | 'ar', string>>

export interface PublicProgram {
  currency: string
  referrerReward: string
  refereeReward: string
  minOrderAmount: string
  qualifyDays: number
  holdDays: number
  attributionDays: number
  claimDays: number
  countAppointments: boolean
  endsAt: string | null
  terms: Terms
}

export interface ReferralPreview {
  code: string
  referrerName: string
  program: PublicProgram
}

export interface MyReferralSummary {
  code: string | null
  active: boolean
  program: PublicProgram | null
  counts: { invited: number; pending: number; waiting: number; rewarded: number }
  earned: Record<string, string>
  waiting: Record<string, string>
  invitedBy: { name: string; status: ReferralStatus; reward: string; currency: string; deadline: string } | null
  canClaim: boolean
}

export interface MyReferralRow {
  id: string
  friend: string
  status: ReferralStatus
  joinedAt: string
  deadline: string
  releaseAt: string | null
  reward: string
  currency: string
}

export interface Paged<T> {
  results: T[]
  count: number
  page: number
  pageSize: number
}

export interface ReferralProgram {
  id: string
  name: string
  isDefault: boolean
  isPersonal: boolean
  active: boolean
  running?: boolean
  startsAt: string | null
  endsAt: string | null
  currency: string
  referrerReward: string
  refereeReward: string
  minOrderAmount: string
  countAppointments: boolean
  qualifyDays: number
  holdDays: number
  attributionDays: number
  claimDays: number
  maxPerReferrerMonth: number | null
  maxPerReferrerTotal: number | null
  budget: string | null
  maxSignupsPerIpDay: number
  reviewFlagged: boolean
  terms: Terms
  spent?: { paid: string; promised: string }
  referrals?: number
  codes?: number
}

export type ProgramInput = Partial<Omit<ReferralProgram, 'id' | 'isDefault' | 'running' | 'spent' | 'referrals' | 'codes'>> & {
  reason?: string
}

export interface ProgramChange {
  id: number
  before: Partial<ReferralProgram> | null
  after: Partial<ReferralProgram> | null
  reason: string
  by: Person | null
  at: string
}

export interface Person {
  id: string
  name: string
  phone: string
  email: string
}

export interface AdminReferral {
  id: string
  referrer: Person
  referee: Person
  code: string
  programId: string | null
  programName: string
  status: ReferralStatus
  source: ReferralSource
  flags: ReferralFlag[]
  signupIp: string | null
  createdAt: string
  qualifyDeadline: string
  qualifiedAt: string | null
  releaseAt: string | null
  rewardedAt: string | null
  orderId: string | null
  orderNumber: string | null
  appointmentId: string | null
  orderAmount: string | null
  currency: string
  referrerAmount: string
  refereeAmount: string
  reason: string
  rules?: Record<string, unknown>
  deviceId?: string
  events?: { action: string; note: string; by: Person | null; at: string }[]
}

export interface AdminCode {
  user: Person
  code: string
  active: boolean
  programId: string | null
  programName: string | null
  note: string
  invited: number | null
  rewarded: number | null
  createdAt: string
}

export interface ReferralOverview {
  byStatus: Record<ReferralStatus, number>
  money: Record<string, { paid: string; onHold: string; inReview: string }>
  period: { days: number; joined: number; converted: number; conversion: number }
  daily: { day: string; joined: number }[]
  top: (Person & { code: string; invited: number; rewarded: number; earned: string })[]
  codes: number
  defaultProgramId: string
  runningProgram: ReferralProgram | null
}

export interface ReferralFilters {
  status?: string
  flag?: string
  program?: string
  search?: string
  page?: number
  pageSize?: number
}

const clean = (params: object) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null))

export const referralService = {
  preview: (code: string) =>
    api.get<ReferralPreview>(`/referrals/preview/${encodeURIComponent(code)}/`).then((r) => r.data),
  mine: () => api.get<MyReferralSummary>('/referrals/me/').then((r) => r.data),
  myReferrals: (page = 1) =>
    api.get<Paged<MyReferralRow>>('/referrals/me/referrals/', { params: { page } }).then((r) => r.data),
  claim: (code: string, deviceId?: string) =>
    api.post<MyReferralSummary>('/referrals/me/claim/', { code, deviceId }).then((r) => r.data),

  admin: {
    overview: (days = 30) =>
      api.get<ReferralOverview>('/referrals/admin/overview/', { params: { days } }).then((r) => r.data),
    programs: () =>
      api.get<{ results: ReferralProgram[] }>('/referrals/admin/programs/').then((r) => r.data.results),
    createProgram: (data: ProgramInput) =>
      api.post<ReferralProgram>('/referrals/admin/programs/', data).then((r) => r.data),
    updateProgram: (id: string, data: ProgramInput) =>
      api.patch<ReferralProgram>(`/referrals/admin/programs/${id}/`, data).then((r) => r.data),
    deleteProgram: (id: string) => api.delete(`/referrals/admin/programs/${id}/`),
    history: (id: string) =>
      api.get<{ results: ProgramChange[] }>(`/referrals/admin/programs/${id}/history/`).then((r) => r.data.results),
    referrals: (filters: ReferralFilters = {}) =>
      api.get<Paged<AdminReferral>>('/referrals/admin/referrals/', { params: clean(filters) }).then((r) => r.data),
    referral: (id: string) => api.get<AdminReferral>(`/referrals/admin/referrals/${id}/`).then((r) => r.data),
    approve: (id: string, data: { reason?: string; payNow?: boolean }) =>
      api.post<AdminReferral>(`/referrals/admin/referrals/${id}/approve/`, data).then((r) => r.data),
    reject: (id: string, reason: string) =>
      api.post<AdminReferral>(`/referrals/admin/referrals/${id}/reject/`, { reason }).then((r) => r.data),
    reverse: (id: string, reason: string) =>
      api.post<AdminReferral>(`/referrals/admin/referrals/${id}/reverse/`, { reason }).then((r) => r.data),
    add: (data: { refereeId: string; code: string; reason: string }) =>
      api.post<AdminReferral>('/referrals/admin/referrals/', data).then((r) => r.data),
    codes: (params: { search?: string; custom?: boolean; page?: number } = {}) =>
      api
        .get<Paged<AdminCode>>('/referrals/admin/codes/', {
          params: clean({ search: params.search, custom: params.custom ? '1' : undefined, page: params.page }),
        })
        .then((r) => r.data),
    updateCode: (userId: string, data: { code?: string; active?: boolean; programId?: string | null; note?: string }) =>
      api.patch<AdminCode>(`/referrals/admin/codes/${userId}/`, data).then((r) => r.data),
  },
}
