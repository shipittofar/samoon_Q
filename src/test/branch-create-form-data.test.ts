/**
 * JSON contract for Branch create/update list fields.
 *
 * Category ids and amenities must remain arrays, never JSON-stringified scalars.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mockCategories } from '@/services/business-types.mock'
import * as fs from 'fs'
import * as path from 'path'
import {
  branchFormToCreateRequest,
  branchFormToWriteRequest,
  EMPTY_BRANCH_FORM,
  type BranchCreateRequest,
} from '@/types/branch-form'

process.env.NEXT_PUBLIC_USE_MOCK = 'true'

const ROOT = path.resolve(__dirname, '../..')
const branchFormSrc = fs.readFileSync(path.join(ROOT, 'src/types/branch-form.ts'), 'utf8')

function createPayload(
  overrides: Partial<typeof EMPTY_BRANCH_FORM> = {},
): BranchCreateRequest {
  return branchFormToCreateRequest({
    ...EMPTY_BRANCH_FORM,
    name: 'Downtown',
    address: '1 Main',
    city: 'NYC',
    country: 'US',
    ...overrides,
  })
}

const ITALIAN_AND_MEDITERRANEAN = mockCategories('restaurant', 'italian', 'mediterranean').map((c) => c.id)

describe('branch create JSON — categories / amenities', () => {
  it('sends the chosen category ids as an array', () => {
    const payload = createPayload({ categoryIds: ITALIAN_AND_MEDITERRANEAN, amenities: [] })
    expect(payload.category_ids).toEqual(ITALIAN_AND_MEDITERRANEAN)
  })

  it('keeps amenities as a string array', () => {
    const payload = createPayload({ categoryIds: [], amenities: ['WiFi', 'Parking'] })
    expect(payload.amenities).toEqual(['WiFi', 'Parking'])
  })

  it('does not JSON.stringify categories or amenities in the form mapper', () => {
    expect(branchFormSrc).not.toMatch(/JSON\.stringify\(\s*payload\.category_ids/)
    expect(branchFormSrc).not.toMatch(/JSON\.stringify\(\s*form\.categoryIds/)
  })
})

describe('branch write request images', () => {
  it('does not put File objects on create/update JSON', () => {
    const logo = new File([new Uint8Array(8)], 'logo.jpg', { type: 'image/jpeg' })
    const payload = branchFormToCreateRequest({
      ...EMPTY_BRANCH_FORM,
      name: 'Downtown',
      address: '1 Main',
      city: 'NYC',
      country: 'US',
      image: { file: logo, existingUrl: '', cleared: false },
    })
    expect(payload.image_asset_id).toBeUndefined()
    expect(branchFormToWriteRequest({
      ...EMPTY_BRANCH_FORM,
      name: 'Downtown',
      image: { file: null, existingUrl: 'https://cdn.example/a.jpg', cleared: true },
    }).image_asset_id).toBeNull()
  })

  it('omits slug and keeps flattened checkout on create', () => {
    const create = createPayload({ website: 'https://example.com', latitude: 40.7, longitude: -74 })
    expect(create).not.toHaveProperty('slug')
    expect(create.pickupEnabled).toBe(true)
    expect(create.location.latitude).toBe(40.7)
  })
})

describe('consoleCreateBranch mock persistence of list fields', () => {
  beforeEach(async () => {
    const { branchManagementService } = await import('@/services/branch.service')
    branchManagementService._resetMockStore()
  })

  afterEach(() => {
    vi.resetModules()
  })

  it('persists the categories a branch chose itself on the created branch', async () => {
    const { branchManagementService } = await import('@/services/branch.service')
    const created = await branchManagementService.consoleCreateBranch(
      'tenant-samoon-01',
      createPayload({ name: 'Category Branch', categoryIds: ITALIAN_AND_MEDITERRANEAN.slice(0, 1), amenities: [] }),
    )
    expect(created.categories?.map((c) => c.name)).toEqual(['Italian'])
    const stored = await branchManagementService.getBranch(created.id, 'tenant-samoon-01')
    expect(stored.ownCategoryIds).toEqual(ITALIAN_AND_MEDITERRANEAN.slice(0, 1))
  })

  it('persists an amenities list on the created branch', async () => {
    const { branchManagementService } = await import('@/services/branch.service')
    const created = await branchManagementService.consoleCreateBranch(
      'tenant-samoon-01',
      createPayload({ name: 'Amenity Branch', categoryIds: [], amenities: ['WiFi'] }),
    )
    expect(created.amenities).toEqual(['WiFi'])
  })

  it('persists both lists together', async () => {
    const { branchManagementService } = await import('@/services/branch.service')
    const created = await branchManagementService.consoleCreateBranch(
      'tenant-samoon-01',
      createPayload({
        name: 'Catalog Branch',
        categoryIds: ITALIAN_AND_MEDITERRANEAN,
        amenities: ['WiFi', 'Parking'],
      }),
    )
    expect(created.ownCategoryIds).toEqual(ITALIAN_AND_MEDITERRANEAN)
    expect(created.amenities).toEqual(['WiFi', 'Parking'])
  })

  it('persists empty lists when provided', async () => {
    const { branchManagementService } = await import('@/services/branch.service')
    const created = await branchManagementService.consoleCreateBranch(
      'tenant-samoon-01',
      createPayload({ name: 'Empty Catalog Branch', categoryIds: [], amenities: [] }),
    )
    expect(created.ownCategoryIds).toEqual([])
    // With none of its own it shows the business's.
    expect(created.categories?.length).toBeGreaterThan(0)
    expect(created.amenities).toEqual([])
  })
})
