/** Categories follow the business type: picker, creation form, edit form, page tags, superuser page. */
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderWithIntl } from '@/test/test-utils'
import { CategoryPicker } from '@/components/business/CategoryPicker'
import { CategoryTags } from '@/components/business/CategoryTags'
import { TenantCanonicalSettingsForm } from '@/components/admin/TenantCanonicalSettingsForm'
import NewTenantPage from '@/app/console/tenants/new/page'
import BusinessTypesPage from '@/app/console/platform/business-types/page'
import { mockBusinessTypes, mockCategories } from '@/services/business-types.mock'
import {
  businessTypesAdminService,
  businessTypesService,
  categoriesFor,
  groupCategories,
  type BusinessTypeRow,
} from '@/services/business-types.service'
import { tenantService } from '@/services/tenant.service'
import { useAuthStore } from '@/stores'
import type { Tenant } from '@/types'

const mocks = vi.hoisted(() => ({ provision: vi.fn(), classify: vi.fn() }))

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/platform-admin-access', async (original) => ({
  ...(await original<typeof import('@/lib/platform-admin-access')>()),
  isPlatformSuperuser: () => true,
}))
vi.mock('@/components/auth/PermissionGuard', () => ({ PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/hooks', async (original) => ({
  ...(await original<typeof import('@/hooks')>()),
  useProvisionTenant: () => ({ mutateAsync: mocks.provision }),
}))

const show = (ui: React.ReactElement) =>
  renderWithIntl(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>,
  )

const catalog = mockBusinessTypes('en')
const LABELS: [string, string][] = [
  ['restaurant', 'Cuisine'],
  ['cafe', 'Cafe Type'],
  ['bar', 'Bar Type'],
  ['food_truck', 'Food Type'],
  ['food_court', 'Food Categories'],
  ['mobile_cafe', 'Mobile Cafe Type'],
  ['gym', 'Fitness Type'],
  ['beauty_salon', 'Beauty Services'],
  ['clinic', 'Medical Specialty'],
]
const pickerButtons = () =>
  within(screen.getByTestId('category-picker')).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))

function Harness({ start = 'restaurant', initial = [] as number[] }) {
  const [type, setType] = useState(start)
  const [ids, setIds] = useState(initial)
  return (
    <>
      <select aria-label="type" value={type} onChange={(e) => setType(e.target.value)}>
        {catalog.map((t) => <option key={t.slug}>{t.slug}</option>)}
      </select>
      <CategoryPicker types={[type]} value={ids} onChange={setIds} />
      <output>{ids.join(',')}</output>
    </>
  )
}

describe('category picker', () => {
  it.each(LABELS)('%s: titled "%s", with only its own categories', (slug, label) => {
    show(<Harness start={slug} />)
    expect(screen.getByRole('group', { name: label })).toBeInTheDocument()
    const own = catalog.find((t) => t.slug === slug)!.categories.map((c) => c.name)
    expect(own.length).toBeGreaterThan(13)
    expect(pickerButtons().map((b) => b.textContent)).toEqual(own)
  })

  it('switching the type swaps the list at once and drops what no longer fits', async () => {
    show(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Italian' }))
    fireEvent.click(screen.getByRole('button', { name: 'Persian' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('type'), { target: { value: 'gym' } })
    expect(screen.getByRole('group', { name: 'Fitness Type' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Italian' })).toBeNull()
    await waitFor(() => expect(document.querySelector('output')!.textContent).toBe(''))
  })

  it('keeps picks that are still valid when a type is added or removed', () => {
    const [italian] = mockCategories('restaurant', 'italian')
    const [yoga] = mockCategories('gym', 'yoga')
    const ids = [italian!.id, yoga!.id]
    expect(categoriesFor(catalog, ['restaurant', 'gym'], ids)).toEqual(ids)
    expect(categoriesFor(catalog, ['gym'], ids)).toEqual([yoga!.id])
  })

  it('searches, and Enter does not send the form', () => {
    show(<Harness />)
    const box = screen.getByRole('searchbox', { name: 'Search in Cuisine' })
    fireEvent.change(box, { target: { value: 'ital' } })
    expect(pickerButtons().map((b) => b.textContent)).toEqual(['Italian'])
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(false)
    fireEvent.change(box, { target: { value: 'zzz' } })
    expect(screen.getByText(/Nothing found/)).toBeInTheDocument()
  })

  it('shows a turned-off category only to who already has it, and says when a type has none', async () => {
    const list = vi.spyOn(businessTypesService, 'list').mockResolvedValue([])
    const client = new QueryClient()
    client.setQueryData(['business-types', 'en'], [
      { slug: 'restaurant', name: 'Restaurant', icon: '', categoryLabel: 'Cuisine', active: true, categories: [{ id: 900, slug: 'old', name: 'Old style', active: false }] },
      { slug: 'spa', name: 'Spa', icon: '', categoryLabel: 'Spa Type', active: true, categories: [] },
    ])
    const ui = (types: string[], ids: number[]) => (
      <QueryClientProvider client={client}><CategoryPicker types={types} value={ids} onChange={() => {}} /></QueryClientProvider>
    )
    const first = renderWithIntl(ui(['restaurant'], [900]))
    expect(screen.getByRole('button', { name: /Old style/ })).toHaveAttribute('aria-pressed', 'true')
    first.unmount()
    renderWithIntl(ui(['spa'], []))
    expect(screen.getByText(/No categories have been added/)).toBeInTheDocument()
    list.mockRestore()
  })
})

describe('creating a business', () => {
  beforeEach(() => {
    mocks.provision.mockReset().mockResolvedValue({ success: false, errors: [] })
    useAuthStore.setState({ isLoading: false } as never)
  })

  it('offers all nine types; the section follows the choice and is sent', async () => {
    show(<NewTenantPage />)
    const types = screen.getByLabelText('Business type selection', { exact: false })
    expect(within(types).getAllByRole('button')).toHaveLength(9)
    fireEvent.click(screen.getByRole('button', { name: 'Italian' }))
    fireEvent.click(within(types).getByRole('button', { name: /^Gym/ }))
    expect(screen.getByRole('group', { name: 'Fitness Type' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Yoga' }))
    fireEvent.change(document.getElementById('tenant-name')!, { target: { value: 'Iron' } })
    fireEvent.change(document.getElementById('tenant-description')!, { target: { value: 'Gym' } })
    fireEvent.click(screen.getByTestId('wizard-next'))
    fireEvent.click(screen.getByTestId('wizard-next'))
    fireEvent.click(screen.getByTestId('wizard-next'))
    fireEvent.click(screen.getByTestId('wizard-next'))
    expect(screen.getByRole('list', { name: 'Fitness Type' })).toHaveTextContent('Yoga')
    fireEvent.click(screen.getByTestId('wizard-next'))
    fireEvent.click(screen.getByRole('button', { name: /provision/i }))
    await waitFor(() => expect(mocks.provision).toHaveBeenCalled())
    expect(mocks.provision.mock.calls[0]![0]).toMatchObject({
      businessType: 'gym',
      categoryIds: mockCategories('gym', 'yoga').map((c) => c.id),
    })
  })
})

describe('editing a business', () => {
  const tenant = {
    id: 't1', name: 'Samoon', slug: 'samoon', businessTypes: ['restaurant'], categories: mockCategories('restaurant', 'italian'),
    is_active: true, status: 'ACTIVE', created_at: '', settings: {},
  } as unknown as Tenant

  it('loads the saved categories, and a new type leaves no category behind', async () => {
    const classify = vi.spyOn(tenantService, 'classifyTenant').mockResolvedValue(tenant)
    const onSave = vi.fn()
    show(<TenantCanonicalSettingsForm tenant={tenant} onSave={onSave} isPending={false} />)
    expect(screen.getByRole('button', { name: 'Italian' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Clinic' }))
    fireEvent.click(screen.getByRole('button', { name: 'Restaurant' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dentistry' }))
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }))
    await waitFor(() => expect(classify).toHaveBeenCalled())
    expect(classify).toHaveBeenCalledWith('t1', {
      businessTypes: ['clinic'],
      categoryIds: mockCategories('clinic', 'dentistry').map((c) => c.id),
    })
    // Nothing else changed, so nothing else is written.
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('showing categories', () => {
  it('groups them under each type’s own title', () => {
    const chosen = [...mockCategories('restaurant', 'italian', 'persian'), ...mockCategories('bar', 'pub')]
    expect(groupCategories(chosen).map(([label, list]) => [label, list.length])).toEqual([['Cuisine', 2], ['Bar Type', 1]])
    show(<CategoryTags categories={chosen} />)
    expect(screen.getByRole('list', { name: 'Cuisine' })).toHaveTextContent('Italian')
    expect(screen.getByRole('list', { name: 'Bar Type' })).toHaveTextContent('Pub')
  })
})

describe('superuser page', () => {
  const category = (id: number, en: string, businesses = 0) => ({
    id, slug: en.toLowerCase(), names: { fa: en, en, ar: en }, missing: [], is_active: true, sort_order: id, usage: { businesses, branches: 0, requests: 0 },
  })
  const row = (over: Partial<BusinessTypeRow> = {}): BusinessTypeRow => ({
    id: 1, slug: 'gym', names: { fa: 'Gym', en: 'Gym', ar: 'Gym' }, category_labels: { fa: 'F', en: 'Fitness Type', ar: 'F' }, missing: [],
    icon: '', is_active: true, sort_order: 0, built_in: true, businesses: 2, categories: [category(1, 'Yoga', 2), category(2, 'Boxing')], ...over,
  })
  const open = async (rows = [row()]) => {
    vi.spyOn(businessTypesAdminService, 'list').mockResolvedValue(rows)
    show(<BusinessTypesPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Categories (2)' }))
  }

  it('a category in use is deleted only with a replacement', async () => {
    const remove = vi.spyOn(businessTypesAdminService, 'removeCategory').mockResolvedValue([row({ categories: [category(2, 'Boxing', 2)] })])
    await open()
    fireEvent.click(within(screen.getByTestId('category-yoga')).getByRole('button', { name: 'Delete' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled()
    fireEvent.change(dialog.getByLabelText('Replace with'), { target: { value: '2' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByTestId('category-yoga')).toBeNull())
    expect(remove).toHaveBeenCalledWith(1, 2)
  })

  it('turns off, reorders and adds; a built-in type cannot be deleted', async () => {
    const update = vi.spyOn(businessTypesAdminService, 'updateCategory').mockResolvedValue([row()])
    const reorder = vi.spyOn(businessTypesAdminService, 'reorderCategories').mockResolvedValue([row()])
    const add = vi.spyOn(businessTypesAdminService, 'addCategory').mockResolvedValue([row()])
    await open()
    const yoga = within(screen.getByTestId('category-yoga'))
    fireEvent.click(yoga.getByRole('checkbox'))
    await waitFor(() => expect(update).toHaveBeenCalledWith(1, { is_active: false }))
    await waitFor(() => expect(yoga.getByRole('button', { name: 'Move down' })).toBeEnabled())
    fireEvent.click(yoga.getByRole('button', { name: 'Move down' }))
    await waitFor(() => expect(reorder).toHaveBeenCalledWith(1, [2, 1]))
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
    expect(dialog.getByText('Write at least one name.')).toBeInTheDocument()
    fireEvent.change(dialog.getByLabelText('English'), { target: { value: 'Aqua gym' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(add).toHaveBeenCalledWith(1, { names: { fa: '', en: 'Aqua gym', ar: '' } }))
  })
})
