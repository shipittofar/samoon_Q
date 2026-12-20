import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import api from '@/services/axios.instance'
import {
  creditService,
  menuScanService,
  platformScanService,
  scanError,
  SCAN_CLOSED,
  SCAN_SOURCES,
  translationService,
} from '@/services/menu-scan.service'
import { langParam, publicMenuLanguage } from '@/lib/menu-language'
import { KNOWN_SCAN_ERRORS, scanUnits } from '@/components/menu/MenuScanButton'
import { CountrySelect } from '@/components/address/CountrySelect'
import { getAdminNav, ADMIN_SETTLEMENT_ROUTES } from '@/modules/registry'
import { ALL_PERMISSIONS } from '@/services/permission.service'
import { UPLOAD_POLICIES } from '@/lib/upload-validation'
import { UPLOAD_PURPOSE_CONTEXT } from '@/types/upload'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'

vi.mock('@/services/axios.instance', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8')
const keys = (o: object): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k]))

describe('menu scan service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('calls the branch import endpoints', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: {} })
    vi.mocked(api.post).mockResolvedValue({ data: {} })
    vi.mocked(api.patch).mockResolvedValue({ data: {} })
    const b = 'b1'
    await menuScanService.status(b)
    await menuScanService.quote(b, 3)
    await menuScanService.create(b, ['a1', 'a2'])
    await menuScanService.save(b, 's1', { categories: [], items: [] } as never, 4)
    await menuScanService.apply(b, 's1', 5, true)
    await menuScanService.discard(b, 's1')
    await menuScanService.retry(b, 's1')
    expect(api.get).toHaveBeenCalledWith('/menu/branches/b1/imports/status/')
    expect(api.get).toHaveBeenCalledWith('/menu/branches/b1/imports/quote/', { params: { pages: 3, source: 'photos' } })
    expect(api.post).toHaveBeenCalledWith('/menu/branches/b1/imports/', { source: 'photos', pages: ['a1', 'a2'] })
    expect(api.patch).toHaveBeenCalledWith('/menu/branches/b1/imports/s1/', { draft: { categories: [], items: [] }, version: 4 })
    expect(api.post).toHaveBeenCalledWith('/menu/branches/b1/imports/s1/apply/', { version: 5, visible: true })
    expect(api.post).toHaveBeenCalledWith('/menu/branches/b1/imports/s1/discard/')
    expect(api.post).toHaveBeenCalledWith('/menu/branches/b1/imports/s1/retry/')
  })

  it('calls the credit and platform endpoints', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: {} })
    vi.mocked(api.post).mockResolvedValue({ data: {} })
    vi.mocked(api.delete).mockResolvedValue({ data: {} })
    await creditService.overview('t1')
    await platformScanService.providers()
    await platformScanService.deleteProvider('p1')
    expect(api.get).toHaveBeenCalledWith('/settlement/tenants/t1/credit/')
    expect(api.get).toHaveBeenCalledWith('/ai/admin/providers/')
    expect(api.delete).toHaveBeenCalledWith('/ai/admin/providers/p1/')
  })

  it('reads server errors in both DRF shapes', () => {
    expect(scanError({ response: { status: 402, data: { code: 'credit_too_low', detail: 'Low' } } })).toEqual({
      code: 'credit_too_low', detail: 'Low', problems: undefined, status: 402,
    })
    const e = scanError({ response: { status: 400, data: { code: ['draft_incomplete'], problems: [{ id: 'i1', problems: ['no_price'] }] } } })
    expect(e.code).toBe('draft_incomplete')
    expect(e.problems).toHaveLength(1)
    expect(scanError({ response: { status: 400, data: { pages: ['Already used'] } } }).detail).toBe('Already used')
    expect(scanError(new Error('net'))).toEqual({ code: '', detail: 'net', problems: undefined, status: undefined })
  })

  it('treats applied, failed and discarded as closed', () => {
    expect([...SCAN_CLOSED].sort()).toEqual(['applied', 'discarded', 'failed'])
  })
})

describe('menu sources', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sends each source in its own shape', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: {} })
    vi.mocked(api.post).mockResolvedValue({ data: { id: 's1' } })
    await menuScanService.quote('b1', 2, 'voice')
    expect(api.get).toHaveBeenCalledWith('/menu/branches/b1/imports/quote/', { params: { pages: 2, source: 'voice' } })
    await menuScanService.create('b1', { source: 'text', text: 'Burger 250,000' })
    expect(api.post).toHaveBeenLastCalledWith('/menu/branches/b1/imports/', { source: 'text', text: 'Burger 250,000' })
    await menuScanService.create('b1', { source: 'link', url: 'cafe.example', ownPage: true })
    expect(api.post).toHaveBeenLastCalledWith('/menu/branches/b1/imports/', { source: 'link', url: 'cafe.example', ownPage: true })
    await menuScanService.create('b1', { source: 'voice', file: 'a1', seconds: 70 })
    expect(api.post).toHaveBeenLastCalledWith('/menu/branches/b1/imports/', { source: 'voice', file: 'a1', seconds: 70 })
  })

  it('counts billed units like the server', () => {
    const none = { photos: 0, file: false, seconds: 0, text: '', url: '' }
    expect(scanUnits('photos', { ...none, photos: 3 })).toBe(3)
    expect(scanUnits('voice', { ...none, file: true, seconds: 61 })).toBe(2)
    expect(scanUnits('voice', { ...none, file: true, seconds: 60 })).toBe(1)
    expect(scanUnits('excel', { ...none, file: true })).toBe(1)
    expect(scanUnits('text', { ...none, text: 'short' })).toBe(0)
    expect(scanUnits('text', { ...none, text: 'Burger 250,000' })).toBe(1)
    expect(scanUnits('link', { ...none, url: 'cafe.example' })).toBe(1)
    expect(scanUnits('pdf', { ...none, file: true })).toBe(0) // the server counts the pages
  })

  it('shows field errors and codes from the new sources', () => {
    expect(scanError({ response: { status: 400, data: { file: ['Not a PDF.'], code: 'bad_file' } } })).toMatchObject({
      code: 'bad_file', detail: 'Not a PDF.',
    })
  })

  it('has every source, error and failure text in every locale', () => {
    for (const l of [en, fa, ar]) {
      const m = l.menuScan as Record<string, unknown> & { sources: Record<string, string>; errors: Record<string, string>; failure: Record<string, string> }
      for (const source of SCAN_SOURCES) expect(m.sources[source], source).toBeTruthy()
      for (const code of KNOWN_SCAN_ERRORS) expect(m.errors[code], code).toBeTruthy()
      for (const code of ['bad_file', 'link_failed', 'link_login', 'link_empty', 'link_blocked', 'too_long_audio', 'audio_longer', 'no_price']) {
        expect(m.failure[code], code).toBeTruthy()
      }
    }
  })

  it('keeps menu files private, branch-scoped and limited to PDF, Excel and audio', () => {
    expect(UPLOAD_POLICIES.menu_source.allowedMimeTypes).toContain('application/pdf')
    expect(UPLOAD_POLICIES.menu_source.allowedMimeTypes).toContain('audio/webm')
    expect(UPLOAD_POLICIES.menu_source.allowedMimeTypes.some((m) => m.startsWith('image/'))).toBe(false)
    expect(UPLOAD_PURPOSE_CONTEXT.menu_source).toEqual(expect.objectContaining({ tenantId: 'required', branchId: 'required' }))
  })
})

describe('menu translations', () => {
  beforeEach(() => vi.clearAllMocks())

  it('asks for a language only on storefront pages', () => {
    expect(publicMenuLanguage('/menu', 'fa')).toBe('fa')
    expect(publicMenuLanguage('/cafe-x/main', 'en-US')).toBe('en')
    expect(publicMenuLanguage('/menu', 'de')).toBe('')
    expect(publicMenuLanguage('/console/menu', 'en')).toBe('')
    expect(publicMenuLanguage('/console', 'en')).toBe('')
    expect(publicMenuLanguage('/dashboard/orders', 'ar')).toBe('')
    expect(langParam('')).toEqual({})
    expect(langParam('ar')).toEqual({ lang: 'ar' })
  })

  it('sends lang with public menu reads, and none without it', async () => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    const http = (await import('@/services/axios.instance')).default
    const { menuService } = await import('@/services/menu.service')
    vi.mocked(http.get).mockResolvedValue({ data: { count: 0, next: null, previous: null, results: [] } })
    await menuService.getItems('b1', undefined, 'en')
    expect(vi.mocked(http.get).mock.calls[0]?.[1]).toEqual({ params: { lang: 'en' } })
    await menuService.getItems('b1')
    expect(vi.mocked(http.get).mock.calls[1]?.[1]).toEqual({ params: {} })
    await menuService.getFeatured('b1', 'ar')
    expect(vi.mocked(http.get).mock.calls[2]?.[1]).toEqual({ params: { branch_id: 'b1', lang: 'ar' } })
    vi.unstubAllEnvs()
  })

  it('calls the translation endpoints', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: {} })
    vi.mocked(api.post).mockResolvedValue({ data: {} })
    vi.mocked(api.put).mockResolvedValue({ data: { saved: 1 } })
    await translationService.table('b1', 'en')
    await translationService.save('b1', 'en', [{ kind: 'item', id: 'i1', name: 'Kebab', description: '' }])
    await translationService.quote('b1', 'en', true)
    await translationService.start('b1', 'en', false)
    await translationService.apply('b1', 'r1', [])
    await translationService.discard('b1', 'r1')
    expect(api.get).toHaveBeenCalledWith('/menu/branches/b1/translations/', { params: { language: 'en' } })
    expect(api.put).toHaveBeenCalledWith('/menu/branches/b1/translations/', {
      language: 'en', entries: [{ kind: 'item', id: 'i1', name: 'Kebab', description: '' }],
    })
    expect(api.get).toHaveBeenCalledWith('/menu/branches/b1/translations/runs/quote/', { params: { language: 'en', onlyMissing: 1 } })
    expect(api.post).toHaveBeenCalledWith('/menu/branches/b1/translations/runs/', { language: 'en', onlyMissing: false })
    expect(api.post).toHaveBeenCalledWith('/menu/branches/b1/translations/runs/r1/apply/', { entries: [] })
    expect(api.post).toHaveBeenCalledWith('/menu/branches/b1/translations/runs/r1/discard/')
  })

  it('names every menu language in every locale', () => {
    for (const l of [en, fa, ar]) {
      expect(Object.keys(l.menuScan.translations.languages).sort()).toEqual(['ar', 'en', 'fa'])
    }
  })
})

describe('menu scan wiring', () => {
  it('has the same menuScan strings in every language', () => {
    const base = keys(en.menuScan).sort()
    expect(keys(fa.menuScan).sort()).toEqual(base)
    expect(keys(ar.menuScan).sort()).toEqual(base)
    for (const l of [en, fa, ar]) {
      expect(l.console.billingNav).toBeTruthy()
      expect(l.superadmin.nav.menuScans).toBeTruthy()
      expect(l.superadmin.nav.ai).toBeTruthy()
    }
  })

  it('uses only strings that exist', () => {
    const files = [
      'components/menu/MenuScanButton.tsx',
      'app/console/menu/scan/[id]/page.tsx',
      'app/console/billing/page.tsx',
      'app/console/platform/ai/page.tsx',
      'app/console/platform/menu-scans/page.tsx',
      'app/console/menu/translations/page.tsx',
    ]
    const known = new Set(keys(en.menuScan).map((k) => `menuScan.${k}`))
    for (const f of files) {
      const text = src(f)
      for (const m of text.matchAll(/useTranslations\('([\w.]+)'\)/g)) {
        expect(known.has(m[1]) || Object.keys(en).includes(m[1]) || keys(en).some((k) => k.startsWith(`${m[1]}.`)), `${f}: ${m[1]}`).toBe(true)
      }
    }
  })

  it('shows the service credit page to people with billing access', () => {
    expect(ALL_PERMISSIONS).toContain('billing.manage')
    expect(ADMIN_SETTLEMENT_ROUTES).toContain('/console/billing')
    const item = getAdminNav().find((n) => n.href === '/console/billing')
    expect(item?.permissionKey).toBe('billing.manage')
  })

  it('keeps menu photos private and branch-scoped', () => {
    expect(UPLOAD_POLICIES.menu_scan.maxBytes).toBe(20 * 1024 * 1024)
    expect(UPLOAD_POLICIES.menu_scan.allowedMimeTypes).toContain('image/webp')
    expect(UPLOAD_PURPOSE_CONTEXT.menu_scan).toEqual(expect.objectContaining({ tenantId: 'required', branchId: 'required' }))
  })
})

describe('CountrySelect', () => {
  const wrap = (value: string, onChange = vi.fn()) => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CountrySelect id="c" value={value} onChange={onChange} />
      </NextIntlClientProvider>,
    )
    return onChange
  }

  it('saves the English country name, chosen from a searchable list', () => {
    const onChange = wrap('United Arab Emirates')
    expect(document.getElementById('c')!.textContent).toContain('United Arab Emirates')
    fireEvent.click(document.getElementById('c')!)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'turk' } })
    fireEvent.click(screen.getByRole('option', { name: /Türkiye|Turkey/ }))
    expect(onChange).toHaveBeenCalledWith('Turkey')
  })

  it('still shows an old free-text value', () => {
    wrap('ایران')
    expect(document.getElementById('c')!.textContent).toContain('ایران')
  })
})
