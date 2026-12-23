/**
 * One key per submission, so sending the same order, payment or refund twice
 * (a double tap, a retry after a timeout) is done once by the server.
 *
 * The key belongs to what is being sent: the same content within
 * `REUSE_FOR_MS` keeps its key even after leaving the page (checkout goes to a
 * failure page on errors); different content gets a new one. Call
 * `forgetIdempotencyKey` once the server has answered with success, so that
 * deliberately ordering the same thing again is a new order.
 */
const PREFIX = 'samoon-once:'
const REUSE_FOR_MS = 15 * 60 * 1000

const memory = new Map<string, string>()

function newKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Not a secure context (plain http on a local network): uniqueness is enough here.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

function read(scope: string): string | null {
  try {
    return window.sessionStorage.getItem(PREFIX + scope) ?? memory.get(scope) ?? null
  } catch {
    return memory.get(scope) ?? null
  }
}

function write(scope: string, value: string | null) {
  if (value === null) memory.delete(scope)
  else memory.set(scope, value)
  try {
    if (value === null) window.sessionStorage.removeItem(PREFIX + scope)
    else window.sessionStorage.setItem(PREFIX + scope, value)
  } catch {
    // Storage blocked: the in-memory copy still covers double taps.
  }
}

export function idempotencyKeyFor(scope: string, content: unknown, now = Date.now()): string {
  const signature = JSON.stringify(content)
  const stored = read(scope)
  if (stored) {
    try {
      const last = JSON.parse(stored) as { signature: string; key: string; at: number }
      if (last.signature === signature && now - last.at < REUSE_FOR_MS) return last.key
    } catch {
      // Unreadable: make a new one.
    }
  }
  const key = newKey()
  write(scope, JSON.stringify({ signature, key, at: now }))
  return key
}

export function forgetIdempotencyKey(scope: string): void {
  write(scope, null)
}
