/**
 * Service Worker source template.
 *
 * This file is the BUILD INPUT. Do not edit public/sw.js directly.
 * Run `node scripts/build-sw.mjs` (or `npm run build`) to regenerate
 * public/sw.js with __SW_VERSION__ replaced by the actual build version.
 *
 * What it does (and, as importantly, what it never does):
 *   - Pages (navigations): always from the network; the /offline page only
 *     when the network is down. Pages are never stored: they carry the
 *     signed-in user's data and, for Django pages, a CSRF token.
 *   - Fingerprinted static files (/_next/static, icons, fonts, images):
 *     cache-first, they never change under the same URL.
 *   - Never touched (the browser handles them as if there were no worker):
 *     Django — /admin/, /api/, /static/, /media/, /ws/ — and anything that is
 *     not a same-origin GET. An earlier worker served /admin/login/ from its
 *     cache forever, so the page's CSRF token no longer matched the cookie and
 *     every admin sign-in failed with "CSRF token from POST incorrect".
 *   - Push notifications (Firebase data messages) and notification clicks.
 *
 * A new version takes over immediately (skipWaiting) and deletes every cache
 * an older version left behind, so a broken worker cannot linger.
 */

// __SW_VERSION__ is replaced at build time by scripts/build-sw.mjs
const SW_VERSION = '__SW_VERSION__'

// v2: new cache names so every cache of the old caching worker is removed.
const STATIC_CACHE = `samoon-static-v2-${SW_VERSION}`
const KNOWN_CACHES = [STATIC_CACHE]

const OFFLINE_URL = '/offline'
const PRECACHE = [OFFLINE_URL, '/manifest.json']

// Served by Django (or carry user data): the worker must stay out of the way.
const NEVER_INTERCEPT = ['/admin', '/api/', '/static/', '/media/', '/ws/', '/sw.js', '/firebase-messaging-sw.js']

const STATIC_FILE = /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|gif|webp|avif|svg|ico)$/i

function isNeverIntercepted(url) {
  return NEVER_INTERCEPT.some((prefix) => url.pathname === prefix.replace(/\/$/, '') || url.pathname.startsWith(prefix))
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.json' ||
    STATIC_FILE.test(url.pathname)
  )
}

// ── Install ───────────────────────────────────────────────────────────────────

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(STATIC_CACHE)
      .then((c) => c.addAll(PRECACHE))
      .catch((err) => console.warn('[SW] Failed to pre-cache:', err)),
  )
  // Take over at once: an older worker must never keep serving stale content.
  self.skipWaiting()
})

// ── Activate ──────────────────────────────────────────────────────────────────

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KNOWN_CACHES.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// ── Fetch ─────────────────────────────────────────────────────────────────────

self.addEventListener('fetch', (e) => {
  const request = e.request
  if (request.method !== 'GET') return // POSTs (admin sign-in, API writes) go straight to the network

  const url = new URL(request.url)
  // Cross-origin (map tiles, CDNs, the API host) and Django paths: hands off.
  if (url.origin !== self.location.origin) return
  if (isNeverIntercepted(url)) return

  // Pages: network only; the offline page when there is no network.
  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()),
    )
    return
  }

  // Fingerprinted static files: cache-first.
  if (isStaticAsset(url)) {
    e.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          const cacheable = response.ok && !/no-store/i.test(response.headers.get('Cache-Control') || '')
          if (cacheable) {
            const copy = response.clone()
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        })
      }),
    )
  }
  // Anything else: no respondWith — the browser fetches it normally.
})

// ── Message ───────────────────────────────────────────────────────────────────

// Kept for the app's update banner (a no-op now that new versions activate at once).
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
