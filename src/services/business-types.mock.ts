/**
 * The business types and categories the backend seeds, for mock mode
 * (NEXT_PUBLIC_USE_MOCK) and tests. The real list comes from the API.
 */
import seed from './business-types.mock.json'
import type { BusinessTypeOption, ChosenCategory } from './business-types.service'

type Names = Record<string, string | undefined>
const nameIn = (names: Names, locale: string) => names[locale.slice(0, 2)] ?? names.fa ?? names.en ?? ''

export function mockBusinessTypes(locale: string): BusinessTypeOption[] {
  return seed.map((type) => ({
    slug: type.slug,
    name: nameIn(type.names, locale),
    icon: type.icon,
    categoryLabel: nameIn(type.labels, locale),
    active: true,
    categories: type.categories.map((c) => ({ id: c.id, slug: c.slug, name: nameIn(c.names, locale), active: true })),
  }))
}

/** Chosen categories by slug, as the API returns them. */
export function mockCategories(businessType: string, ...slugs: string[]): ChosenCategory[] {
  const type = mockBusinessTypes('en').find((t) => t.slug === businessType)
  return slugs.map((slug) => {
    const category = type?.categories.find((c) => c.slug === slug)
    if (!type || !category) throw new Error(`No mock category ${businessType}/${slug}`)
    return { id: category.id, slug, name: category.name, businessType, label: type.categoryLabel }
  })
}

/** Chosen categories by id. */
export function mockChosen(ids: readonly number[] | undefined): ChosenCategory[] {
  return seed.flatMap((type) =>
    type.categories.filter((c) => ids?.includes(c.id)).flatMap((c) => mockCategories(type.slug, c.slug)),
  )
}

/** What the demo businesses chose, by tenant id. */
export const MOCK_TENANT_CATEGORIES: Record<string, ChosenCategory[]> = {
  'tenant-samoon-01': mockCategories('restaurant', 'mediterranean', 'italian', 'contemporary'),
  'tenant-brew-cafe-01': mockCategories('cafe', 'specialty-coffee', 'bakery-cafe'),
  'tenant-oak-bar-01': mockCategories('bar', 'cocktail-bar', 'craft-beer-bar'),
  'tenant-central-fc-01': mockCategories('food_court', 'asian-food', 'middle-eastern-food', 'fast-food'),
  'tenant-road-bites-01': mockCategories('food_truck', 'burger', 'sandwich'),
  'tenant-wheels-brews-01': mockCategories('mobile_cafe', 'mobile-coffee', 'smoothies'),
  'tenant-glow-studio-01': mockCategories('beauty_salon', 'haircut-styling', 'manicure', 'bridal-beauty'),
  'tenant-mehr-clinic-01': mockCategories('clinic', 'general-medicine', 'dermatology'),
}
