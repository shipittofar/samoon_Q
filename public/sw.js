/**
 * Service Worker source template — Phase 4.8 (P4.8.2 / P4.8.3)
 *
 * This file is the BUILD INPUT. Do not edit public/sw.js directly.
 * Run `node scripts/build-sw.mjs` (or `npm run build`) to regenerate
 * public/sw.js with 1.0.0 replaced by the actual build version.
 *
 * Cache strategy:
 *   Static assets — cache-first with network fallback (offline resilience)
 *   API responses  — network-first with cache fallback (freshness by default)
 *   All caches include the build version so stale caches are pruned on activate.
 */

// ── Version ───────────────────────────────────────────────────────────────────
// 1.0.0 is replaced at build time by scripts/build-sw.mjs
const SW_VERSION = '1.0.0'

// ── Cache names (version-stamped so old caches are pruned on activate) ────────
const CACHE_NAME = 'samoon-cache-v1.0.0'
const API_CACHE  = 'samoon-api-v1.0.0'

const KNOWN_CACHES = [CACHE_NAME, API_CACHE]

const STATIC_ASSETS = ['/', '/menu', '/manifest.json', '/offline']

// ── Install ───────────────────────────────────────────────────────────────────

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((c) =>
      c.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Failed to pre-cache some assets:', err)
      }),
    ),
  )
  // Do NOT skip waiting here — update activation is controlled by the app
  // so users see the "New version available" banner before switching.
  // P4.8.4: The new SW waits until the user confirms the update.
})

// ── Activate ──────────────────────────────────────────────────────────────────

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          // P4.8.3: delete any cache whose name is NOT in KNOWN_CACHES for this version
          .filter((k) => !KNOWN_CACHES.includes(k))
          .map((k) => {
            console.log('[SW] Deleting stale cache:', k)
            return caches.delete(k)
          }),
      ),
    ),
  )
  self.clients.claim()
})

// ── Fetch ─────────────────────────────────────────────────────────────────────

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)

  // Only intercept GET requests; let mutations through to the network unchanged.
  if (e.request.method !== 'GET') return

  // API routes — network-first, cache fallback for offline reads.
  // Only same-origin /api/* (Next.js routes). Cross-origin backend calls
  // (NEXT_PUBLIC_API_BASE_URL) must bypass the SW — intercepting them causes
  // CORS/credential failures that surface as synthetic 503 responses.
  if (url.pathname.startsWith('/api/') && url.origin === self.location.origin) {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const clone = r.clone()
            caches.open(API_CACHE).then((cache) => cache.put(e.request, clone))
          }
          return r
        })
        .catch(async () => {
          const cached = await caches.match(e.request)
          if (cached) return cached
          return new Response(JSON.stringify({ error: 'Network unavailable' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          })
        }),
    )
    return
  }

  // Cross-origin GETs (static map tiles, CDNs, the API host) must not be
  // intercepted — caching them causes opaque failures and CORS issues.
  if (url.origin !== self.location.origin) return

  // Static assets — cache-first, network fallback.
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached
      return fetch(e.request).then((r) => {
        const clone = r.clone()
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone))
        return r
      })
    }),
  )
})

// ── Message ───────────────────────────────────────────────────────────────────

// P4.8.4: Allow the app to trigger skipWaiting via postMessage.
// This is called by the update banner's "Refresh" action.
self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

// ── Push Notifications ────────────────────────────────────────────────────────

// Firebase (FCM) sends data-only messages: {data: {title, body, url, type, id}}.
function readPush(e) {
  let json = {}
  try { json = e.data ? e.data.json() : {} } catch { json = { body: e.data ? e.data.text() : '' } }
  const d = json.data || json.notification || json
  return { title: d.title || 'Samoon', body: d.body || '', url: d.url || '', tag: d.id || undefined }
}

self.addEventListener('push', (e) => {
  const msg = readPush(e)
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // A visible tab already shows it live (websocket); no second alert.
      if (windows.some((w) => w.visibilityState === 'visible')) return undefined
      return self.registration.showNotification(msg.title, {
        body: msg.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-72.png',
        tag: msg.tag,
        data: msg.url ? { url: msg.url } : undefined,
      })
    }),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = e.notification.data?.url
  if (!url) return
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // Reuse an open tab of the site when there is one.
      const same = windows.find((w) => new URL(w.url).origin === new URL(url).origin)
      if (same) return same.navigate(url).then((w) => (w || same).focus())
      return self.clients.openWindow(url)
    }),
  )
})
