/**
 * Deployment guarantees for HTTPS / secure cookies / CSRF (see deploy/verify.sh).
 * These are text checks of the shipped config so a future edit cannot quietly
 * drop a header or the post-deploy verification.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(__dirname, '..', '..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf8').replace(/\r\n/g, '\n')

function locationBlock(conf: string, location: string): string {
  const start = conf.indexOf(`${location} {`)
  expect(start, `${location} exists`).toBeGreaterThan(-1)
  return conf.slice(start, conf.indexOf('\n        }', start))
}

describe('nginx forwards the real scheme to Django', () => {
  const conf = read('nginx.conf')

  for (const loc of ['location /api/', 'location = /admin/login/', 'location /admin/', 'location /qr/', 'location /ws/']) {
    it(`${loc} sets X-Forwarded-Proto $scheme exactly once and passes Host`, () => {
      const block = locationBlock(conf, loc)
      expect(block.match(/proxy_set_header X-Forwarded-Proto \$scheme;/g)).toHaveLength(1)
      expect(block).toContain('proxy_set_header Host $host;')
      expect(block).toContain('proxy_pass http://django;')
      // add_header here would drop the server-level HSTS / security headers.
      expect(block).not.toContain('add_header')
      // Admin and API responses are never cached by nginx.
      expect(block).not.toContain('proxy_cache ')
    })
  }

  it('printed QR codes go to Django with the trailing slash its route needs', () => {
    expect(locationBlock(conf, 'location /qr/')).toContain('rewrite ^(/qr/[^/]+)$ $1/ break;')
    expect(read('deploy/verify.sh')).toContain('/qr/samoon-verify')
  })

  it('plain HTTP only answers ACME challenges and redirects everything else', () => {
    const http = conf.slice(conf.indexOf('listen 80;'), conf.indexOf('listen 443 ssl;'))
    expect(http).toContain('return 301 https://$host$request_uri;')
    expect(http).not.toContain('proxy_pass')
  })
})

describe('install and update apply and verify the security settings', () => {
  it('backend-up.sh writes the production security env on every run', () => {
    const s = read('deploy/backend-up.sh')
    expect(s).toContain('set_env DJANGO_DEBUG "False"')
    expect(s).toContain('set_env DJANGO_SECURE_COOKIES "True"')
    expect(s).toContain('set_env DJANGO_TRUST_PROXY_HTTPS "True"')
    expect(s).toContain('set_env CSRF_TRUSTED_ORIGINS "${ORIGIN}"')
    expect(s).toContain('set_env DJANGO_ALLOWED_HOSTS "${ADDR},')
    // Hand edits on the server are backed up and set aside, not silently kept.
    expect(s).toContain('set_aside_local_changes "${BACKEND_DIR}" "Backend"')
  })

  it('install.sh and samoon update run deploy/verify.sh and fail when it fails', () => {
    expect(read('deploy/install.sh')).toMatch(/bash "\$\{INSTALL_DIR\}\/deploy\/verify\.sh" "\$\{ADDR\}"\s*\\?\s*\|\| die/)
    const samoon = read('deploy/samoon.sh')
    expect(samoon).toContain('cmd_verify || die')
    expect(samoon).toContain('verify)     shift || true; cmd_verify "$@" ;;')
    // A bad nginx.conf is tested before the live nginx is restarted.
    expect(samoon).toContain('--entrypoint nginx nginx -t')
  })

  it('verify.sh checks cookies and a real CSRF POST without printing secrets', () => {
    const v = read('deploy/verify.sh')
    for (const check of ['samoon_check', '; *secure', 'samesite=lax', 'CSRF verification failed', 'invalid.invalid', 'X-Forwarded-Proto']) {
      expect(v).toContain(check)
    }
    // Only the token length is ever printed, never the token or cookie value.
    expect(v).not.toMatch(/echo[^\n]*\$token\b(?!})/)
    expect(v).toContain('length ${#token}')
  })
})

describe('two backend instances behind nginx', () => {
  it('nginx finds both by their shared name and follows address changes', () => {
    const conf = read('nginx.conf')
    const upstream = conf.slice(conf.indexOf('upstream django {'), conf.indexOf('}', conf.indexOf('upstream django {')))
    expect(upstream).toContain('server samoon-api:8000 resolve')
    // "resolve" needs shared memory and a resolver; keepalive must follow the balancing method.
    expect(upstream).toContain('zone django ')
    expect(conf).toContain('resolver 127.0.0.11')
    expect(upstream.indexOf('least_conn;')).toBeLessThan(upstream.indexOf('keepalive '))
    // Re-sending a POST could place an order twice.
    expect(conf).not.toMatch(/proxy_next_upstream[^;]*non_idempotent/)
    // Older nginx images refuse "resolve" and would not start.
    expect(read('docker-compose.yml')).toContain('image: nginx:1.28-alpine')
  })

  it('install, update and restore all go through the one-at-a-time rollout', () => {
    expect(read('deploy/backend-up.sh')).toContain('/backend-rollout.sh"')
    const samoon = read('deploy/samoon.sh')
    expect(samoon).toContain('backend_rollout || die')
    expect(samoon).toContain('backend_rollout --no-build || die')
    expect(samoon).toContain('backend_compose stop web web2 celery')
  })

  it('migrates before replacing any instance', () => {
    const s = read('deploy/backend-rollout.sh')
    expect(s.indexOf('run --rm --no-deps -T migrate')).toBeLessThan(s.indexOf('for svc in "${WEBS[@]}"; do\n  say "Backend: replacing'))
    expect(s).toContain('WEBS=(web2 web)')
  })
})
