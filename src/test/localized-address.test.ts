import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicBranchFromDiscover } from '@/lib/public-branches'
import { mapDiscoverBranchToPublicBranchInfo } from '@/lib/discover-adapter'
import { fullAddress } from '@/lib/full-address'
import { buildBranchMetadata } from '@/utils/public-context'
import type { DiscoverBranch } from '@/types/discover'

const SHOWN = 'تهران، ونک، خیابان ولیعصر، پلاک ۱۲'
const location = { address: 'Valiasr St, No. 12', displayAddress: SHOWN, city: 'تهران', country: 'Iran' }
const discoverBranch = { id: 'b', slug: 'b', name: 'B', openNow: true, location } as DiscoverBranch

describe('branch addresses in the page language', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('public pages show the address written for the page language, city said once', () => {
    for (const map of [publicBranchFromDiscover, mapDiscoverBranchToPublicBranchInfo]) {
      const branch = map(discoverBranch)
      expect(fullAddress(branch.address, branch.city)).toBe(SHOWN)
    }
  })

  it('an older backend without displayAddress still shows the own text', () => {
    const { displayAddress: _unused, ...old } = location
    expect(publicBranchFromDiscover({ ...discoverBranch, location: old }).address).toBe('Valiasr St, No. 12')
  })

  it('meta text carries no isolate marks', () => {
    const { description } = buildBranchMetadata({
      branchName: 'B', tenantName: 'T', tenantSlug: 't', branchSlug: 'b',
      branchAddress: 'تهران، \u2068Valiasr St\u2069', branchCity: 'تهران',
    } as Parameters<typeof buildBranchMetadata>[0])
    expect(description).not.toMatch(/[\u2066-\u2069]/)
  })

  it('the catalog is cached per language', async () => {
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    vi.resetModules()
    const { default: api } = await import('@/services/axios.instance')
    const { tenantService } = await import('@/services/tenant.service')
    const get = vi.spyOn(api, 'get').mockImplementation(async (_url, config) => ({
      data: { results: [{ id: '1', slug: 'x', name: String(config?.headers?.['Accept-Language']) }] },
    }))
    expect((await tenantService.getTenantBySlug('x', 'en')).name).toBe('en')
    expect((await tenantService.getTenantBySlug('x', 'fa')).name).toBe('fa')
    expect((await tenantService.getTenantBySlug('x', 'en')).name).toBe('en')
    expect(get).toHaveBeenCalledTimes(2)
  })
})
