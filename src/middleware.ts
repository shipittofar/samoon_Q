import { NextRequest, NextResponse } from 'next/server'
import { lockedFeatureFor } from '@/config/locked-features'
import { JWT_ACCESS_KEY } from '@/constants'

/**
 * Protected route prefixes — any request matching these must carry a valid
 * auth cookie. Unauthenticated requests are redirected to /login with the
 * original destination preserved in `?redirect=` so the login page can
 * restore the user's intent after they authenticate.
 */
const PROTECTED_PREFIXES = ['/dashboard', '/console', '/platform-admin', '/business'] as const

/** Returns true when the pathname starts with any protected prefix. */
function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

/**
 * Resolves the tenant slug from the incoming request (P1B.3).
 *
 * Priority:
 *   1. Subdomain of the host (production): restaurant-a.example.com → 'restaurant-a'
 *      Skips 'www' — treat www.example.com as no-tenant (DEFAULT_TENANT).
 *   2. NEXT_PUBLIC_TENANT_SLUG env var (development / local override).
 *   3. Returns undefined — caller falls back to DEFAULT_TENANT.
 */
/** Subdomains that belong to the platform itself, never to a tenant. */
const RESERVED_SUBDOMAINS = new Set(['www', 'api', 'app', 'admin', 'cdn', 'static', 'media', 'ws'])

/** Same pattern the slug normalizers accept: lowercase letters, digits, hyphens. */
const TENANT_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

function isIpAddress(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':') || hostname.startsWith('[')
}

function resolveTenantSlug(request: NextRequest): string | undefined {
  const host = request.headers.get('host') ?? ''
  // Strip port for local dev (e.g. localhost:3000 → localhost)
  const hostname = host.split(':')[0].toLowerCase()
  const parts = hostname.split('.')

  // When the platform's root domain is configured, only a direct subdomain
  // of it is a tenant (restaurant-a.samoon.app → restaurant-a). This avoids
  // misreading multi-part public suffixes (samoon.co.uk → "samoon").
  const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN?.toLowerCase().replace(/^\./, '')

  // Subdomain present and not reserved (www, api, …) → use as slug.
  // IP hosts (77.221.156.197) have 4 dot-separated parts but no subdomain.
  if (parts.length >= 3 && !isIpAddress(hostname)) {
    const candidate = parts[0]
    const underRoot = !rootDomain || hostname === `${candidate}.${rootDomain}`
    if (underRoot && !RESERVED_SUBDOMAINS.has(candidate) && TENANT_SLUG_PATTERN.test(candidate)) {
      return candidate
    }
  }

  // Dev fallback: env var (set at build time, available in Edge runtime via process.env)
  const envSlug = process.env.NEXT_PUBLIC_TENANT_SLUG
  if (envSlug) return envSlug

  return undefined
}

/**
 * Lightweight JWT expiry check — Edge-runtime compatible (no Node.js crypto).
 * Full signature verification is delegated to the backend on every API
 * call; this is a fast heuristic gate only, meant to catch "obviously not
 * logged in" (no cookie at all) before rendering a protected route's
 * shell — never a security boundary.
 *
 * Root-cause fix (redirect-loop bug): this function used to return
 * `false` — "not logged in" — for anything it could not positively parse
 * as a 3-segment JWT with a numeric `exp` claim in seconds. That is wrong
 * for a PRESENT token: an opaque (non-JWT) access token, or a JWT whose
 * `exp` claim this parser doesn't recognize, is not proof the user is
 * logged out — it only proves this heuristic couldn't read it. Treating
 * "can't parse" the same as "invalid" caused a real, reproducible loop:
 * a genuinely valid access token that merely didn't match this parser's
 * assumptions got classified as invalid, middleware redirected to
 * `/login?redirect=...`. Previously it also deleted the cookie — but
 * `localStorage`'s copy of the same token was untouched, so the app's
 * own client-side auth state still read "authenticated" and kept sending
 * the user right back to the protected route, which middleware rejected
 * again on the now-cookie-less follow-up request. Every login attempt
 * reproduced the same bounce.
 *
 * Now: only a token this function can POSITIVELY PROVE is expired (a
 * well-formed JWT with a past numeric `exp`) is rejected here. A present
 * token this heuristic cannot parse is treated as possibly valid — the
 * backend's own 401 responses (handled by the axios interceptor +
 * AuthBootstrapper.clearSession(), src/providers/index.tsx) remain the
 * real authority and will still correctly log out a genuinely invalid
 * session the moment an actual API call is made.
 */
function isValidJWT(token: string): boolean {
  const parts = token.split('.')
  if (parts.length !== 3) return true
  try {
    // base64url → base64 → decode
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = JSON.parse(atob(padded)) as Record<string, unknown>
    const exp = payload['exp']
    if (typeof exp !== 'number') return true
    // exp is seconds; Date.now() is ms
    return exp * 1000 > Date.now()
  } catch {
    return true
  }
}

/**
 * Middleware — authentication (P3.1) + tenant resolution (P1B.3).
 *
 * Runs on the Edge runtime before every matched request.
 *
 * Tenant resolution: extracts slug from subdomain or env var, then injects
 * it as the X-Tenant-Slug request header so server components and API routes
 * can read it without re-parsing the host.
 *
 * Auth: reads the `access_token` cookie and redirects unauthenticated users
 * to /login for protected console/dashboard/platform-admin routes.
 * `/checkout` is intentionally public so guests can stay on the order page
 * and authenticate in-place via AuthModal.
 */
export function middleware(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl

  // ── Tenant resolution (P1B.3) ──────────────────────────────────────────────
  const slug = resolveTenantSlug(request)
  const requestHeaders = new Headers(request.headers)
  // Never trust a client-supplied tenant header: the root layout reflects it
  // into <meta name="x-tenant-slug">, which the browser then sends to the API.
  requestHeaders.delete('x-tenant-slug')
  if (slug) {
    requestHeaders.set('x-tenant-slug', slug)
  }

  // ── Parked features (src/config/locked-features.ts) ──────────────────────
  // Console pages show the "coming later" notice; public pages are not found.
  const locked = lockedFeatureFor(pathname)
  if (locked) {
    const target = request.nextUrl.clone()
    target.pathname = pathname.startsWith('/console') ? '/console/locked' : '/_locked-feature'
    target.search = pathname.startsWith('/console') ? `?feature=${locked}` : ''
    return NextResponse.rewrite(target, { request: { headers: requestHeaders } })
  }

  // ── Auth guard (P3.1) ──────────────────────────────────────────────────────
  if (!isProtectedRoute(pathname)) {
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const token = request.cookies.get(JWT_ACCESS_KEY)?.value

  if (token && isValidJWT(token)) {
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const loginUrl = new URL('/login', request.url)
  // Preserve query params (orderType, table, etc.) so checkout state survives auth.
  const returnPath = request.nextUrl.search
    ? `${pathname}${request.nextUrl.search}`
    : pathname
  loginUrl.searchParams.set('redirect', returnPath)
  // Do not delete the access_token cookie here. Middleware cannot clear
  // localStorage; deleting only the cookie leaves Tab A "logged in" (client)
  // while Tab B's next document request looks logged out. Login / getMe 401 /
  // clearTokens() remain the places that tear down both stores together.
  return NextResponse.redirect(loginUrl)
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/checkout/:path*',
    '/console/:path*',
    // Also run on public routes so tenant header is injected for all page loads
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
