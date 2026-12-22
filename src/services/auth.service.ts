import api, { clearTokens, setTokens, writeMockSessionEmailCookie } from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { forgetReferral, referralSignupFields } from '@/lib/referral'
import { DEMO_PHONE_TO_EMAIL } from '@/utils/auth-redirect'
import {
  MOCK_USER,
  MOCK_ADMIN_USER,
  MOCK_STAFF_USER,
  MOCK_OWNER_USER,
  MOCK_CASHIER_USER,
  MOCK_KITCHEN_USER,
  MOCK_MARKETING_USER,
  MOCK_SUPPORT_USER,
  MOCK_MULTI_ROLE_USER,
  MOCK_PLATFORM_ADMIN_USER,
  MOCK_SALON_OWNER_USER,
  MOCK_CLINIC_OWNER_USER,
} from '@/lib/mock-data'
import {
  buildSamoonMembership,
  buildGlowStudioMembership,
  buildMehrClinicMembership,
} from '@/lib/mock-console-memberships'
import { normalizeGetMeResponse, assertMembershipBranchIsolation } from '@/lib/auth-me-normalizer'
import { MOCK_DELAY } from '@/constants'
import { configurationService } from '@/config'
import type {
  AuthTokens,
  ConfirmEmailVerificationPayload,
  LoginCredentials,
  OTPVerifyData,
  RegisterData,
  RequestEmailVerificationPayload,
  SendOTPRequest,
  VerifyOTPRequest,
  User,
} from '@/types'
import type { Role, TenantMembership } from '@/types/rbac'
import type { AuthSessionRbacPayload } from '@/types/ownership'

/**
 * P10.8 — verifyOTP()'s result is a discriminated union, matching the
 * backend contract exactly: `is_new_user: true` means registration is
 * NOT complete — there is no user/tokens/roles yet, and the frontend
 * must not treat this as a login. `is_new_user: false` is a real login
 * and always carries `user`/`tokens` (roles/ownership/staffAssignments
 * optional, same as login()/getMe()). Narrowing on `is_new_user` gives
 * every consumer compile-time safety against accidentally reading
 * `.user`/`.tokens` off the new-user branch. See
 * docs/P10.8_OTP_AUTH_FLOW_SPLIT.md.
 */
export type VerifyOTPResult =
  | { is_new_user: true }
  | ({
      is_new_user: false
      user: User
      tokens: AuthTokens
      p7Roles?: Role[]
      /**
       * Phase Z.1 — forward-compat mirror of login()/getMe()'s widening:
       * the frozen-contract shape (docs/BACKEND_CONTRACT.md §2), optional
       * so a backend that only ever sends `p7Roles` (today's contract)
       * changes nothing for any existing consumer.
       */
      memberships?: TenantMembership[]
      activeMembership?: TenantMembership
    } & AuthSessionRbacPayload)

/**
 * `GET /auth/me/`'s response shape. Unlike `login()`/`register()`/
 * `verifyOTP()` (which return `User` fields flat at the root, alongside
 * `tokens`), `getMe()`'s contract nests the User under a `user` key:
 *
 *   { user: {...}, memberships: [...], activeMembership: {...} }
 *
 * `memberships`/`activeMembership` are optional for the same reason as
 * everywhere else in this file — a backend that hasn't implemented the
 * frozen membership contract yet still satisfies this type (only `user`
 * is required). Every consumer reads `.user` for identity fields and
 * passes the whole response (not `.user`) to
 * resolveSessionRestoreInput()/normalizeTenantPermissions() for RBAC
 * fields — see providers/index.tsx's checkSession().
 */
export interface GetMeResponse extends AuthSessionRbacPayload {
  user: User
  memberships?: TenantMembership[]
  activeMembership?: TenantMembership
}

const USE_MOCK_ENV = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ── P9.1.2 — Configuration-driven runtime flags ──────────────────────────────
// Resolved fresh on every call (cheap, in-memory reads) rather than frozen at
// module load, so a Platform Administrator's change takes effect immediately.
// This plain service module has no tenant-context threading today (unlike the
// React hooks in src/hooks/index.ts, which read useTenantStore) — every field
// below is platform-locked in src/config/modules/authentication.ts specifically
// because it's a platform-wide master switch, so resolving at platform scope
// ({}) is correct, not a shortcut. See docs/P9.1.2_RUNTIME_INTEGRATION.md.
function authFlag(fieldId: string): boolean {
  return configurationService.resolveField(fieldId, {}).value as boolean
}

function isAuthenticationEnabled(): boolean {
  return authFlag('authentication.enabled')
}

/** Mock branch runs only when both the build-time env flag AND the configuration switch allow it. */
function mockActive(): boolean {
  return USE_MOCK_ENV && authFlag('authentication.mock_authentication_enabled')
}

/** Known demo credentials are honored only when this resolves true (see field description). */
function demoLoginEnabled(): boolean {
  return authFlag('authentication.demo_login_enabled')
}

export const MOCK_SESSION_KEY = 'mock_session_email'
export const MOCK_ACTIVE_TENANT_KEY = 'mock_active_tenant_id'
export const MOCK_ACTIVE_BRANCH_KEY = 'mock_active_branch_id'
export const MOCK_SESSION_MEMBERSHIPS_KEY = 'mock_session_memberships'

/**
 * Mock mode: the user created by register(), so the post-register GET /auth/me
 * (establishAuthenticatedSession) returns that user rather than the demo
 * MOCK_USER — mirroring a real backend, where /auth/me returns who just signed up.
 */
const MOCK_REGISTERED_USER_KEY = 'mock_registered_user'

function rememberMockRegisteredUser(user: User): User {
  if (typeof localStorage !== 'undefined') localStorage.setItem(MOCK_REGISTERED_USER_KEY, JSON.stringify(user))
  return user
}

function readMockRegisteredUser(): User | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(MOCK_REGISTERED_USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

/** Cached mock memberships for `email`, or null when absent, stale or owned by another user. */
function readMockMembershipCache(email: string): TenantMembership[] | null {
  if (typeof localStorage === 'undefined') return null
  const raw = localStorage.getItem(MOCK_SESSION_MEMBERSHIPS_KEY)
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as { email?: unknown; memberships?: unknown }
    if (parsed && parsed.email === email && Array.isArray(parsed.memberships)) {
      return parsed.memberships as TenantMembership[]
    }
  } catch {
    // Corrupt cache — fall through and rebuild from MOCK_CREDENTIALS.
  }
  localStorage.removeItem(MOCK_SESSION_MEMBERSHIPS_KEY)
  return null
}

/** Caches mock memberships for the given (default: current) mock session user. */
export function writeMockMembershipCache(
  memberships: readonly TenantMembership[],
  email: string | null = typeof localStorage !== 'undefined' ? localStorage.getItem(MOCK_SESSION_KEY) : null,
): void {
  if (typeof localStorage === 'undefined' || !email || memberships.length === 0) return
  localStorage.setItem(MOCK_SESSION_MEMBERSHIPS_KEY, JSON.stringify({ email, memberships }))
}

function persistMockSessionEmail(email: string): void {
  if (typeof localStorage !== 'undefined') localStorage.setItem(MOCK_SESSION_KEY, email)
  try {
    writeMockSessionEmailCookie(email)
  } catch {
    // Cookie mirroring must never block mock session establishment.
  }
}

// Structurally valid JWTs (header.payload.signature) with exp=9999999999 (year 2286).
// Required so middleware's isValidJWT() check passes in mock/demo mode.
// The signature segment is intentionally fake — mock mode never contacts the backend.
export const MOCK_ACCESS_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJtb2NrIiwiZXhwIjo5OTk5OTk5OTk5fQ.mock_signature'
export const MOCK_REFRESH_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJtb2NrLXJlZnJlc2giLCJleHAiOjk5OTk5OTk5OTl9.mock_signature'

/**
 * P8.4.3 — Mock demo credential registry.
 *
 * Maps accepted email → { user, p7Roles } for mock mode login.
 * All passwords are 'password'. The demo@samoon.com credential is the
 * original customer demo preserved for backward compat + security tests.
 * Staff/console/owner credentials give access to /console/* routes.
 *
 * p7Roles are the P7 tenant-scoped roles seeded into useRbacStore by
 * useLogin() on successful mock login. They cover all PermissionGuard checks.
 *
 * Phase Z.1 — this is the ONE place a demo persona's tenant-scoped roles
 * are declared. login()/verifyOTP()/getMe() below all read `p7Roles` from
 * here and pass it through deriveMockAuthSession(), which is the single
 * function that turns it into BOTH the legacy `p7Roles`/`tenantRoles` wire
 * field (unchanged, still consumed by seedTenantSession() in hooks/index.ts)
 * and the frozen-contract `memberships`/`activeMembership` shape
 * (docs/BACKEND_CONTRACT.md §2) — previously each of the three functions
 * would have had to construct the new shape separately, which is exactly
 * the kind of per-function duplication this phase removes. Every demo
 * persona here belongs to the one demo tenant (tenant-samoon-01,
 * MOCK_TENANT_ID) — matching existing behavior, where these roles were
 * always applied against whatever tenant the frontend currently has
 * resolved, with no per-persona tenant selection.
 */
export interface MockCredentialEntry {
  user: User
  p7Roles: Role[]
  /**
   * Phase 1 — the tenant this persona belongs to. Omitted → the Samoon
   * restaurant (the original single demo tenant).
   */
  buildMembership?: (roles: Role[]) => TenantMembership
}

export const MOCK_CREDENTIALS: Record<string, MockCredentialEntry> = {
  'demo@samoon.com':      { user: MOCK_USER,           p7Roles: [] },
  'staff@samoon.com':     { user: MOCK_STAFF_USER,     p7Roles: ['manager'] },
  'cashier@samoon.com':   { user: MOCK_CASHIER_USER,   p7Roles: ['cashier'] },
  'kitchen@samoon.com':   { user: MOCK_KITCHEN_USER,   p7Roles: ['kitchen'] },
  'marketing@samoon.com': { user: MOCK_MARKETING_USER, p7Roles: ['marketing'] },
  'support@samoon.com':   { user: MOCK_SUPPORT_USER,   p7Roles: ['support'] },
  'admin@samoon.com':     { user: MOCK_ADMIN_USER,     p7Roles: ['admin'] },
  'owner@samoon.com':     { user: MOCK_OWNER_USER,     p7Roles: ['owner'] },
  // P8.5 — Multi-role demo: Cashier + Kitchen combined (orders + kitchen display + payments)
  'multirole@samoon.com': { user: MOCK_MULTI_ROLE_USER, p7Roles: ['cashier', 'kitchen'] },
  // Platform Admin: Django is_superuser on the user is the only grant.
  // Tenant `owner` here does not authorize /platform-admin for other owner personas.
  'platform@samoon.com':  { user: MOCK_PLATFORM_ADMIN_USER, p7Roles: ['owner'] },
  // Phase 1 — service vertical demo owners (password: "password").
  'salon@samoon.com':     { user: MOCK_SALON_OWNER_USER,  p7Roles: ['owner'], buildMembership: buildGlowStudioMembership },
  'clinic@samoon.com':    { user: MOCK_CLINIC_OWNER_USER, p7Roles: ['owner'], buildMembership: buildMehrClinicMembership },
}

/**
 * Phase Z.1 — derives the frozen-contract `memberships`/`activeMembership`
 * shape from a MOCK_CREDENTIALS entry's flat `p7Roles`, reusing
 * resolveBranchAccess() (permission.service.ts) rather than a second,
 * hand-rolled branch-scope decision. `p7Roles.length === 0` (the
 * demo@samoon.com customer account) correctly produces an empty
 * `memberships` array and no `activeMembership` — "logged in, zero tenant
 * memberships" is a real, valid state, not an omission.
 *
 * The single-membership result mirrors today's actual behavior: every mock
 * login persona has exactly one tenant (see MOCK_CREDENTIALS above), so
 * there is never an ambiguous multi-membership list to disambiguate here.
 */
function deriveMockAuthSession(
  p7Roles: Role[],
  buildMembership: (roles: Role[]) => TenantMembership = buildSamoonMembership,
): { memberships: TenantMembership[]; activeMembership?: TenantMembership } {
  if (p7Roles.length === 0) return { memberships: [] }
  const membership = buildMembership(p7Roles)
  return { memberships: [membership], activeMembership: membership }
}

/** Normalize LOGIN / PASSWORD_PHONE_LOGIN responses that return flat or nested JWT pairs. */
function extractAndPersistTokens(data: unknown): AuthTokens {
  const record = data as Record<string, unknown>
  if (typeof record.access === 'string' && typeof record.refresh === 'string') {
    setTokens(record.access, record.refresh)
    return { access: record.access, refresh: record.refresh }
  }
  const nested = record.tokens as AuthTokens | undefined
  if (nested?.access && nested?.refresh) {
    setTokens(nested.access, nested.refresh)
    return nested
  }
  throw new Error('Invalid token response')
}

/** How an email verification code went out (POST /auth/verify-email/request/). */
export interface EmailCodeDelivery {
  delivery: 'email' | 'admin'
  expires_in_minutes?: number
}

export const authService = {
  async login(
    credentials: LoginCredentials,
  ): Promise<
    { user: User; tokens: AuthTokens; p7Roles?: Role[]; memberships?: TenantMembership[]; activeMembership?: TenantMembership }
    & AuthSessionRbacPayload
  > {
    if (!isAuthenticationEnabled()) throw new Error('authentication_disabled')

    if (mockActive()) {
      await delay(MOCK_DELAY)
      // P3.5 — Only known demo credentials are accepted in mock mode.
      // Any other email/password combination must be rejected so the mock
      // login cannot be used as an authentication bypass.
      // P9.1.2 — demoLoginEnabled() lets a Platform Administrator disable the
      // demo-credential shortcut without disabling mock mode entirely.
      let email = credentials.email
      if (!email && credentials.phone_number && credentials.country_code) {
        const dialDigits = credentials.country_code.replace(/\D/g, '')
        const national = credentials.phone_number.replace(/\D/g, '')
        const e164 = `+${dialDigits}${national}`
        email = DEMO_PHONE_TO_EMAIL[e164]
      }
      const entry = demoLoginEnabled() && email ? MOCK_CREDENTIALS[email] : undefined
      if (!entry || credentials.password !== 'password') {
        throw new Error('Invalid credentials')
      }
      const tokens: AuthTokens = { access: MOCK_ACCESS_TOKEN, refresh: MOCK_REFRESH_TOKEN }
      setTokens(tokens.access, tokens.refresh)
      persistMockSessionEmail(credentials.email ?? email!)
      return { user: entry.user, tokens, p7Roles: entry.p7Roles, ...deriveMockAuthSession(entry.p7Roles, entry.buildMembership) }
    }

    const isPhoneLogin = !credentials.email && credentials.phone_number && credentials.country_code
    if (isPhoneLogin) {
      if (!authFlag('authentication.phone_login_enabled')) throw new Error('phone_login_disabled')
    } else {
      if (!authFlag('authentication.email_login_enabled')) throw new Error('email_login_disabled')
    }

    const loginPayload = isPhoneLogin
      ? {
          phone_number: credentials.phone_number!.replace(/\D/g, ''),
          country_code: credentials.country_code,
          password: credentials.password,
        }
      : { email: credentials.email, password: credentials.password }

    if (isPhoneLogin) {
      // PASSWORD_PHONE_LOGIN returns a flat JWT pair: { access, refresh }.
      // Profile/RBAC hydration happens in establishAuthenticatedSession() via GET /auth/me.
      const { data } = await api.post<AuthTokens>(
        ENDPOINTS.AUTH.PASSWORD_PHONE_LOGIN,
        loginPayload,
      )
      const tokens = extractAndPersistTokens(data)
      return {
        tokens,
        // User is not returned by this endpoint; getMe() supplies it immediately after.
        user: undefined as unknown as User,
      }
    }

    // LOGIN returns a flat JWT pair: { access, refresh }.
    // Profile/RBAC hydration happens in establishAuthenticatedSession() via GET /auth/me.
    const { data } = await api.post<AuthTokens>(
      ENDPOINTS.AUTH.LOGIN,
      loginPayload,
    )
    const tokens = extractAndPersistTokens(data)
    return {
      tokens,
      user: undefined as unknown as User,
    }
  },

  // P10.9 — register() now optionally returns p7Roles/ownership/
  // staffAssignments too, matching login()/verifyOTP()'s contract, so
  // useRegister() can hydrate RBAC state the same way after a successful
  // registration (a brand-new customer typically has none, but the
  // shape is consistent either way).
  async register(
    data: RegisterData,
  ): Promise<
    { user: User; tokens: AuthTokens; p7Roles?: Role[]; memberships?: TenantMembership[]; activeMembership?: TenantMembership }
    & AuthSessionRbacPayload
  > {
    if (!isAuthenticationEnabled()) throw new Error('authentication_disabled')
    if (!authFlag('authentication.registration_enabled')) throw new Error('registration_disabled')

    if (mockActive()) {
      await delay(MOCK_DELAY)
      const tokens: AuthTokens = { access: MOCK_ACCESS_TOKEN, refresh: MOCK_REFRESH_TOKEN }
      setTokens(tokens.access, tokens.refresh)
      return {
        user: rememberMockRegisteredUser({ ...MOCK_USER, first_name: data.first_name, last_name: data.last_name }),
        tokens,
        p7Roles: [],
        ...deriveMockAuthSession([]),
      }
    }

    // P10.9 — data.country_code/data.phone_number are sent exactly as
    // the caller built them (never concatenated here) — see
    // src/app/complete-profile/page.tsx for the phone-OTP registration
    // flow's payload construction.
    const { data: res } = await api.post<
      { user: User; tokens: AuthTokens; p7Roles?: Role[]; memberships?: TenantMembership[]; activeMembership?: TenantMembership }
      & AuthSessionRbacPayload
    >(
      ENDPOINTS.AUTH.REGISTER,
      // An invite code kept from /r/CODE (or typed in the form) goes along;
      // a bad one never stops the signup (the server ignores it).
      { ...referralSignupFields(), ...data },
    )
    setTokens(res.tokens.access, res.tokens.refresh)
    forgetReferral()
    return res
  },

  async logout(): Promise<void> {
    try {
      if (!mockActive()) {
        // Stop pushes to this browser for this account (best effort).
        let pushToken: string | null = null
        try { pushToken = localStorage.getItem('samoon-push-token') } catch { /* private mode */ }
        if (pushToken) {
          await api.delete(ENDPOINTS.NOTIFICATIONS.REGISTER_DEVICE, { data: { token: pushToken } }).catch(() => {})
          try { localStorage.removeItem('samoon-push-token') } catch { /* ignore */ }
        }
        await api.post(ENDPOINTS.AUTH.LOGOUT)
      }
    } finally {
      clearTokens()
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(MOCK_SESSION_KEY)
        localStorage.removeItem(MOCK_ACTIVE_TENANT_KEY)
        localStorage.removeItem(MOCK_ACTIVE_BRANCH_KEY)
        localStorage.removeItem(MOCK_SESSION_MEMBERSHIPS_KEY)
        localStorage.removeItem(MOCK_REGISTERED_USER_KEY)
      }
    }
  },

  // P10.7 Phase A — session restore (AuthBootstrapper) rehydrates RBAC
  // state from this response, instead of relying entirely on
  // useRbacStore's own localStorage persistence
  // (docs/P10.5.5_RBAC_REAL_MODE_SECURITY.md §3,
  // docs/P10.6_RBAC_REAL_BACKEND_MIGRATION_PLAN.md §3).
  //
  // Contract update: the real backend nests the User under a `user` key
  // at the response root, alongside `memberships`/`activeMembership` —
  // NOT a flat `User & {...}` shape. Every consumer (checkSession() in
  // providers/index.tsx, useConfirmEmailVerification() in hooks/index.ts)
  // reads `.user` for identity fields and passes the whole response to
  // resolveSessionRestoreInput()/normalizeTenantPermissions() for RBAC
  // fields — see GetMeResponse's own doc comment.
  async getMe(): Promise<GetMeResponse> {
    if (mockActive()) {
      await delay(300)
      if (typeof localStorage !== 'undefined') {
        const email = localStorage.getItem(MOCK_SESSION_KEY)
        if (email && MOCK_CREDENTIALS[email]) {
          const entry = MOCK_CREDENTIALS[email]
          const session = deriveMockAuthSession(entry.p7Roles, entry.buildMembership)
          // The cache is only valid for the user who wrote it — switching mock
          // users without a full logout must not serve the previous user's roles.
          const memberships = readMockMembershipCache(email) ?? session.memberships
          const pendingActiveTenantId = localStorage.getItem(MOCK_ACTIVE_TENANT_KEY)
          const pendingActiveBranchId = localStorage.getItem(MOCK_ACTIVE_BRANCH_KEY)
          const activeMembership = pendingActiveTenantId
          ? memberships.find(
              (membership) => membership.tenantId === pendingActiveTenantId,
            ) ?? session.activeMembership
          : session.activeMembership
          let branchId = pendingActiveBranchId ?? undefined
          if (branchId && activeMembership) {
            const membershipForTenant = memberships.find(
              (m) => m.tenantId === activeMembership.tenantId,
            )
            if (
              membershipForTenant?.branches?.length &&
              !membershipForTenant.branches.some((b) => b.id === branchId)
            ) {
              branchId = undefined
              localStorage.removeItem(MOCK_ACTIVE_BRANCH_KEY)
            }
          }
          const response: GetMeResponse = {
            user: entry.user,
            memberships,
            activeMembership: activeMembership
              ? {
                  ...activeMembership,
                  ...(branchId ? { branchId } : {}),
                }
              : activeMembership,
          }
          writeMockMembershipCache(memberships, email)
          return response
        }
      }
      return { user: readMockRegisteredUser() ?? MOCK_USER, ...deriveMockAuthSession([]) }
    }
    // Real mode: `memberships`/`activeMembership`/`ownership`/
    // `staffAssignments` are all optional — a backend that doesn't send
    // them yet still satisfies this type (only `user` is required).
    const { data } = await api.get<unknown>(ENDPOINTS.AUTH.ME)
    const normalized = normalizeGetMeResponse(data)
    if (normalized.memberships) {
      assertMembershipBranchIsolation(normalized.memberships)
    }
    return normalized
  },

  /**
   * Switches the server-side active tenant (BACKEND_CONTRACT.md §2).
   * The frontend must follow with GET /auth/me via refreshConsoleWorkspaceSession().
   */
  async switchActiveTenant(params: { tenantId: string; }): Promise<void> {
    if (mockActive()) {
      await delay(MOCK_DELAY)
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MOCK_ACTIVE_TENANT_KEY, params.tenantId)
        localStorage.removeItem(MOCK_ACTIVE_BRANCH_KEY)
      }
      return
    }
    await api.post(ENDPOINTS.AUTH.SWITCH_TENANT, {
      tenantId: params.tenantId,
    })
  },

  /**
   * Switches the server-side active branch (mirror of switchActiveTenant).
   * The frontend must follow with GET /auth/me via refreshConsoleBranchSession().
   *
   * Last-line invariant: never POST if the branch is missing from the active
   * tenant's loaded list or a tenant switch is in progress.
   */
  async switchActiveBranch(params: { branchId: string }): Promise<void> {
    const { assertCanSubmitConsoleBranchSwitch } = await import('@/lib/console-branch-switch-guard')
    // Re-evaluate immediately before any network I/O (closes TOCTOU with tenant switch).
    if (!assertCanSubmitConsoleBranchSwitch(params.branchId)) {
      return
    }

    if (mockActive()) {
      // Re-check after mock scheduling point — tenant may have switched.
      if (!assertCanSubmitConsoleBranchSwitch(params.branchId)) return
      await delay(MOCK_DELAY)
      if (!assertCanSubmitConsoleBranchSwitch(params.branchId)) return
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MOCK_ACTIVE_BRANCH_KEY, params.branchId)
      }
      return
    }

    if (!assertCanSubmitConsoleBranchSwitch(params.branchId)) return
    await api.post(ENDPOINTS.AUTH.SWITCH_BRANCH, {
      branchId: params.branchId,
    })
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    if (mockActive()) {
      await delay(MOCK_DELAY)
      return { message: 'Password reset email sent.' }
    }
    const { data } = await api.post<{ message: string }>(ENDPOINTS.AUTH.FORGOT_PASSWORD, { email })
    return data
  },

  async resetPassword(token: string, password: string): Promise<{ message: string }> {
    if (mockActive()) {
      await delay(MOCK_DELAY)
      return { message: 'Password reset successfully.' }
    }
    const { data } = await api.post<{ message: string }>(ENDPOINTS.AUTH.RESET_PASSWORD, {
      token,
      password,
    })
    return data
  },

  async sendOTP(payload: SendOTPRequest): Promise<{ message: string }> {
    if (!isAuthenticationEnabled()) throw new Error('authentication_disabled')
    if (!authFlag('authentication.otp.enabled')) throw new Error('otp_disabled')
    if (!authFlag('authentication.phone_login_enabled')) throw new Error('phone_login_disabled')
  
    if (mockActive()) {
      await delay(MOCK_DELAY)
      return { message: 'OTP sent to your phone_number.' }
    }
  
    const { data } = await api.post<{ message: string }>(
      ENDPOINTS.AUTH.SEND_OTP,
      {
        country_code: payload.dialCode,
        phone_number: payload.phone_number.replace(payload.dialCode, ''),
      },
    )
  
    return data
  },


  // async sendOTP(phone_number: string): Promise<{ message: string }> {
  //   if (!isAuthenticationEnabled()) throw new Error('authentication_disabled')
  //   if (!authFlag('authentication.otp.enabled')) throw new Error('otp_disabled')
  //   if (!authFlag('authentication.phone_login_enabled')) throw new Error('phone_login_disabled')

  //   if (mockActive()) {
  //     await delay(MOCK_DELAY)
  //     return { message: 'OTP sent to your phone_number.' }
  //   }
  //   const { data } = await api.post<{ message: string }>(ENDPOINTS.AUTH.SEND_OTP, { phone_number })
  //   return data
  // },

  /**
   * P8.9.2 — Extended mock: resolves phone_number → demo user.
   * Returns { user, tokens, p7Roles, is_new_user }.
   * Code '000000' is always rejected (for UX error-state demo).
   * Any other 6-digit code succeeds.
   */
  async verifyOTP(payload: VerifyOTPRequest): Promise<VerifyOTPResult> {
    if (!isAuthenticationEnabled()) throw new Error('authentication_disabled')
    if (!authFlag('authentication.otp.enabled')) throw new Error('otp_disabled')

    if (mockActive()) {
      await delay(MOCK_DELAY)

      // Reserved "always wrong" code for UX testing
      if (payload.otp === '000000') {
        throw new Error('otp_invalid')
      }

      // Look up demo phone_number → email → MOCK_CREDENTIALS entry
      // P9.1.2 — gated by demoLoginEnabled() so disabling demo login forces
      // every phone_number down the "unknown → new user" path below.
      const email = demoLoginEnabled() ? DEMO_PHONE_TO_EMAIL[payload.phone_number] : undefined
      if (email && MOCK_CREDENTIALS[email]) {
        const entry = MOCK_CREDENTIALS[email]
        const tokens: AuthTokens = { access: MOCK_ACCESS_TOKEN, refresh: MOCK_REFRESH_TOKEN }
        // P10.8 — tokens/session are only ever established for an
        // existing user (is_new_user: false). A new user's registration
        // is not complete — see the branch below.
        setTokens(tokens.access, tokens.refresh)
        persistMockSessionEmail(email)
        return { user: entry.user, tokens, p7Roles: entry.p7Roles, is_new_user: false, ...deriveMockAuthSession(entry.p7Roles, entry.buildMembership) }
      }

      // P10.8 — unknown phone_number = new user. Registration is NOT
      // complete: no tokens are minted, nothing is persisted to
      // localStorage/axios. /complete-profile (via useRegister())
      // establishes the real session once the user finishes providing
      // their profile.
      return { is_new_user: true }
    }

    // P10.8 — country_code always comes from the dial code the user
    // actually selected (payload.dialCode, threaded through from the
    // PhoneInput on the login page) — never a hardcoded value.
    const { data } = await api.post<VerifyOTPResult>(
      ENDPOINTS.AUTH.VERIFY_OTP,
      {
        country_code: payload.dialCode,
        phone_number: payload.phone_number.slice(payload.dialCode.length),
        code: payload.otp,
      },
    )
    // P10.8 — tokens are only persisted for an existing user; a new
    // user's registration is not complete yet, and the backend contract
    // for that case carries no tokens at all (see VerifyOTPResult).
    if (!data.is_new_user) {
      setTokens(data.tokens.access, data.tokens.refresh)
    }
    return data
  },

  async changePassword(old_password: string, new_password: string): Promise<void> {
    if (mockActive()) {
      await delay(MOCK_DELAY)
      return
    }
    // The backend signs every session out on a password change and returns
    // fresh tokens for this one; store them or the next request is a 401.
    const { data } = await api.post<{ access?: string; refresh?: string }>(ENDPOINTS.AUTH.CHANGE_PASSWORD, {
      old_password,
      new_password,
      confirm_password: new_password,
    })
    if (data?.access && data?.refresh) setTokens(data.access, data.refresh)
  },

  /**
   * Sends a verification code to `email`. Deliberately separate from
   * userService.updateProfile() — the profile endpoint never touches
   * email verification state. Authenticated via the standard axios
   * instance (bearer token attached by the request interceptor).
   */
  /**
   * delivery: "email" = the code was emailed; "admin" = the server has no
   * email service yet, so an administrator reads the code in Django admin
   * (Accounts -> OTP codes).
   */
  async requestEmailVerification({ email }: RequestEmailVerificationPayload): Promise<EmailCodeDelivery> {
    if (mockActive()) {
      await delay(MOCK_DELAY)
      return { delivery: 'email', expires_in_minutes: 10 }
    }
    const { data } = await api.post<EmailCodeDelivery>(ENDPOINTS.AUTH.VERIFY_EMAIL_REQUEST, { email })
    return data ?? { delivery: 'email' }
  },

  /** Confirms the code sent by requestEmailVerification() and returns the updated user. */
  async confirmEmailVerification({ email, code }: ConfirmEmailVerificationPayload): Promise<User> {
    if (mockActive()) {
      await delay(MOCK_DELAY)
      if (code === '000000') throw new Error('otp_invalid')
      const entry = typeof localStorage !== 'undefined' ? localStorage.getItem(MOCK_SESSION_KEY) : null
      const base = (entry && MOCK_CREDENTIALS[entry]?.user) || MOCK_USER
      return { ...base, email }
    }
    const { data } = await api.post<User>(ENDPOINTS.AUTH.VERIFY_EMAIL_CONFIRM, { email, code })
    return data
  },
}
