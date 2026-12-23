'use client'

import { QueryClient, QueryClientProvider, QueryCache, useQueryClient } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Toaster } from 'react-hot-toast'
import toast from 'react-hot-toast'
import { useAuthStore, useThemeStore, useLangStore, useTenantStore, useRbacStore, useBranchStore, useCartStore } from '@/stores'
import { authService } from '@/services/auth.service'
import { getAccessToken, syncAccessTokenCookieFromStorage } from '@/services/axios.instance'
import { prefetchFavoritesList, useFavoritesSync } from '@/hooks/favorites'
import { featureFlagsService } from '@/services/feature-flags.service'
import { loadUploadPolicies } from '@/services/upload-policies.service'
import { useNotificationWebSocket, useFcmRegistration } from '@/hooks/client'
import { STALE_TIME, CACHE_TIME, DEFAULT_TENANT } from '@/constants'
import { ServiceWorkerUpdateBanner } from '@/components/pwa/ServiceWorkerUpdateBanner'
import { OfflineIndicator } from '@/components/pwa/OfflineIndicator'
import { GlobalCartHost } from '@/components/cart/GlobalCartHost'
import { RouteBar } from '@/components/plan/RouteBar'
import { MissingTranslationInspector } from '@/components/dev/MissingTranslationInspector'
import { ConsoleWorkspaceBootstrapper } from '@/providers/ConsoleWorkspaceBootstrapper'
import { PostLoginRedirectHandler } from '@/providers/PostLoginRedirectHandler'
import { setSentryUser, setSentryTenant, setEnvironmentTags } from '@/lib/sentry'
import { getDirection } from '@/i18n/runtime'
import { usePathname } from 'next/navigation'
import { useLocale } from 'next-intl'
import type { Role, TenantMembership } from '@/types/rbac'
import { normalizeTenantPermissions, selectActiveMembership, hasAnyMembership } from '@/services/permission.service'
import { applyTenantSessionRbac } from '@/lib/auth-session-rbac'
import { applyPlatformRoleFromSession } from '@/platform-admin/store'
import { clearAuthenticatedClientState } from '@/lib/auth-session-teardown'
import { hasMembershipBranches } from '@/lib/console-workspace'
import { TENANT_INJECTED_VARS } from '@/lib/tokens'
import { deriveBrandTokens, brandTokensToCssVars, isValidHexColor } from '@/lib/brand-color'
import { resolveFontCssFamily, resolveTenantBranding } from '@/lib/tenant-branding'
import { readPublicPathTenantSlug } from '@/lib/public-tenant-resolution'

/**
 * Rehydrates the cart persist store after mount.
 * Must run only on the client so SSR HTML and the first client render match
 * (empty / hasHydrated=false) before localStorage is applied.
 */
function CartHydrationBootstrapper({ children }: { children: ReactNode }) {
  useEffect(() => {
    void useCartStore.persist.rehydrate()
    // Upload rules + media origin from the console's storage settings.
    void loadUploadPolicies()
  }, [])
  return <>{children}</>
}

/**
 * Auth-refresh-persistence fix — the exact shape `normalizeTenantPermissions()`
 * needs to seed a session, or `null` when the getMe() response carries
 * neither the legacy `tenantRoles` field nor the frozen-contract
 * `memberships` field (a genuinely membership-less account, e.g. a new
 * customer).
 *
 * Root cause this fixes: `checkSession()` used to gate the ENTIRE
 * session-restore block on `user.tenantRoles && user.tenantRoles.length > 0`
 * — the legacy, pre-Phase-9 field. `useLogin()`/` useRegister()`/
 * `useVerifyOTP()` (hooks/index.ts) never had this gate — they call
 * seedTenantSession() unconditionally. A backend built purely against the
 * frozen `memberships`/` activeMembership`contract (no ` tenantRoles`field
 * at all — exactly the contract this project has been freezing since
 * Phase Y) would satisfy this gate at login (irrelevant, login doesn't use
 * it) but silently skip session restore entirely on every page reload:
 * `useAuthStore.user` would still be set (so the app doesn't look logged
 * out at the token/identity level), but `currentTenantSession` would stay
 * null, `usePermissions()` would return `[]`, and every
 * permission-gated surface (most importantly /console, gated by
 * `dashboard:access`) would render as if the user had never logged in —
 * exactly the reported "auth state lost after refresh" symptom, and only
 * on refresh, never on login. Extracted as a pure, exported function so it
 * is unit-testable without mounting the full provider tree.
 */
export function resolveSessionRestoreInput(user: {
  tenantRoles?: Role[]
  memberships?: TenantMembership[]
  activeMembership?: TenantMembership
}): { roles?: Role[]; memberships?: TenantMembership[]; activeMembership?: TenantMembership } | null {
  const hasLegacyRoles = !!(user.tenantRoles && user.tenantRoles.length > 0)
  // Phase 9's own rule (normalizeTenantPermissions' doc comment): `memberships`
  // even as an EMPTY array signals the new contract — only its complete
  // absence (undefined/null) means "this response used the legacy shape."
  const hasMemberships = user.memberships !== undefined && user.memberships !== null
  if (!hasLegacyRoles && !hasMemberships) return null
  return { roles: user.tenantRoles, memberships: user.memberships, activeMembership: user.activeMembership }
}

/**
 * Phase Z.8 — pure decision: does the current route's tenant need to be
 * re-resolved from the authenticated session's own membership, and if
 * so, which slug? TenantBootstrapper resolves tenant purely from the
 * request's subdomain (docs/modules/TENANT_RESOLUTION_STRATEGY.md) — by
 * design, for the public storefront — and has no path back to the
 * authenticated user's own memberships. A business owner/admin reaching
 * /console from the platform's own domain (no tenant subdomain to be on
 * before logging in) gets no slug at all, TenantBootstrapper falls back
 * to `loadTenant('default')`, and a real backend 404s on a tenant
 * literally named "default" — producing tenantState 'not_found'
 * ("Tenant not found") with zero relation to the user's actual,
 * fully-permissioned membership. Not an RBAC problem:
 * `dashboard:access` is never evaluated because AuthGuard's
 * `requireResolvedTenant` fails first.
 *
 * Extracted as a pure, exported function (same pattern as
 * `resolveSessionRestoreInput()` above) so the decision is unit-testable
 * without mounting the full provider tree.
 *
 * Returns the tenantId to load, or `null` when no fallback is needed:
 * not on a `/console` route, the current tenant already resolved to a
 * real (non-`DEFAULT_TENANT`) tenant, or the session carries no
 * membership with an `activeMembership.tenantId` to fall back to.
 */
export function resolveConsoleTenantFallbackTenantId(
  pathname: string | null | undefined,
  currentTenant: { slug: string; id: string } | null | undefined,
  sessionInput: { memberships?: TenantMembership[]; activeMembership?: TenantMembership } | null | undefined,
): string | null {
  if (!pathname?.startsWith('/console')) return null
  if (currentTenant && currentTenant.slug !== DEFAULT_TENANT.slug) return null
  if (!sessionInput) return null
  const activeTenantId = sessionInput.activeMembership?.tenantId
  if (!activeTenantId) return null
  const membership = sessionInput.memberships?.find((m) => m.tenantId === activeTenantId)
  return membership ? activeTenantId : null
}

/** @deprecated Use resolveConsoleTenantFallbackTenantId — slug must not be sent to tenant APIs after bootstrap. */
export function resolveConsoleTenantFallbackSlug(
  pathname: string | null | undefined,
  currentTenant: { slug: string; id: string } | null | undefined,
  sessionInput: { memberships?: TenantMembership[]; activeMembership?: TenantMembership } | null | undefined,
): string | null {
  const tenantId = resolveConsoleTenantFallbackTenantId(pathname, currentTenant, sessionInput)
  if (!tenantId) return null
  const membership = sessionInput?.memberships?.find((m) => m.tenantId === tenantId)
  return membership?.tenantSlug ?? null
}

function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      // P4.3.3 — Route query failures to the toast system.
      // Ignored: cancelled requests (name === 'CancelledError' or status === 0)
      // and 401s (handled by auth flow). Deduplication is handled by react-hot-toast's
      // id-based deduplication: one toast per error message per window.
      onError(error: unknown, query) {
        const err = error as any
        // A query that shows its own error state (meta.silent) gets no toast.
        if (query.meta?.silent) return
        if (err?.name === 'CancelledError') return
        if (err?.response?.status === 401) return
        if (err?.response?.status === 0) return
        const message =
          err?.response?.data?.detail ??
          err?.response?.data?.message ??
          err?.message ??
          'Something went wrong'
        toast.error(message, { id: `query-error-${message}` })
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME,
        gcTime: CACHE_TIME,
        retry: (count, err: any) => {
          // A refused request (not found, not allowed, bad input) gets the same
          // answer again; only timeouts and rate limits are worth a retry.
          const status = err?.response?.status
          if (status >= 400 && status < 500 && status !== 408 && status !== 429) return false
          return count < 2
        },
      },
    },
  })
}

let browserQueryClient: QueryClient | undefined
function getQueryClient() {
  if (typeof window === 'undefined') return makeQueryClient()
  if (!browserQueryClient) browserQueryClient = makeQueryClient()
  return browserQueryClient
}

function ThemeProvider({ children }: { children: ReactNode }) {
  const { theme } = useThemeStore()
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') root.classList.add('dark')
    else if (theme === 'light') root.classList.remove('dark')
    else {
      const sys = window.matchMedia('(prefers-color-scheme: dark)').matches
      root.classList.toggle('dark', sys)
    }
  }, [theme])
  return <>{children}</>
}

function RTLProvider({ children }: { children: ReactNode }) {
  // The locale the server rendered with (NEXT_LOCALE cookie / platform
  // default) is the truth. The persisted store can hold a stale value (its
  // default is 'en'), which used to flip a Persian page back to LTR after load.
  const locale = useLocale()
  const queryClient = useQueryClient()
  const shownLocale = useRef(locale)
  useEffect(() => {
    if (useLangStore.getState().locale !== locale) useLangStore.setState({ locale })
    // P9.5.1A: config-driven RTL detection (Localization Runtime Service)
    // instead of a hardcoded ['fa', 'ar'] literal.
    document.documentElement.dir = getDirection(locale)
    document.documentElement.lang = locale
    // City names, addresses and menu texts were loaded in the old language.
    if (shownLocale.current !== locale) {
      shownLocale.current = locale
      void queryClient.invalidateQueries()
    }
  }, [locale, queryClient])
  return <>{children}</>
}

/**
 * Reads the tenant slug injected by the middleware (P1B.3).
 *
 * The middleware sets the X-Tenant-Slug request header. Next.js 15 App Router
 * exposes custom request headers to client components via a meta tag injected
 * by the server; we read it via the `headers()` API on the server. On the
 * client side we fall back to NEXT_PUBLIC_TENANT_SLUG for dev environments.
 *
 * This function is called once per bootstrap, so it reads directly from the
 * DOM meta tag written by the root layout (if present) or falls back to env.
 */
function readTenantSlug(): string | undefined {
  if (typeof document === 'undefined') return undefined
  // Check meta tag written by root layout: <meta name="x-tenant-slug" content="..."/>
  const meta = document.querySelector<HTMLMetaElement>('meta[name="x-tenant-slug"]')
  if (meta?.content) return meta.content
  // Dev fallback via env var (available in browser builds)
  return process.env.NEXT_PUBLIC_TENANT_SLUG || undefined
}

/**
 * Coordinates the full app bootstrap sequence at startup (P1B.6).
 *
 * Sequence:
 *   1. loadTenant(slug) — resolves tenant by slug. On failure, `tenant` stays
 *      `null` and `tenantState` becomes 'not_found'/'forbidden'/'error' — NO
 *      fallback tenant is substituted (see src/stores/index.ts loadTenant()).
 *   2. setRbacInitialized(true) — P1B.1: RBAC permission map is static; mark ready immediately.
 *                                  Phase 2+: replace with async role fetch if needed.
 *   3. setFeatureFlags(flags)  — P1B.2: resolve module defaults + tenant overrides,
 *      only when a tenant actually resolved (an empty map otherwise).
 *   4. setFeatureFlagsInitialized(true)
 *
 * Both readiness flags are still set unconditionally once loadTenant() settles
 * (successfully or not) — canExecute means "bootstrap finished," not "tenant
 * resolved."Authenticated Console flows must gate on tenantState === 'resolved'
 * specifically (see AuthGuard), not on canExecute alone.
 */
function isConsolePath(pathname: string | null | undefined): boolean {
  if (pathname?.startsWith('/console')) return true
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/console')) return true
  return false
}

function TenantBootstrapper({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { loadTenant, setRbacInitialized, setFeatureFlagsInitialized, setFeatureFlags } = useTenantStore()
  const booted = useRef(false)
  useEffect(() => {
    if (booted.current) return
    booted.current = true
    setEnvironmentTags()

    // Phase 1 — Console resolves tenant by activeMembership.tenantId via
    // ConsoleWorkspaceBootstrapper only; subdomain slug bootstrap is storefront-only.
    if (isConsolePath(pathname)) {
      setRbacInitialized(true)
      setFeatureFlags(featureFlagsService.resolve(null))
      setFeatureFlagsInitialized(true)
      return
    }

    const pathSlug = readPublicPathTenantSlug(pathname)
    const slug = pathSlug ?? readTenantSlug()
    loadTenant(slug).then(() => {
      // P1B.1 — RBAC: static permission map; initialization is synchronous
      setRbacInitialized(true)

      // P1B.2 — Feature flags: resolve from module defaults + tenant setting
      // overrides. `tenant` is null unless resolution succeeded — pass null
      // through untouched; featureFlagsService.resolve() must treat that as
      // "no tenant, no overrides" (module-default flags only).
      const { tenant, tenantState } = useTenantStore.getState()
      setFeatureFlags(featureFlagsService.resolve(tenant))
      setFeatureFlagsInitialized(true)

      // P4.6.3 — Tag Sentry events with the resolved tenant slug, when there is one.
      if (tenantState === 'resolved' && tenant) setSentryTenant(tenant.slug)
    })
  }, [pathname, loadTenant, setRbacInitialized, setFeatureFlagsInitialized, setFeatureFlags])
  return <>{children}</>
}

/**
 * Phase 3 — Branch Resolution bootstrap.
 *
 * Reacts to tenant resolution (not just initial boot, unlike
 * TenantBootstrapper's one-shot `booted` ref — a tenant switch must
 * re-trigger this too): fetches the resolved tenant's branches and
 * validates the persisted branch id against them. `useBranchStore`
 * itself never calls out to fetch branches on its own; this is the one
 * and only trigger point, matching the RBAC pattern where
 * currentTenantSession is populated from a single call site.
 *
 * - tenantState !== 'resolved' (loading/not_found/forbidden/error) →
 *   resetBranchResolution() — no stale branch/branchState from a
 *   previous tenant survives into an unresolved or failed context.
 * - tenantState === 'resolved' → load branches, then select only the branch
 *   whose id matches GET /auth/me activeMembership.branchId.
 */
function BranchResolutionBootstrapper({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const tenant = useTenantStore((s) => s.tenant)
  const tenantState = useTenantStore((s) => s.tenantState)
  const sessionMemberships = useRbacStore((s) => s.sessionMemberships)
  const activeMembership = useRbacStore((s) => s.activeMembership)
  const activeBranchId = activeMembership?.branchId
  // Tracks the last tenant + active branch pointer this bootstrapper loaded
  // for — re-run when either changes so GET /auth/me always wins over any
  // stale in-memory branch state from an earlier bootstrap pass.
  const lastLoadedKey = useRef<string | null>(null)

  useEffect(() => {
    // Phase 1 — Console branch loading is owned solely by ConsoleWorkspaceBootstrapper.
    if (isConsolePath(pathname)) return

    if (tenantState !== 'resolved' || !tenant) {
      if (lastLoadedKey.current !== null) {
        lastLoadedKey.current = null
        useBranchStore.getState().resetBranchResolution()
      }
      return
    }
    if (sessionMemberships === null) return

    const loadKey = `${tenant.id}:${activeBranchId ?? ''}`
    if (lastLoadedKey.current === loadKey) return

    const previousKey = lastLoadedKey.current
    lastLoadedKey.current = loadKey

    const previousTenantId = previousKey?.split(':')[0]
    const isGenuineTenantSwitch = previousTenantId !== undefined && previousTenantId !== tenant.id
    if (isGenuineTenantSwitch) {
      useBranchStore.getState().resetBranchResolution()
    }

    void useBranchStore.getState().loadBranchesForTenant(tenant.id)
  }, [tenant, tenantState, pathname, sessionMemberships, activeMembership, activeBranchId])

  return <>{children}</>
}

/**
 * Applies per-tenant branding at runtime (Phase 2 — P2.2, revised in P21).
 *
 * The tenant's single brand colour is expanded by deriveBrandTokens() into a
 * contrast-corrected set per theme before it reaches the DOM. A colour picked
 * against a white marketing page (deep navy, forest, espresso) is close to
 * invisible on a dark surface, and a pale one makes white button labels
 * unreadable; the derivation fixes both by moving lightness only, so the hue
 * the business chose is preserved.
 *
 * Light and dark values are written as separate `--tenant-*-light/-dark`
 * variables that globals.css selects between. Assigning `--accent` directly
 * would put an inline style on <html>, which outranks the `.dark` rules and
 * would pin one brand colour across both themes.
 *
 * Logo is Tenant.image — never applied here.
 */
function TenantThemeProvider({ children }: { children: ReactNode }) {
  const tenant = useTenantStore((s) => s.tenant)
  const locale = useLangStore((s) => s.locale)
  useEffect(() => {
    const branding = resolveTenantBranding({ settings: tenant?.settings })
    const root = document.documentElement

    if (isValidHexColor(branding?.primaryColor)) {
      const derived = deriveBrandTokens(branding?.primaryColor, branding?.accentHoverColor)
      for (const [cssVar, value] of Object.entries(brandTokensToCssVars(derived))) {
        root.style.setProperty(cssVar, value)
      }
    }

    const fontCss = resolveFontCssFamily(branding?.fontBody, {
      locale,
      fontsByLocale: branding?.fontsByLocale,
    })
    if (fontCss) {
      // A brand font without Persian/Arabic (or Latin) glyphs falls back to
      // the site's own faces, never to a random system font.
      root.style.setProperty('--font-body', `${fontCss}, var(--font-vazirmatn), var(--font-dmsans), sans-serif`)
    }
    return () => {
      for (const cssVar of TENANT_INJECTED_VARS) {
        root.style.removeProperty(cssVar)
      }
    }
  }, [tenant, locale])
  return <>{children}</>
}

/**
 * Activates the notification WebSocket for authenticated users (P3.6).
 * Placed inside AuthBootstrapper so it only runs after auth hydration.
 * Wraps children transparently — no visual output.
 */
function NotificationWebSocketProvider({ children }: { children: ReactNode }) {
  useNotificationWebSocket()
  return <>{children}</>
}

/**
 * Requests FCM permission + token after login and registers the device
 * with the backend (P4.2). Placed inside AuthBootstrapper so it only
 * runs when an authenticated session is present.
 */
function FcmRegistrationProvider({ children }: { children: ReactNode }) {
  useFcmRegistration()
  return <>{children}</>
}

function FavoritesSyncProvider({ children }: { children: ReactNode }) {
  useFavoritesSync()
  return <>{children}</>
}

function AuthBootstrapper({ children }: { children: ReactNode }) {
  const { setUser, setLoading, setSessionCheckFailed } = useAuthStore()
  const qc = useQueryClient()
  const booted = useRef(false)
  // TenantBootstrapper and AuthBootstrapper are unordered sibling effects —
  // getMe() can resolve before loadTenant() does. If a session-restore
  // input arrives with no resolved tenant to seed a session against yet,
  // it's queued here instead of dropped; the effect below applies it
  // exactly once, the moment a tenant actually resolves. Phase 2 — this
  // now seeds currentTenantSession (via normalizeTenantPermissions()), the
  // single permission source, not a second/parallel computation. Widened
  // from `Role[] | null` to the full resolveSessionRestoreInput() shape so
  // the queued case gets the exact same memberships-aware fix as the
  // immediate-tenant case below (see resolveSessionRestoreInput()'s doc
  // comment for the bug this closes).
  const pendingAuthSessionRef = useRef<ReturnType<typeof resolveSessionRestoreInput>>(null)
  const tenant = useTenantStore((s) => s.tenant)
  const tenantState = useTenantStore((s) => s.tenantState)
  const pathname = usePathname()
  // Phase Z.8 — one-shot guard so a genuinely tenant-less /console visit
  // (membership resolves to a tenant that itself 404s/is forbidden) tries
  // the membership-based fallback exactly once, instead of looping.
  const consoleFallbackAttempted = useRef(false)

  // TenantBootstrapper resolves tenant purely from the request's
  // subdomain (docs/modules/TENANT_RESOLUTION_STRATEGY.md) — by design,
  // for the public storefront. It has no path back to the authenticated
  // user's own memberships. A business owner/admin reaching /console from
  // the platform's own domain (there is no tenant subdomain to be on
  // before logging in) gets no slug at all, falls back to
  // `loadTenant('default')`, and a real backend 404s on a tenant literally
  // named "default" — producing tenantState 'not_found' ("Tenant not
  // found") with zero relation to the user's actual, fully-permissioned
  // membership. This is NOT an RBAC problem — `dashboard:access` is never
  // evaluated because AuthGuard's `requireResolvedTenant` fails first.
  //
  // Waits for `tenantState !== 'loading'` (host-based resolution has
  // settled, successfully or not) before deciding whether a fallback is
  // needed, so this never races TenantBootstrapper's own in-flight
  // loadTenant() call and clobbers a legitimately-resolved subdomain
  // tenant. Called both reactively (the effect below, for the case where
  // tenant resolution finishes AFTER getMe()) and directly from
  // checkSession() (for the equally common case where tenant resolution
  // already finished by the time getMe() resolves — a ref write alone
  // does not retrigger a useEffect, so relying on the effect alone would
  // silently drop the session in that ordering).
  function applyPendingAuthSession() {
    // Read live store state — checkSession()'s getMe().then() callback can
    // run with a stale render closure where this hook still says 'loading'
    // even though TenantBootstrapper's loadTenant(undefined) already settled
    // to 'not_found'. That ordering (sync host bootstrap before async /me)
    // is the common /console case and used to return here forever, leaving
    // pendingAuthSessionRef populated but never applying the membership fallback.
    const settledTenantState = useTenantStore.getState().tenantState
    if (settledTenantState === 'loading') return
    if (!pendingAuthSessionRef.current) return
    const sessionInput = pendingAuthSessionRef.current
    const currentTenant = useTenantStore.getState().tenant

    // Console workspace resolves tenant by membership id — never slug.
    // RBAC seeding is independent of tenant record resolution: permissions
    // must be available before loadTenantById completes so
    // ConsoleWorkspaceGate can evaluate dashboard:access on first paint.
    if (pathname?.startsWith('/console') && sessionInput.memberships && sessionInput.memberships.length > 0) {
      pendingAuthSessionRef.current = null
      const activeTenantId = sessionInput.activeMembership?.tenantId
      // Intentional: memberships without an active tenant pointer leave
      // currentTenantSession null. ConsoleWorkspaceGate must treat that as
      // tenant_awaiting_selection / no_active_tenant — never assume a session
      // exists. useHasDashboardAccess must tolerate null (not vacuous
      // undefined===undefined equality on tenantId).
      if (!activeTenantId) return
      applyTenantSessionRbac(activeTenantId, sessionInput)
      if (currentTenant?.id !== activeTenantId) {
        void useTenantStore.getState().loadTenantById(activeTenantId)
      }
      return
    }

    const fallbackTenantId = resolveConsoleTenantFallbackTenantId(pathname, currentTenant, sessionInput)

    if (fallbackTenantId && !consoleFallbackAttempted.current) {
      consoleFallbackAttempted.current = true
      pendingAuthSessionRef.current = null
      // Re-resolve tenant identity from the authenticated session's own
      // membership — never from client-held role/permission data, and
      // never bypassing AuthGuard's `dashboard:access` check, which still
      // runs against whatever tenant this settles on.
      useTenantStore.getState().loadTenantById(fallbackTenantId).then(() => {
        const resolved = useTenantStore.getState().tenant
        if (resolved) {
          applyTenantSessionRbac(resolved.id, sessionInput)
        }
      })
      return
    }

    if (currentTenant) {
      applyTenantSessionRbac(currentTenant.id, sessionInput)
      pendingAuthSessionRef.current = null
    }
  }

  useEffect(() => {
    applyPendingAuthSession()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant, tenantState, pathname])

  // P10.9 — full session teardown, shared by both places a session can end
  // outside an explicit useLogout() call: a failed getMe() below
  // (invalid/expired token found at boot) and the 'auth:logout' event
  // axios.instance.ts's response interceptor dispatches when a token
  // refresh fails. Mirrors useLogout()'s onSettled cleanup exactly
  // (src/hooks/index.ts) — previously this path only did `setUser(null)`,
  // leaving RBAC/tenant/cart/query-cache state behind
  // (docs/P10.9_AUTH_SESSION_HARDENING_AUDIT.md Phase D).
  function clearSession() {
    // Full auth-boundary teardown shared with useLogout — tenant/slug/workspace
    // must not survive into the next account (no hard reload required).
    clearAuthenticatedClientState({ queryClient: qc })
  }

  // P10.9 — deliberately a SEPARATE effect from the one-time bootstrap
  // below, with no `booted` guard. Previously the 'auth:logout' listener
  // was registered inside the `booted`-guarded effect: under React 18
  // StrictMode's dev-only double-invoke (mount → cleanup → mount), the
  // first invocation's cleanup calls removeEventListener, but the second
  // invocation immediately bails out on `if (booted.current) return`
  // BEFORE reaching addEventListener — leaving the app with a permanently
  // unattached listener, silently swallowing every subsequent
  // token-refresh-failure event. A standard (unguarded) effect re-attaches
  // correctly on every mount, including StrictMode's second one.
  useEffect(() => {
    window.addEventListener('auth:logout', clearSession)
    return () => window.removeEventListener('auth:logout', clearSession)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc])

  // Phase 7 — extracted so it can be re-run on retry (see the
  // 'auth:retry-session-check' listener below), not just once at boot.
  // Behavior is unchanged from before: a 401 means the session is
  // genuinely invalid (clearSession()); any other failure (network error,
  // timeout, 5xx) is treated as transient and now sets sessionCheckFailed
  // instead of just silently leaving the user in an ambiguous
  // "not loading, not authenticated" state — AuthGuard reads that flag to
  // avoid redirecting to /login on a temporary backend outage.
  function checkSession() {
    const token = getAccessToken()
    if (!token) {
      applyPlatformRoleFromSession(null)
      setLoading(false)
      return
    }
    // A new tab has no Zustand store. Middleware only sees the cookie.
    // Re-mirror localStorage so a follow-up document request (e.g. bounce
    // from /login?redirect=) carries the same session Tab A created.
    syncAccessTokenCookieFromStorage()
    authService.getMe().then((data) => {
      // Contract update — getMe() nests the User under a `user` key,
      // alongside `memberships`/` activeMembership`as siblings (NOT a flat
      // `User & {...}` shape the way login()/verifyOTP() are). `data.user`
      // carries identity fields; `data` itself (not `data.user`) carries
      // the RBAC-relevant `memberships`/` activeMembership`fields
      // resolveSessionRestoreInput() reads.
      applyPlatformRoleFromSession(null)
      setUser(data.user)
      setSentryUser({ id: data.user.id, email: data.user.email, accountType: data.user.accountType })
      // Phase Z.10 — set independently of tenant resolution (unlike the
      // currentTenantSession seeding below, which needs a resolved tenant
      // to key against). Console reads this to decide full workspace vs.
      // onboarding without waiting on subdomain/membership-based tenant
      // resolution to succeed first — see
      // docs/CONSOLE_TENANT_DEPENDENCY_REDESIGN_AUDIT.md.
      useRbacStore.getState().setHasTenantMembership(hasAnyMembership(data))
      useRbacStore.getState().setSessionMemberships(
        data.memberships !== undefined && data.memberships !== null ? data.memberships : null,
        data.activeMembership ?? null,
      )
      // P10.7 Phase D / Phase 2 — session restore hydrates currentTenantSession
      // the same way useLogin()/useVerifyOTP() do (via normalizeTenantPermissions()),
      // instead of relying entirely on useRbacStore's own localStorage
      // persistence to survive a page reload. currentTenantSession itself is
      // NEVER persisted (see stores/index.ts partialize) — this call is what
      // reconstructs it fresh on every session restore.
      // Auth-refresh-persistence fix — was `if (user.tenantRoles &&
      // user.tenantRoles.length > 0)`, which silently skipped session
      // restore entirely for a backend that only ever sends `memberships`
      // (no legacy `tenantRoles` field). See resolveSessionRestoreInput()'s
      // doc comment above for the full root-cause explanation.
      const sessionInput = resolveSessionRestoreInput(data)
      if (sessionInput) {
        // Queue, then apply immediately — applyPendingAuthSession() is the
        // single place that decides whether the already-resolved tenant is
        // usable as-is, needs the Console membership-based fallback (Phase
        // Z.8), or is still settling. Calling it here (not just relying on
        // the effect below) covers the equally common ordering where
        // TenantBootstrapper's loadTenant() already settled before getMe()
        // resolves — a ref write alone would never retrigger that effect.
        pendingAuthSessionRef.current = sessionInput
        applyPendingAuthSession()
      }
      // `data.ownership`/` data.staffAssignments`, if a backend ever sends
      // them here, are NOT hydrated into any store — Phase 2 removed the
      // client-side ownership/StaffAssignment authorization engine those
      // fields used to feed entirely. The fields remain on the
      // AuthSessionRbacPayload contract only for forward compatibility with
      // a future backend that might use them server-side.
      // Persisted guest cart lines may be flat/order-shaped — normalize on session restore.
      useCartStore.getState().reconcileItems()
      void prefetchFavoritesList(qc)
    }).catch((err: unknown) => {
      // P10.10 — distinguish "session is actually invalid" from "backend
      // is temporarily unreachable."Per docs/P10.10_AUTH_BACKEND_API_CONTRACT.md
      // §4: a 401 (TOKEN_EXPIRED/TOKEN_INVALID) means the token itself is
      // no good — clearSession() is correct (P10.9's fix). Any other
      // failure (network error/timeout with no response, or a 5xx) is a
      // transient backend problem, not proof the session is invalid — the
      // task's own rule is explicit: "Do NOT logout users on temporary
      // backend failures."Mock mode's getMe() never rejects, so this
      // branch only affects real-backend mode.
      const status = (err as { response?: { status?: number } } | undefined)?.response?.status
      if (status === 401) {
        clearSession()
      } else {
        setSessionCheckFailed(true)
      }
    })
  }

  useEffect(() => {
    if (booted.current) return
    booted.current = true
    checkSession()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setUser, setLoading])

  // Phase 7 — mirrors the 'auth:logout' listener above: a plain
  // (unguarded) effect so retry works correctly under React 18 StrictMode's
  // dev-only double-invoke, same reasoning as documented there. Lets
  // AuthGuard's "Retry" affordance re-run the session check without a full
  // page reload, without needing a shared context/prop just for this.
  useEffect(() => {
    function handleRetry() {
      setSessionCheckFailed(false)
      setLoading(true)
      checkSession()
    }
    window.addEventListener('auth:retry-session-check', handleRetry)
    return () => window.removeEventListener('auth:retry-session-check', handleRetry)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <>{children}</>
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => getQueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RTLProvider>
          <CartHydrationBootstrapper>
          <TenantBootstrapper>
            <BranchResolutionBootstrapper>
            <TenantThemeProvider>
              <AuthBootstrapper>
                <FavoritesSyncProvider>
                <PostLoginRedirectHandler>
                <ConsoleWorkspaceBootstrapper>
                <FcmRegistrationProvider>
                <NotificationWebSocketProvider>
                  {children}
                  <GlobalCartHost />
                  <RouteBar />
                  {/* P4.8.5 — SW update banner (non-blocking) */}
                  <ServiceWorkerUpdateBanner />
                  {/* P4.8.6 — Offline status indicator */}
                  <OfflineIndicator />
                  <Toaster position="top-center"toastOptions={{ duration: 4000, style: { background: 'var(--card)', color: 'var(--fg)', border: '1px solid var(--border)', borderRadius: '0.75rem', fontSize: '0.875rem' }, success: { iconTheme: { primary: 'var(--success)', secondary: 'var(--success-fg)' } }, error: { iconTheme: { primary: 'var(--danger)', secondary: 'var(--danger-fg)' } } }} />
                </NotificationWebSocketProvider>
                </FcmRegistrationProvider>
                </ConsoleWorkspaceBootstrapper>
                </PostLoginRedirectHandler>
                </FavoritesSyncProvider>
              </AuthBootstrapper>
            </TenantThemeProvider>
            </BranchResolutionBootstrapper>
          </TenantBootstrapper>
          </CartHydrationBootstrapper>
        </RTLProvider>
      </ThemeProvider>
      {process.env.NODE_ENV === 'development' && <ReactQueryDevtools initialIsOpen={false} />}
      {process.env.NODE_ENV === 'development' && <MissingTranslationInspector />}
    </QueryClientProvider>
  )
}
