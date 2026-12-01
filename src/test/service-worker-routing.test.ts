/**
 * Runs the generated public/sw.js against fake browser APIs and checks which
 * requests it answers. The regression this guards: an earlier worker served
 * /admin/login/ from its cache for ever, so the page's CSRF token stopped
 * matching the cookie and every admin sign-in failed with a CSRF 403.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'

const SW = readFileSync(resolve(__dirname, '..', '..', 'public', 'sw.js'), 'utf8')
const ORIGIN = 'https://shop.example.com'

type Listener = (e: unknown) => void

function loadWorker() {
  const listeners: Record<string, Listener[]> = {}
  const store = new Map<string, Map<string, unknown>>()
  const network: string[] = []
  const caches = {
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, new Map())
      const c = store.get(name)!
      return {
        addAll: async (urls: string[]) => urls.forEach((u) => c.set(u, { cached: u })),
        put: async (req: { url: string }, res: unknown) => { c.set(req.url, res) },
      }
    },
    match: async (req: string | { url: string }) => {
      const key = typeof req === 'string' ? req : req.url
      for (const c of store.values()) {
        for (const [k, v] of c) if (k === key || k === new URL(key, ORIGIN).pathname) return v
      }
      return undefined
    },
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
  }
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: Listener) => { (listeners[type] ||= []).push(fn) },
    skipWaiting: () => { (self as { skipped?: boolean }).skipped = true },
    clients: { claim: async () => undefined, matchAll: async () => [] },
    registration: { showNotification: async () => undefined },
  }
  const fetchImpl = async (req: { url: string }) => {
    network.push(new URL(req.url).pathname)
    return { ok: true, headers: { get: () => null }, clone() { return this } }
  }
  vm.runInNewContext(SW, { self, caches, fetch: fetchImpl, URL, Response: { error: () => ({ error: true }) }, console })

  function dispatchFetch(path: string, init: { method?: string; mode?: string; origin?: string } = {}) {
    let responded: Promise<unknown> | null = null
    const event = {
      request: { url: (init.origin ?? ORIGIN) + path, method: init.method ?? 'GET', mode: init.mode ?? 'no-cors' },
      respondWith: (p: Promise<unknown>) => { responded = p },
    }
    listeners.fetch.forEach((fn) => fn(event))
    return responded as Promise<unknown> | null
  }
  return { listeners, store, network, self, dispatchFetch }
}

describe('service worker routing', () => {
  let w: ReturnType<typeof loadWorker>
  beforeEach(() => { w = loadWorker() })

  it('never answers Django routes: the browser goes straight to the server', () => {
    for (const path of ['/admin/login/?next=/admin/', '/admin/', '/admin', '/api/orders/', '/static/admin/css/base.css', '/media/x.png', '/ws/notifications/']) {
      expect(w.dispatchFetch(path, { mode: 'navigate' }), path).toBeNull()
      expect(w.dispatchFetch(path), path).toBeNull()
    }
  })

  it('never answers POSTs or other origins', () => {
    expect(w.dispatchFetch('/admin/login/', { method: 'POST', mode: 'navigate' })).toBeNull()
    expect(w.dispatchFetch('/', { method: 'POST' })).toBeNull()
    expect(w.dispatchFetch('/tile.png', { origin: 'https://tiles.example.org' })).toBeNull()
  })

  it('pages always come from the network and are never stored', async () => {
    const res = w.dispatchFetch('/menu', { mode: 'navigate' })
    expect(res).not.toBeNull()
    await res
    await w.dispatchFetch('/menu', { mode: 'navigate' })
    expect(w.network.filter((p) => p === '/menu')).toHaveLength(2)
    const stored = [...w.store.values()].flatMap((c) => [...c.keys()])
    expect(stored.some((k) => k.endsWith('/menu'))).toBe(false)
  })

  it('fingerprinted static files are cached and served from the cache', async () => {
    await w.dispatchFetch('/_next/static/chunks/app.123.js')
    await new Promise((r) => setTimeout(r, 0))
    await w.dispatchFetch('/_next/static/chunks/app.123.js')
    expect(w.network.filter((p) => p === '/_next/static/chunks/app.123.js')).toHaveLength(1)
  })

  it('takes over at once and deletes caches left by an older worker', async () => {
    let installWait: Promise<unknown> = Promise.resolve()
    w.listeners.install.forEach((fn) => fn({ waitUntil: (p: Promise<unknown>) => { installWait = p } }))
    await installWait
    expect((w.self as { skipped?: boolean }).skipped).toBe(true)
    w.store.set('samoon-cache-v1.0.0', new Map([[`${ORIGIN}/admin/login/`, { stale: true }]]))
    let activateWait: Promise<unknown> = Promise.resolve()
    w.listeners.activate.forEach((fn) => fn({ waitUntil: (p: Promise<unknown>) => { activateWait = p } }))
    await activateWait
    expect(w.store.has('samoon-cache-v1.0.0')).toBe(false)
    expect([...w.store.keys()].every((k) => k.startsWith('samoon-static-v2-'))).toBe(true)
  })

  it('the source template and the generated worker agree', () => {
    const source = readFileSync(resolve(__dirname, '..', '..', 'scripts', 'sw-source.js'), 'utf8')
    expect(SW).toBe(source.replaceAll('__SW_VERSION__', SW.match(/const SW_VERSION = '([^']+)'/)![1]))
  })
})
