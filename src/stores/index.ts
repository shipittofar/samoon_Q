import { create } from 'zustand'
import { persist, type PersistStorage } from 'zustand/middleware'

// ── P4.7.5 — Debounced localStorage writes for high-frequency stores ──────────
// Cart items can change rapidly (add/update quantity). Debouncing avoids
// blocking the main thread on every keystroke or click. 50 ms is short enough
// to avoid data loss while eliminating redundant synchronous writes.
function createDebouncedStorage<T>(delayMs: number): PersistStorage<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    getItem: (name) => {
      if (typeof localStorage === 'undefined') return null
      const raw = localStorage.getItem(name)
      if (!raw) return null
      return JSON.parse(raw) as import('zustand/middleware').StorageValue<T>
    },
    setItem: (name, value) => {
      if (typeof localStorage === 'undefined') return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        localStorage.setItem(name, JSON.stringify(value))
      }, delayMs)
    },
    removeItem: (name) => {
      if (timer) { clearTimeout(timer); timer = null }
      if (typeof localStorage === 'undefined') return
      localStorage.removeItem(name)
    },
  }
}
import type { Branch, CartItem, Extra, MenuItem, Notification, Tenant, TenantLifecycle, User } from '@/types'
import type { Branch as AdminBranch, BranchResolutionState } from '@/types/branch'
import type { Role, Permission, CurrentTenantSession, BranchAccess } from '@/types/rbac'
import type { TenantRoleAssignment, UserPermissionOverride, CustomRoleTemplate, RbacAuditEvent } from '@/types/rbac'
import { resolveBranchAccess } from '@/services/permission.service'
import { BRANCH_KEY, CART_KEY, DINE_IN_KEY, LANG_KEY, TENANT_KEY, THEME_KEY } from '@/constants'
import {
  tenantService,
  TenantNotFoundError,
  TenantForbiddenError,
} from '@/services/tenant.service'
import { isTenantVisible } from '@/lib/tenant-state'
import { branchManagementService } from '@/services/branch.service'
import { captureException } from '@/lib/sentry'
import { getDirection } from '@/i18n/runtime'
import { resolveConsoleActiveBranch, membershipBranchesToBranches } from '@/lib/console-workspace'
import { filterBranchesForTenant } from '@/lib/console-workspace-consistency'
import { branchEntityToLocation } from '@/lib/branch-adapters'
import { orderCharges } from '@/lib/order-charges'
import { normalizeCartItems } from '@/lib/cart-normalizers'
import {
  type AddToCartResult,
  type CartOwnership,
  type CartOwnershipInput,
  coalesceCartOwnership,
  getActiveCartContext,
  hasOrderingConflict,
} from '@/lib/active-cart'
import {
  fetchPublicTenantBySlug,
  type ResolvePublicTenantOptions,
} from '@/lib/public-tenant-resolution'
import { featureFlagsService } from '@/services/feature-flags.service'
import type { MembershipBranch } from '@/types/rbac'
import { recordConsoleBootMetric } from '@/lib/console-boot-metrics'
import { setActiveTenantSlugForRequests } from '@/lib/tenant-request-context'
import { isCurrentTenantLoad, nextTenantLoadGeneration } from '@/lib/console-workspace-switch'

// ── Auth Store ────────────────────────────────────────────────────────────────
interface AuthState {
  user: User | null
  isAuthenticated: boolean
  isLoading: boolean
  /**
   * Phase 7 — true when the boot-time session check (getMe()) failed for a
   * reason that does NOT prove the session is invalid (network error,
   * timeout, 5xx — no response, or a non-401 status). Tokens are
   * deliberately left untouched in this case (see providers/index.tsx).
   * This exists so AuthGuard can tell "definitely logged out" apart from
   * "we don't know yet, the backend was unreachable" — the former
   * redirects to /login, the latter must not, since that would force a
   * re-auth prompt for a session that may still be perfectly valid.
   * Cleared on any successful setUser() call or explicit logout().
   */
  sessionCheckFailed: boolean
  setUser: (user: User | null) => void
  setLoading: (v: boolean) => void
  setSessionCheckFailed: (v: boolean) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  sessionCheckFailed: false,
  setUser: (user) => set({ user, isAuthenticated: !!user, isLoading: false, sessionCheckFailed: false }),
  setLoading: (isLoading) => set({ isLoading }),
  setSessionCheckFailed: (sessionCheckFailed) => set({ sessionCheckFailed, isLoading: false }),
  logout: () => set({ user: null, isAuthenticated: false, isLoading: false, sessionCheckFailed: false }),
}))

// ── Cart Store ────────────────────────────────────────────────────────────────
interface CartState {
  items: CartItem[]
  discountCode: string
  discountAmount: number
  isOpen: boolean
  /** Explicit tenant/branch ownership of this cart — independent of current route. */
  ownership: CartOwnership | null
  /** UI flag: add was blocked because the target context differs. Not persisted. */
  conflictOpen: boolean
  /**
   * False until client persist rehydration finishes.
   * SSR and the first client render must both see false so cart UI stays
   * hydration-safe (localStorage must not affect the initial HTML).
   */
  hasHydrated: boolean
  addItem: (
    item: MenuItem,
    quantity?: number,
    extras?: Extra[],
    notes?: string,
    target?: CartOwnershipInput | null,
  ) => AddToCartResult
  removeItem: (id: string) => void
  updateQuantity: (id: string, quantity: number) => void
  updateNotes: (id: string, notes: string) => void
  clearCart: () => void
  dismissConflict: () => void
  getActiveOwnership: () => CartOwnership | null
  /** The cart's branch as it is now: a saved cart may carry old settings. */
  refreshBranch: (branchId: string, branch: Pick<CartOwnership, 'checkout' | 'currency'>) => void
  setDiscount: (code: string, amount: number) => void
  setOpen: (v: boolean) => void
  getSubtotal: () => number
  getTax: () => number
  /** Dine-in orders only, so it needs the order type once one is chosen. */
  getServiceCharge: (orderType?: string) => number
  getTotal: (orderType?: string) => number
  getItemCount: () => number
  /** Re-normalizes persisted/API-shaped lines into the canonical cart model. */
  reconcileItems: () => void
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      discountCode: '',
      discountAmount: 0,
      isOpen: false,
      ownership: null,
      conflictOpen: false,
      hasHydrated: false,

      addItem: (menuItem, quantity = 1, extras = [], notes, target) => {
        const state = get()
        const inferredTarget: CartOwnershipInput = {
          branchId: target?.branchId || menuItem.branch_id,
          tenantId: target?.tenantId,
          tenantSlug: target?.tenantSlug,
          tenantName: target?.tenantName,
          branchSlug: target?.branchSlug,
          branchName: target?.branchName,
          checkout: target?.checkout,
          currency: target?.currency,
          tenantOperational: target?.tenantOperational,
        }
        if (!inferredTarget.branchId) {
          return { ok: false, reason: 'missing_context' }
        }

        if (hasOrderingConflict(state.items, state.ownership, inferredTarget)) {
          const ownership = getActiveCartContext(state.items, state.ownership)
          if (!ownership) {
            return { ok: false, reason: 'missing_context' }
          }
          set({ conflictOpen: true })
          return { ok: false, reason: 'conflict', ownership }
        }

        const extraTotal = extras.reduce((sum, e) => sum + e.price, 0)
        const unitPrice = (menuItem.discounted_price ?? menuItem.price) + extraTotal

        set((current) => {
          const existingId = current.items.find(
            (i) =>
              i.menu_item.id === menuItem.id &&
              JSON.stringify(i.extras.map((e) => e.id).sort()) ===
                JSON.stringify(extras.map((e) => e.id).sort()),
          )?.id

          const nextItems = existingId
            ? current.items.map((i) =>
                i.id === existingId ? { ...i, quantity: i.quantity + quantity } : i,
              )
            : [
                ...current.items,
                {
                  id: `${menuItem.id}-${Date.now()}`,
                  branch_id: menuItem.branch_id || inferredTarget.branchId!,
                  menu_item: menuItem,
                  quantity,
                  extras,
                  notes,
                  unit_price: unitPrice,
                  total_price: unitPrice * quantity,
                } satisfies CartItem,
              ]

          const ownership = current.ownership?.branchId
            ? current.ownership
            : {
                tenantId: inferredTarget.tenantId ?? '',
                tenantSlug: inferredTarget.tenantSlug ?? '',
                tenantName: inferredTarget.tenantName ?? '',
                branchId: inferredTarget.branchId!,
                branchSlug: inferredTarget.branchSlug ?? '',
                branchName: inferredTarget.branchName ?? '',
                checkout: inferredTarget.checkout,
                currency: inferredTarget.currency,
                tenantOperational: inferredTarget.tenantOperational,
              }

          return { items: nextItems, ownership, conflictOpen: false }
        })

        return { ok: true }
      },

      removeItem: (id) =>
        set((s) => {
          const items = s.items.filter((i) => i.id !== id)
          return { items, ownership: items.length ? s.ownership : null, conflictOpen: false }
        }),

      updateQuantity: (id, quantity) =>
        set((s) => {
          const items =
            quantity <= 0
              ? s.items.filter((i) => i.id !== id)
              : s.items.map((i) =>
                  i.id === id ? { ...i, quantity, total_price: i.unit_price * quantity } : i,
                )
          return { items, ownership: items.length ? s.ownership : null }
        }),

      updateNotes: (id, notes) =>
        set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, notes } : i)) })),

      clearCart: () =>
        set({ items: [], discountCode: '', discountAmount: 0, ownership: null, conflictOpen: false }),

      dismissConflict: () => set({ conflictOpen: false }),

      getActiveOwnership: () => getActiveCartContext(get().items, get().ownership),

      refreshBranch: (branchId, branch) =>
        set((s) => {
          if (s.ownership?.branchId !== branchId) return s
          const next = {
            ...s.ownership,
            checkout: branch.checkout ?? s.ownership.checkout,
            currency: branch.currency ?? s.ownership.currency,
          }
          return JSON.stringify(next) === JSON.stringify(s.ownership) ? s : { ownership: next }
        }),

      setDiscount: (discountCode, discountAmount) => set({ discountCode, discountAmount }),

      setOpen: (isOpen) => set({ isOpen }),

      getSubtotal: () => get().items.reduce((sum, i) => sum + i.total_price, 0),
      getTax: () => orderCharges(get().getSubtotal(), get().ownership?.checkout).tax,
      getServiceCharge: (orderType) =>
        orderCharges(get().getSubtotal(), get().ownership?.checkout, orderType).serviceCharge,
      getTotal: (orderType) =>
        get().getSubtotal() - get().discountAmount + get().getTax() + get().getServiceCharge(orderType),
      getItemCount: () => get().items.reduce((sum, i) => sum + i.quantity, 0),

      reconcileItems: () =>
        set((state) => {
          const items = normalizeCartItems(
            state.items,
            state.ownership?.branchId ?? state.items[0]?.branch_id ?? state.items[0]?.menu_item?.branch_id,
          )
          return {
            items,
            ownership: coalesceCartOwnership(state.ownership, items),
          }
        }),
    }),
    // Synchronous writes — debounced writes could lose items on fast
    // navigation (checkout → middleware redirect → login) before flush.
    // skipHydration: localStorage must not mutate state before React hydrates.
    {
      name: CART_KEY,
      version: 1,
      skipHydration: true,
      partialize: (state) => ({
        items: state.items,
        discountCode: state.discountCode,
        discountAmount: state.discountAmount,
        ownership: state.ownership,
      }),
      migrate: (persisted) => {
        const raw = persisted as {
          items?: unknown
          discountCode?: string
          discountAmount?: number
          ownership?: unknown
        }
        const items = normalizeCartItems(raw.items)
        return {
          items,
          discountCode: raw.discountCode ?? '',
          discountAmount: raw.discountAmount ?? 0,
          ownership: coalesceCartOwnership(raw.ownership, items),
        }
      },
      // An open cart belongs to the moment, not to the next page load. Older
      // saved carts may still carry isOpen: ignore it.
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<CartState> | undefined),
        isOpen: current.isOpen,
      }),
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          useCartStore.setState({ hasHydrated: true })
          return
        }
        const items = state?.items
        if (items?.length) {
          const normalized = normalizeCartItems(
            items,
            items[0]?.branch_id ?? items[0]?.menu_item?.branch_id,
          )
          useCartStore.setState({
            items: normalized,
            ownership: coalesceCartOwnership(state?.ownership, normalized),
            hasHydrated: true,
          })
        } else {
          useCartStore.setState({
            ownership: state?.ownership ?? null,
            hasHydrated: true,
          })
        }
      },
    },
  ),
)

/** True after client cart persist rehydration (always false during SSR / first paint). */
export function useCartHasHydrated(): boolean {
  return useCartStore((s) => s.hasHydrated)
}

/**
 * Item count safe for SSR + hydration: 0 until the cart store has rehydrated
 * from localStorage, then the real count.
 */
export function useCartItemCount(): number {
  return useCartStore((s) => (s.hasHydrated ? s.getItemCount() : 0))
}

// ── Theme Store ───────────────────────────────────────────────────────────────
interface ThemeState {
  theme: 'light' | 'dark' | 'system'
  setTheme: (theme: 'light' | 'dark' | 'system') => void
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => {
        set({ theme })
        const isDark =
          theme === 'dark' ||
          (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
        document.documentElement.classList.toggle('dark', isDark)
      },
    }),
    { name: THEME_KEY },
  ),
)

// ── Language Store ────────────────────────────────────────────────────────────
interface LangState {
  locale: string
  setLocale: (locale: string) => void
}

export const useLangStore = create<LangState>()(
  persist(
    (set) => ({
      locale: 'en',
      setLocale: (locale) => {
        set({ locale })
        document.documentElement.lang = locale
        // P9.5.1A: RTL detection now goes through the Localization Runtime
        // Service (config-driven `languages.rtl_locales`) instead of a
        // hardcoded literal — see src/i18n/runtime.ts's isRTLLocale().
        document.documentElement.dir = getDirection(locale)
        // Write NEXT_LOCALE cookie so server re-renders pick up the new locale.
        // SameSite=Lax; path=/ — readable by the next-intl request config on the server.
        document.cookie = `NEXT_LOCALE=${locale};path=/;SameSite=Lax`
      },
    }),
    { name: LANG_KEY },
  ),
)

// ── Tenant Store  (Phase 1A — P1A.1 / Phase 1B P1B.6) ───────────────────────
/**
 * Holds the active tenant context and the bootstrap lifecycle signals for all
 * Phase 1B subsystems. Serves as the single bootstrap coordinator for:
 *   tenantState            — tenant lifecycle (P1A.1)
 *   rbacInitialized        — RBAC system ready signal (P1B.1 stub → real in P1B.1)
 *   featureFlagsInitialized — Feature flag system ready signal (P1B.2 stub → real in P1B.2)
 *
 * The RBAC and feature flag flags are BOOTSTRAP SIGNALS, not RBAC/flag business logic.
 * They belong here because this is the bootstrap coordinator, not because the
 * tenant store knows anything about RBAC rules or feature flag values.
 *
 * Lifecycle state machine (see TenantLifecycle in types/index.ts):
 *   tenantState: 'loading' → initial; 'resolved' → loaded and usable;
 *   'not_found' | 'forbidden' | 'error' → terminal failure states, tenant
 *   stays null in all three — there is no fallback/degraded tenant object.
 *
 * Hydration flow:
 *   Phase 1A/1B: TenantBootstrapper calls loadTenant() and then sets both
 *   initialized flags (stub until P1B.1/P1B.2 ship their own initializers).
 *   Phase 1B (P1B.3): middleware injects X-Tenant-Slug; loadTenant() updated then.
 *
 * Persist version 1. All runtime signals excluded via partialize.
 */
interface TenantState {
  /**
   * `null` in every state except 'resolved'. There is no fallback/placeholder
   * tenant object — a failed or pending resolution is represented by
   * `tenant === null` plus the specific `tenantState`, never by substituting
   * DEFAULT_TENANT or any other stand-in. Consumers (Console pages, guards)
   * must treat `tenant` as unusable unless `tenantState === 'resolved'`.
   */
  tenant: Tenant | null
  isLoading: boolean
  /**
   * Deterministic tenant lifecycle state. See TenantLifecycle in types/index.ts.
   * TenantState = ONLY source of tenant lifecycle truth.
   */
  tenantState: TenantLifecycle
  /**
   * True once the RBAC system has completed its initialization sequence (P1B.1).
   * Set by TenantBootstrapper via rbac.service after loadTenant() resolves.
   * Default false — canExecute blocks until RBAC is ready.
   *
   * PHASE 1B INITIALIZATION CONTRACT — P1B.1 (RBAC):
   *   The RBAC initializer MUST call useTenantStore.getState().setRbacInitialized(true)
   *   after completing auth state hydration and role resolution.
   *   Until this call is made, canExecute remains false and all Phase 1B consumers are blocked.
   */
  rbacInitialized: boolean
  /**
   * True once the feature flag system has completed its initialization sequence (P1B.2).
   * Set by TenantBootstrapper via featureFlagsService.resolve() after loadTenant() resolves.
   * Default false — canExecute blocks until feature flags are ready.
   *
   * PHASE 1B INITIALIZATION CONTRACT — P1B.2 (Feature Flags):
   *   The feature flag initializer MUST call useTenantStore.getState().setFeatureFlagsInitialized(true)
   *   after loading tenant configuration and resolving all flag values.
   *   Until this call is made, canExecute remains false and all Phase 1B consumers are blocked.
   */
  featureFlagsInitialized: boolean
  /**
   * Resolved feature flag map for the active tenant (P1B.2).
   * Populated by TenantBootstrapper after loadTenant() via featureFlagsService.resolve().
   * Empty object before initialization — missing keys default to false via useFeatureFlag().
   * NOT persisted: always recomputed from the live tenant on each page load.
   */
  featureFlags: Record<string, boolean>
  /**
   * Phase Z.11 — the slug argument passed to the most recent `loadTenant()`
   * call, whichever caller made it (TenantBootstrapper's subdomain-derived
   * slug, or the Console membership-based fallback slug — see
   * `resolveConsoleTenantFallbackSlug()` in providers/index.tsx). Lets a
   * retry re-attempt the SAME resolution that failed, without the retrying
   * component needing to know which of those two paths originally chose
   * it. NOT persisted — always reflects only the current session's most
   * recent attempt.
   */
  lastAttemptedSlug: string | undefined
  /** Canonical id from the most recent `loadTenantById()` call — used for console retries. */
  lastAttemptedTenantId: string | undefined
  /**
   * Bumped when the current Tenant object is replaced with authoritative data
   * (settings, media, status). Public layouts can observe this without refetching
   * on every render.
   */
  dataRevision: number
  setTenant: (tenant: Tenant | null) => void
  /** Replace current tenant and re-resolve feature flags from that object. */
  applyResolvedTenant: (tenant: Tenant) => void
  loadTenant: (slug?: string, options?: ResolvePublicTenantOptions) => Promise<void>
  /** Console workspace — resolves tenant by canonical id (never slug). */
  loadTenantById: (tenantId: string) => Promise<void>
  setRbacInitialized: (v: boolean) => void
  setFeatureFlagsInitialized: (v: boolean) => void
  setFeatureFlags: (flags: Record<string, boolean>) => void
  reset: () => void
}

export const useTenantStore = create<TenantState>()(
  persist(
    (set) => ({
      tenant: null,
      isLoading: false,
      tenantState: 'loading' as TenantLifecycle,
      rbacInitialized: false,
      featureFlagsInitialized: false,
      featureFlags: {},
      lastAttemptedSlug: undefined,
      lastAttemptedTenantId: undefined,
      dataRevision: 0,
      setTenant: (tenant) => set({ tenant }),
      applyResolvedTenant: (tenant) =>
        set((s) => ({
          tenant,
          tenantState: 'resolved',
          isLoading: false,
          featureFlags: featureFlagsService.resolve(tenant),
          featureFlagsInitialized: true,
          dataRevision: (s.dataRevision ?? 0) + 1,
        })),
      loadTenant: async (slug?: string, options?: ResolvePublicTenantOptions) => {
        recordConsoleBootMetric('loadTenant')
        const generation = nextTenantLoadGeneration()
        // No slug to resolve against (e.g. the platform domain with no
        // tenant subdomain) — never guess a tenant. Leave tenant null and
        // let the Console's own membership-based fallback
        // (resolveConsoleTenantFallbackSlug in providers/index.tsx) supply
        // the real slug once the authenticated session's memberships load.
        if (!slug) {
          set({ tenant: null, isLoading: false, tenantState: 'not_found', lastAttemptedSlug: slug })
          return
        }
        const current = useTenantStore.getState()
        // Already bootstrapped for this URL slug — skip unless a Console mutation
        // asked for a forced reload (`options.force`).
        if (
          !options?.force &&
          current.tenant?.slug === slug &&
          current.tenantState === 'resolved'
        ) {
          return
        }
        const keepExisting = Boolean(
          options?.force && current.tenant?.slug === slug && current.tenantState === 'resolved',
        )
        const existingTenant = keepExisting ? current.tenant : null
        set({
          isLoading: true,
          tenantState: keepExisting ? current.tenantState : 'loading',
          tenant: keepExisting ? current.tenant : null,
          lastAttemptedSlug: slug,
          lastAttemptedTenantId: undefined,
        })
        try {
          const tenant = await fetchPublicTenantBySlug(slug, options)
          if (!isCurrentTenantLoad(generation)) return
          // Public storefronts require visibility (`is_active`), not operational ACTIVE.
          // INACTIVE/CLOSED tenants may still render if publicly visible; ordering is gated separately.
          if (!isTenantVisible(tenant)) {
            set({
              tenant: null,
              isLoading: false,
              tenantState: 'forbidden',
              featureFlags: {},
              featureFlagsInitialized: true,
            })
            return
          }
          set({
            tenant,
            isLoading: false,
            tenantState: 'resolved',
            lastAttemptedTenantId: tenant.id,
            featureFlags: featureFlagsService.resolve(tenant),
            featureFlagsInitialized: true,
          })
          setActiveTenantSlugForRequests(tenant.slug, tenant.id)
        } catch (err) {
          if (!isCurrentTenantLoad(generation)) return
          if (keepExisting && existingTenant) {
            set({
              tenant: existingTenant,
              isLoading: false,
              tenantState: 'resolved',
            })
            return
          }
          if (err instanceof TenantNotFoundError) {
            set({
              tenant: null,
              isLoading: false,
              tenantState: 'not_found',
              featureFlags: {},
              featureFlagsInitialized: true,
            })
          } else if (err instanceof TenantForbiddenError) {
            set({
              tenant: null,
              isLoading: false,
              tenantState: 'forbidden',
              featureFlags: {},
              featureFlagsInitialized: true,
            })
          } else {
            captureException(err, { context: 'useTenantStore.loadTenant', slug })
            if (process.env.NODE_ENV !== 'production') {
              console.error('[useTenantStore.loadTenant] tenant resolution failed:', slug, err)
            }
            set({
              tenant: null,
              isLoading: false,
              tenantState: 'error',
              featureFlags: {},
              featureFlagsInitialized: true,
            })
          }
        }
      },
      loadTenantById: async (tenantId: string) => {
        recordConsoleBootMetric('loadTenantById')
        const generation = nextTenantLoadGeneration()
        const current = useTenantStore.getState()
        const keepExisting = Boolean(
          current.tenant?.id === tenantId && current.tenantState === 'resolved',
        )
        const existingTenant = keepExisting ? current.tenant : null
        set({
          isLoading: true,
          tenantState: keepExisting ? current.tenantState : 'loading',
          tenant: keepExisting ? current.tenant : null,
          lastAttemptedTenantId: tenantId,
          lastAttemptedSlug: undefined,
        })
        try {
          const tenant = await tenantService.getTenantById(tenantId)
          if (!isCurrentTenantLoad(generation)) return
          const activeTenantId = useRbacStore.getState().activeMembership?.tenantId
          if (activeTenantId && activeTenantId !== tenantId) return
          // Console may manage non-visible or non-operational tenants; do not gate on is_active/status.
          if (!isCurrentTenantLoad(generation)) return
          if (useRbacStore.getState().activeMembership?.tenantId &&
              useRbacStore.getState().activeMembership?.tenantId !== tenantId) {
            return
          }
          set({
            tenant,
            isLoading: false,
            tenantState: 'resolved',
            featureFlags: featureFlagsService.resolve(tenant),
            featureFlagsInitialized: true,
          })
          setActiveTenantSlugForRequests(tenant.slug, tenant.id)
        } catch (err) {
          if (!isCurrentTenantLoad(generation)) return
          // Console: a failed GET /tenants/{id}/ must not erase a hydrated membership shell
          // or a previously resolved record. Public `not_found` is owned by loadTenant(slug).
          if (keepExisting && existingTenant) {
            set({
              tenant: existingTenant,
              isLoading: false,
              tenantState: 'resolved',
            })
            return
          }
          if (err instanceof TenantForbiddenError) {
            set({
              tenant: null,
              isLoading: false,
              tenantState: 'forbidden',
              featureFlags: {},
              featureFlagsInitialized: true,
            })
          } else {
            if (!(err instanceof TenantNotFoundError)) {
              captureException(err, { context: 'useTenantStore.loadTenantById', tenantId })
              if (process.env.NODE_ENV !== 'production') {
                console.error('[useTenantStore.loadTenantById] tenant resolution failed:', tenantId, err)
              }
            }
            set({
              tenant: null,
              isLoading: false,
              tenantState: 'error',
              featureFlags: {},
              featureFlagsInitialized: true,
            })
          }
        }
      },
      setRbacInitialized: (v) => set({ rbacInitialized: v }),
      setFeatureFlagsInitialized: (v) => set({ featureFlagsInitialized: v }),
      setFeatureFlags: (flags) => set({ featureFlags: flags }),
      // reset() returns ALL runtime signals to their pre-bootstrap state.
      reset: () => set({
        tenant: null,
        isLoading: false,
        tenantState: 'loading',
        rbacInitialized: false,
        featureFlagsInitialized: false,
        featureFlags: {},
        lastAttemptedSlug: undefined,
        lastAttemptedTenantId: undefined,
        dataRevision: 0,
      }),
    }),
    {
      name: TENANT_KEY,
      version: 2,
      migrate: () => ({}),
      // Nothing meaningful is persisted anymore. `tenant` must always come
      // from a fresh, revalidated loadTenant() call — a persisted tenant
      // object would be exactly the kind of unverified "hint treated as
      // fact" this refactor removes. The actual slug hint used to kick off
      // that fresh fetch comes from the server-injected x-tenant-slug meta
      // tag / NEXT_PUBLIC_TENANT_SLUG (see providers/index.tsx's
      // readTenantSlug()), not from this store's persistence at all.
      partialize: () => ({}),
    },
  ),
)

// ── Branch Store ──────────────────────────────────────────────────────────────
//
// Phase 3 — Branch Resolution. Two independent branch concepts live here:
//
//   activeBranch   — customer-facing storefront location (unrelated to
//                    admin/console branch resolution; left structurally
//                    unchanged by this phase).
//
//   selectedBranch/branchState — the admin/console branch-resolution state
//                    machine. `branchState` (BranchResolutionState,
//                    types/branch.ts) is the SOLE source of "where are we"
//                    — `null` is never overloaded to mean multiple things.
//                    `selectedBranch` only answers "which branch, if any".
//
//   There is no `branches[0]`/first-branch-wins logic anywhere in this
//   store. A branch only becomes `selectedBranch` when
//   activeMembership.branchId from GET /auth/me matches a loaded branch,
//   or via explicit user selection (`selectBranch`) after a backend switch.
interface BranchState {
  /** Public-facing branch (Location alias) used by the customer-facing header/BranchSelector. */
  activeBranch: Branch | null
  setActiveBranch: (branch: Branch) => void

  /** The resolved, valid admin branch for the active tenant, or null. Never a placeholder/first-in-array pick — see branchState for why it's null. NOT persisted in full; only its id survives a reload (see partialize below). */
  selectedBranch: AdminBranch | null
  /** Deterministic branch lifecycle state (BranchResolutionState) — the single source of branch-resolution truth. */
  branchState: BranchResolutionState
  /** Mirrors GET /auth/me activeMembership.branchId after bootstrap — not used to pick the active branch on reload. */
  selectedBranchId: string | null
  /** The full branch list for the active tenant, as last fetched by loadBranchesForTenant(). Array position carries no meaning — never index into this for selection. NOT persisted. */
  branches: AdminBranch[]

  /**
   * Fetches branches for `tenantId`, then selects a default branch:
   *   - 1 branch → auto-select
   *   - 2+ branches → persisted id when valid, else first branch
   *   - 0 branches → branchState = 'empty'
   *   - fetch fails → branchState = 'error'
   * tenant resolution by TenantBootstrapper (providers/index.tsx) — not by
   * individual pages/components.
   */
  loadBranchesForTenant: (tenantId: string) => Promise<void>
  /** Console — hydrate branches from GET /auth/me membership.branches (no API call). */
  loadBranchesFromMembership: (tenantId: string, membershipBranches: MembershipBranch[]) => Promise<void>
  /** Explicit user selection — the only other way `selectedBranch` becomes non-null. Persists the id (not the object). */
  selectBranch: (branch: AdminBranch) => void
  /** Resets to `idle`/null — called on tenant switch/logout so no branch (or its id) survives into a different tenant's context. */
  resetBranchResolution: () => void
  /** Merge an authoritative Branch from a mutation into the in-memory list/selection. */
  applyBranchMutationResult: (branch: AdminBranch) => void
  /** Remove a deleted Branch and repair selected/active state if needed. */
  applyBranchDeleted: (tenantId: string, branchId: string) => void

  /** @deprecated Phase 3 alias retained only for components not yet migrated off the old field name; identical to `selectedBranch`. */
  adminActiveBranch: AdminBranch | null
  /** @deprecated Phase 3 alias for `selectBranch`/`resetBranchResolution`; retained for call-site compatibility during migration. */
  setAdminActiveBranch: (branch: AdminBranch | null) => void
}

/** In-flight dedup + last successful load — module scope, not persisted. */
const branchesLoadInflight = new Map<string, Promise<void>>()
let lastLoadedBranchesTenantId: string | null = null

function applyLoadedBranches(
  set: (partial: Partial<BranchState>) => void,
  tenantId: string,
  branches: AdminBranch[],
) {
  // Never keep cross-tenant rows, even if the API omits/wrongly sets tenantId.
  const scopedBranches = filterBranchesForTenant(
    branches.map((b) => ({
      ...b,
      // Only accept an explicit matching tenantId — do not invent ownership.
      tenantId: b.tenantId,
    })),
    tenantId,
  )
  const activeBranchId = useRbacStore.getState().activeMembership?.branchId
  // Ignore activeMembership.branchId when it points at a branch not in this tenant.
  const selected = resolveConsoleActiveBranch(scopedBranches, activeBranchId)
  lastLoadedBranchesTenantId = tenantId
  if (selected) {
    set({
      branches: scopedBranches,
      selectedBranch: selected,
      selectedBranchId: selected.id,
      branchState: 'ready',
      adminActiveBranch: selected,
    })
  } else {
    set({
      branches: scopedBranches,
      selectedBranch: null,
      selectedBranchId: null,
      branchState: scopedBranches.length === 0 ? 'empty' : 'empty',
      adminActiveBranch: null,
    })
  }
}

export const useBranchStore = create<BranchState>()(
  persist(
    (set, get) => ({
      activeBranch: null,
      setActiveBranch: (activeBranch) => {
        // Storefront navigation context only. Must not mutate or clear the
        // customer active cart — ownership lives on useCartStore.
        set({ activeBranch })
      },

      selectedBranch: null,
      branchState: 'idle',
      selectedBranchId: null,
      branches: [],

      loadBranchesForTenant: async (tenantId: string) => {
        recordConsoleBootMetric('loadBranchesForTenant')
        const inflight = branchesLoadInflight.get(tenantId)
        if (inflight) return inflight

        const state = get()
        if (
          lastLoadedBranchesTenantId === tenantId &&
          (state.branchState === 'ready' || state.branchState === 'empty')
        ) {
          return
        }

        const promise = (async () => {
          set({ branchState: 'loading' })
          try {
            const branches = await branchManagementService.getTenantsBranches(tenantId)
            applyLoadedBranches(set, tenantId, branches)
          } catch (err) {
            captureException(err, { context: 'useBranchStore.loadBranchesForTenant', tenantId })
            set({ branches: [], selectedBranch: null, branchState: 'error', adminActiveBranch: null })
          }
        })()

        branchesLoadInflight.set(tenantId, promise)
        try {
          await promise
        } finally {
          branchesLoadInflight.delete(tenantId)
        }
      },
      loadBranchesFromMembership: async (tenantId: string, membershipBranches: MembershipBranch[]) => {
        recordConsoleBootMetric('loadBranchesFromMembership')
        const inflight = branchesLoadInflight.get(tenantId)
        if (inflight) return inflight

        const state = get()
        if (
          lastLoadedBranchesTenantId === tenantId &&
          (state.branchState === 'ready' || state.branchState === 'empty')
        ) {
          return
        }

        const promise = (async () => {
          set({ branchState: 'loading' })
          try {
            const branches = membershipBranchesToBranches(membershipBranches, tenantId)
            applyLoadedBranches(set, tenantId, branches)
          } catch (err) {
            captureException(err, { context: 'useBranchStore.loadBranchesFromMembership', tenantId })
            set({ branches: [], selectedBranch: null, branchState: 'error', adminActiveBranch: null })
          }
        })()

        branchesLoadInflight.set(tenantId, promise)
        try {
          await promise
        } finally {
          branchesLoadInflight.delete(tenantId)
        }
      },
      selectBranch: (branch) => {
        const activeTenantId = useRbacStore.getState().activeMembership?.tenantId
        if (activeTenantId && branch.tenantId !== activeTenantId) return
        set({ selectedBranch: branch, selectedBranchId: branch.id, branchState: 'ready', adminActiveBranch: branch })
      },
      resetBranchResolution: () => {
        lastLoadedBranchesTenantId = null
        set({ branches: [], selectedBranch: null, selectedBranchId: null, branchState: 'idle', adminActiveBranch: null })
      },
      applyBranchMutationResult: (branch) => {
        const activeTenantId = useRbacStore.getState().activeMembership?.tenantId
        if (activeTenantId && branch.tenantId !== activeTenantId) {
          if (lastLoadedBranchesTenantId !== branch.tenantId) return
        }
        if (lastLoadedBranchesTenantId && lastLoadedBranchesTenantId !== branch.tenantId) return

        const state = get()
        const idx = state.branches.findIndex((b) => b.id === branch.id)
        const next =
          idx >= 0
            ? state.branches.map((b) => (b.id === branch.id ? branch : b))
            : [...state.branches, branch]

        const selected =
          state.selectedBranch?.id === branch.id ? branch : state.selectedBranch
        const adminActive =
          state.adminActiveBranch?.id === branch.id ? branch : state.adminActiveBranch
        const activeBranch =
          state.activeBranch?.id === branch.id
            ? branchEntityToLocation(branch)
            : state.activeBranch

        if (lastLoadedBranchesTenantId === branch.tenantId) {
          set({
            branches: next,
            selectedBranch: selected,
            selectedBranchId: selected?.id ?? state.selectedBranchId,
            adminActiveBranch: adminActive,
            activeBranch,
            branchState: selected
              ? 'ready'
              : next.length === 0
                ? 'empty'
                : state.branchState,
          })
          return
        }

        // List not marked loaded yet — merge without setting lastLoaded so
        // loadBranchesForTenant can still fetch the full list.
        set({
          branches: next,
          selectedBranch: selected,
          selectedBranchId: selected?.id ?? state.selectedBranchId,
          adminActiveBranch: adminActive,
          activeBranch,
        })
      },
      applyBranchDeleted: (tenantId, branchId) => {
        if (lastLoadedBranchesTenantId && lastLoadedBranchesTenantId !== tenantId) return
        const state = get()
        const next = filterBranchesForTenant(
          state.branches.filter((b) => b.id !== branchId),
          tenantId,
        )
        const membershipBranchId = useRbacStore.getState().activeMembership?.branchId
        const selected =
          state.selectedBranch?.id === branchId
            ? resolveConsoleActiveBranch(next, membershipBranchId === branchId ? undefined : membershipBranchId)
            : state.selectedBranch
        set({
          branches: next,
          selectedBranch: selected,
          selectedBranchId: selected?.id ?? null,
          branchState: selected ? 'ready' : next.length === 0 ? 'empty' : 'empty',
          adminActiveBranch: selected,
          activeBranch: state.activeBranch?.id === branchId ? null : state.activeBranch,
        })
      },

      // Deprecated alias — kept in sync (not a getter, which zustand's
      // Object.assign-based setState would silently freeze at its first
      // snapshot) for components not yet migrated off the old field name.
      adminActiveBranch: null,
      setAdminActiveBranch: (branch) => {
        if (branch) get().selectBranch(branch)
        else get().resetBranchResolution()
      },
    }),
    {
      name: BRANCH_KEY,
      version: 3,
      // Console active branch is restored from GET /auth/me activeMembership.branchId —
      // never from a persisted selectedBranchId. Only the public storefront activeBranch
      // survives a reload.
      partialize: (state) => ({
        activeBranch: state.activeBranch,
      }),
      migrate: () => ({ activeBranch: null }),
    },
  ),
)

// ── Notification Store ────────────────────────────────────────────────────────
interface NotificationState {
  notifications: Notification[]
  unreadCount: number
  setNotifications: (n: Notification[]) => void
  addNotification: (n: Notification) => void
  markRead: (id: string) => void
  markAllRead: () => void
}

export const useNotificationStore = create<NotificationState>()((set, get) => ({
  notifications: [],
  unreadCount: 0,
  setNotifications: (notifications) =>
    set({ notifications, unreadCount: notifications.filter((n) => !n.is_read).length }),
  addNotification: (n) =>
    set((s) => ({
      notifications: [n, ...s.notifications],
      unreadCount: s.unreadCount + (n.is_read ? 0 : 1),
    })),
  markRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      unreadCount: Math.max(0, s.unreadCount - 1),
    })),
  markAllRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, is_read: true })),
      unreadCount: 0,
    })),
}))

// ── Recently Viewed ───────────────────────────────────────────────────────────
interface RecentlyViewedState {
  items: MenuItem[]
  addItem: (item: MenuItem) => void
  clear: () => void
}

export const useRecentlyViewedStore = create<RecentlyViewedState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (item) =>
        set((s) => ({
          items: [item, ...s.items.filter((i) => i.id !== item.id)].slice(0, 10),
        })),
      clear: () => set({ items: [] }),
    }),
    { name: 'samoon-recently-viewed' },
  ),
)

// ── RBAC Store (P7.1) ─────────────────────────────────────────────────────────
/**
 * Tracks tenant-scoped role assignments for the current session.
 * Role assignments are per-tenant — a user may have different roles across tenants.
 *
 * Write path: call setTenantRoles(tenantId, roles) during auth initialization
 * or after the backend confirms a role assignment change.
 *
 * Read path: hooks read tenantRoles + current tenant ID from useTenantStore
 * to derive effective roles for permission checks.
 */
// ── P8.5: Extended RBAC store with overrides and branch scope ─────────────────

interface RbacStoreState {
  // Tenant-scoped role assignments
  //
  // P10.7 Phase F — TRANSITIONAL PERSISTED FIELD. `tenantRoles` is still
  // persisted to localStorage (see the `persist(..., { name: 'samoon-rbac' })`
  // call below — no `partialize` yet). This is a KNOWN, DOCUMENTED gap,
  // not an oversight: docs/P10.5.5_RBAC_REAL_MODE_SECURITY.md §3 and
  // docs/P10.6_RBAC_REAL_BACKEND_MIGRATION_PLAN.md §3 both cover why it
  // hasn't been removed yet — AuthBootstrapper's session-restore path
  // (src/providers/index.tsx) now ALSO hydrates this field from
  // authService.getMe() (P10.7 Phase A/D), which is the precondition
  // that makes removing localStorage persistence safe. Once real-mode
  // getMe()/login() reliably return `tenantRoles` from a trusted
  // backend (not just mock mode, which this phase already covers), a
  // future phase should add a `partialize` to the `persist()` config
  // below excluding this field — do NOT do that yet; mock-mode session
  // restore still depends on it until that precondition is fully met.
  tenantRoles: TenantRoleAssignment[]
  setTenantRoles: (tenantId: string, roles: Role[]) => void
  addRole: (tenantId: string, role: Role) => void
  removeRole: (tenantId: string, role: Role) => void
  clearRoles: () => void
  getRolesForTenant: (tenantId: string) => Role[]

  // P8.5: Per-user permission overrides (admin-managed)
  //
  // P10.7 Phase F — also a TRANSITIONAL PERSISTED FIELD, same rationale
  // as `tenantRoles` above. Unlike `tenantRoles`, no session-restore path
  // populates this from a backend yet — there is no backend endpoint for
  // overrides at all (docs/P10.6_RBAC_REAL_BACKEND_MIGRATION_PLAN.md §4
  // proposes one). Remove from persistence in the same future phase that
  // wires that endpoint in, not before.
  userOverrides: UserPermissionOverride[]
  setUserOverride: (userId: string, tenantId: string, allow: import('@/types/rbac').P7Permission[], deny: import('@/types/rbac').P7Permission[]) => void
  clearUserOverride: (userId: string, tenantId: string) => void
  getUserOverride: (userId: string, tenantId: string) => UserPermissionOverride | undefined

  // P8.6: Custom role templates (tenant-admin managed)
  customRoles: CustomRoleTemplate[]
  addCustomRole: (role: CustomRoleTemplate) => void
  updateCustomRole: (roleId: string, updates: Partial<Omit<CustomRoleTemplate, 'id'>>) => void
  deleteCustomRole: (roleId: string) => void
  getCustomRoles: (tenantId: string) => CustomRoleTemplate[]

  // P8.6: In-session RBAC audit trail
  rbacAuditLog: RbacAuditEvent[]
  addRbacAuditEvent: (event: RbacAuditEvent) => void
  getRbacAuditLog: (tenantId: string) => RbacAuditEvent[]
  clearRbacAuditLog: (tenantId: string) => void

  /**
   * Phase 2 (RBAC unification) — THE single source every permission check
   * reads from (usePermission()/useHasDashboardAccess()/AuthGuard). Holds
   * ONLY the active tenant's roles + already-resolved permissions — no
   * cross-tenant cache, no ownership data, no staff-assignment data.
   *
   * NEVER persisted (see `partialize` below) — always reconstructed via
   * normalizeTenantPermissions() (permission.service.ts) after login,
   * session restore, and every tenant switch. `null` means "no session
   * established yet for the current tenant" and must read as zero access,
   * never as "inherit whatever was there before."
   */
  currentTenantSession: CurrentTenantSession | null
  /**
   * Phase 9 — `branchAccess` is optional here for backward compatibility
   * with every existing 3-arg call site (real and test): when omitted, it
   * is computed from `roles` via the same `resolveBranchAccess()` helper
   * `normalizeTenantPermissions()` uses, so a session set without an
   * explicit branch scope still gets a safe, correct one — never an
   * accidental "all" and never left undefined. Callers that already have
   * a `branchAccess` value from `normalizeTenantPermissions()` should pass
   * it through explicitly rather than relying on this fallback.
   */
  setCurrentTenantSession: (tenantId: string, roles: Role[], permissions: Permission[], branchAccess?: BranchAccess) => void
  clearCurrentTenantSession: () => void

  /**
   * Phase Z.10 — does the current session's user have ANY tenant
   * membership at all, from the last resolved auth session
   * (login/register/verifyOTP/getMe), independent of whether a
   * subdomain/membership-based tenant lookup has actually succeeded.
   * Lets Console decide full workspace vs. onboarding without requiring
   * tenant resolution to succeed first — see
   * docs/CONSOLE_TENANT_DEPENDENCY_REDESIGN_AUDIT.md. Not the tenant
   * LIST (AdminTenantSwitcher sources that from `sessionMemberships`,
   * hydrated from GET /auth/me — see setSessionMemberships()) — purely the
   *
   * `null` means "not yet determined" (this session hasn't resolved
   * membership data yet — still loading). `false` means "confirmed: zero
   * tenant memberships" (the onboarding case). NEVER persisted (see
   * `partialize` below), same policy as `currentTenantSession` — always
   * reconstructed fresh from the session, never carried across a reload
   * or a different user's login on the same browser.
   */
  hasTenantMembership: boolean | null
  setHasTenantMembership: (value: boolean | null) => void

  /**
   * Phase Z.12 — the tenant membership list from the last resolved auth
   * session (GET /auth/me, login, register, verifyOTP). Console's
   * AdminTenantSwitcher reads this instead of tenantService.getMyTenants().
   * NEVER persisted — reconstructed on every session restore, same policy
   * as `currentTenantSession`.
   */
  sessionMemberships: import('@/types/rbac').TenantMembership[] | null
  /** Pointer half of GET /auth/me's `activeMembership` — active tenant/branch ids. */
  activeMembership: Pick<import('@/types/rbac').TenantMembership, 'tenantId' | 'branchId'> | null
  setSessionMemberships: (
    memberships: import('@/types/rbac').TenantMembership[] | null,
    activeMembership?: Pick<import('@/types/rbac').TenantMembership, 'tenantId' | 'branchId'> | null,
  ) => void

  _resetStore: () => void
}

export const useRbacStore = create<RbacStoreState>()(
  persist(
    (set, get) => ({
      tenantRoles: [],
      userOverrides: [],
      customRoles: [],
      rbacAuditLog: [],
      currentTenantSession: null,
      hasTenantMembership: null,
      sessionMemberships: null,
      activeMembership: null,

      setCurrentTenantSession: (tenantId, roles, permissions, branchAccess) =>
        set({
          currentTenantSession: {
            tenantId,
            roles: [...new Set(roles)],
            permissions: [...new Set(permissions)],
            branchAccess: resolveBranchAccess(branchAccess, roles),
          },
        }),
      clearCurrentTenantSession: () => set({ currentTenantSession: null }),
      setHasTenantMembership: (value) => set({ hasTenantMembership: value }),
      setSessionMemberships: (memberships, activeMembership = null) => {
        set({ sessionMemberships: memberships, activeMembership: activeMembership ?? null })
        if (memberships && activeMembership?.tenantId) {
          const membership = memberships.find((m) => m.tenantId === activeMembership.tenantId)
          if (membership?.tenantSlug) {
            setActiveTenantSlugForRequests(membership.tenantSlug, membership.tenantId)
          }
        }
      },

      setTenantRoles: (tenantId, roles) =>
        set((s) => {
          const filtered = s.tenantRoles.filter((t) => t.tenantId !== tenantId)
          return { tenantRoles: [...filtered, { tenantId, roles: [...new Set(roles)] }] }
        }),

      addRole: (tenantId, role) =>
        set((s) => {
          const existing = s.tenantRoles.find((t) => t.tenantId === tenantId)
          if (existing) {
            if (existing.roles.includes(role)) return s
            return {
              tenantRoles: s.tenantRoles.map((t) =>
                t.tenantId === tenantId ? { ...t, roles: [...t.roles, role] } : t,
              ),
            }
          }
          return { tenantRoles: [...s.tenantRoles, { tenantId, roles: [role] }] }
        }),

      removeRole: (tenantId, role) =>
        set((s) => ({
          tenantRoles: s.tenantRoles.map((t) =>
            t.tenantId === tenantId ? { ...t, roles: t.roles.filter((r) => r !== role) } : t,
          ),
        })),

      clearRoles: () => set({ tenantRoles: [] }),

      getRolesForTenant: (tenantId) => {
        return get().tenantRoles.find((t) => t.tenantId === tenantId)?.roles ?? []
      },

      // User overrides
      setUserOverride: (userId, tenantId, allow, deny) =>
        set((s) => {
          const filtered = s.userOverrides.filter(
            (o) => !(o.userId === userId && o.tenantId === tenantId),
          )
          return { userOverrides: [...filtered, { userId, tenantId, allow, deny }] }
        }),

      clearUserOverride: (userId, tenantId) =>
        set((s) => ({
          userOverrides: s.userOverrides.filter(
            (o) => !(o.userId === userId && o.tenantId === tenantId),
          ),
        })),

      getUserOverride: (userId, tenantId) =>
        get().userOverrides.find((o) => o.userId === userId && o.tenantId === tenantId),

      // P8.6: Custom role templates
      addCustomRole: (role) =>
        set((s) => ({
          customRoles: [...s.customRoles.filter((r) => r.id !== role.id), role],
        })),
      updateCustomRole: (roleId, updates) =>
        set((s) => ({
          customRoles: s.customRoles.map((r) =>
            r.id === roleId ? { ...r, ...updates, updated_at: new Date().toISOString() } : r,
          ),
        })),
      deleteCustomRole: (roleId) =>
        set((s) => ({ customRoles: s.customRoles.filter((r) => r.id !== roleId) })),
      getCustomRoles: (tenantId) =>
        get().customRoles.filter((r) => r.tenantId === tenantId),

      // P8.6: RBAC audit trail
      addRbacAuditEvent: (event) =>
        set((s) => ({ rbacAuditLog: [event, ...s.rbacAuditLog].slice(0, 500) })),
      getRbacAuditLog: (tenantId) =>
        get().rbacAuditLog.filter((e) => e.tenantId === tenantId),
      clearRbacAuditLog: (tenantId) =>
        set((s) => ({ rbacAuditLog: s.rbacAuditLog.filter((e) => e.tenantId !== tenantId) })),

      _resetStore: () => set({
        tenantRoles: [],
        userOverrides: [],
        customRoles: [],
        rbacAuditLog: [],
        currentTenantSession: null,
        hasTenantMembership: null,
        sessionMemberships: null,
        activeMembership: null,
      }),
    }),
    {
      name: 'samoon-rbac',
      // P10.7 Phase F — tenantRoles/userOverrides/customRoles/rbacAuditLog
      // deliberately remain fully persisted (unchanged, out of Phase 2
      // scope — see their field comments above for the documented
      // precondition for removing that).
      //
      // Phase 2 (RBAC unification) — `currentTenantSession` is the one
      // field explicitly EXCLUDED here. It is the active authorization
      // decision for this session; persisting it would let a stale,
      // unrevalidated permission set survive a reload or leak from one
      // tenant into another. It always starts `null` and is rebuilt via
      // normalizeTenantPermissions() after login/refresh/tenant switch.
      partialize: (state) => ({
        tenantRoles: state.tenantRoles,
        userOverrides: state.userOverrides,
        customRoles: state.customRoles,
        rbacAuditLog: state.rbacAuditLog,
      }),
    },
  ),
)

// ── Dine-In Store (P4.4) ──────────────────────────────────────────────────────
// Persists the active table number so it survives navigation from /table/[tableId]
// → /menu → /checkout without requiring the ?table= URL param to be carried through.
interface DineInState {
  tableNumber: number | null
  /** A floor plan table scanned from its QR code, and the branch it is in. */
  tableId: string | null
  tableCode: string | null
  tableBranchId: string | null
  setTableNumber: (n: number | null) => void
  setScannedTable: (table: { id: string; code: string; branchId: string }) => void
  clearTable: () => void
}

const NO_TABLE = { tableNumber: null, tableId: null, tableCode: null, tableBranchId: null }

export const useDineInStore = create<DineInState>()(
  persist(
    (set) => ({
      ...NO_TABLE,
      setTableNumber: (tableNumber) => set({ ...NO_TABLE, tableNumber }),
      setScannedTable: ({ id, code, branchId }) => set({
        tableId: id,
        tableCode: code,
        tableBranchId: branchId,
        // Screens that only know numbers still get one for a numeric code.
        tableNumber: /^\d+$/.test(code) ? Number(code) : null,
      }),
      clearTable: () => set(NO_TABLE),
    }),
    { name: DINE_IN_KEY },
  ),
)
