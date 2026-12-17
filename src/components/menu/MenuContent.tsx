'use client'

import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Header } from '@/components/layout/Header'
import { TenantHeader } from '@/components/layout/TenantHeader'
import { Footer } from '@/components/layout/Footer'
import { FoodCard } from '@/components/menu/FoodCard'
import { LazyFoodDetailModal } from '@/components/menu/LazyFoodDetailModal'
import { MenuTagLabel } from '@/components/menu/MenuTagBadge'
import { FoodCardSkeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { useCategories, useMenuItems, useAvailableMenuTags, useAvailableIngredients, useActiveBranchId } from '@/hooks'
import { useRecentlyViewedStore, useCartItemCount, useTenantStore } from '@/stores'
import { cn, debounce } from '@/utils'
import { useTranslations } from 'next-intl'
import { useCatalogTerms } from '@/hooks/verticals'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { MenuCategoryRail, type MenuRailCategory } from '@/components/menu/MenuCategoryRail'
import { useMenuScroll } from '@/components/menu/useMenuScroll'
import type { MenuItem } from '@/types'
import type { MenuFilters } from '@/services/menu.service'
import { DEFAULT_PAGE_SIZE } from '@/utils/pagination'
import { resolveMediaUrl } from '@/utils/media-url'
import {
  MENU_ALL_ANCHOR_ID,
  groupMenuItemsByCategory,
  menuCategorySectionId,
} from '@/lib/menu-category-sections'
import {
  SearchField,
  FilterSheet,
  FilterSection,
  FilterChip,
  ActiveFilterRow,
  EmptySearch,
  CollectionRail,
  CollectionRailCard,
  useRecentSearches,
  PRICE_LEVEL_SYMBOLS,
  bandsToPriceRange,
} from '@/components/search'
import type { ActiveFilter } from '@/components/search'

function MenuItemGrid({
  items,
  compact = false,
  highlightQuery = '',
  reduceMotion,
  onOpenDetail,
}: {
  items: MenuItem[]
  compact?: boolean
  highlightQuery?: string
  reduceMotion: boolean
  onOpenDetail: (item: MenuItem) => void
}) {
  return (
    <motion.div
      layout={!reduceMotion}
      className={cn(
        'grid gap-6',
        compact ? 'grid-cols-1 max-w-2xl' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
      )}
    >
      <AnimatePresence mode="popLayout">
        {items.map((item, i) => (
          <motion.div
            key={item.id}
            layout={!reduceMotion}
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ delay: reduceMotion ? 0 : Math.min(i * 0.04, 0.2) }}
          >
            <FoodCard
              item={item}
              compact={compact}
              highlightQuery={highlightQuery}
              onOpenDetail={onOpenDetail}
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </motion.div>
  )
}

function MenuSectionHeading({ id, name, count }: { id: string; name: string; count: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <h2 id={id} className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)]">
        {name}
      </h2>
      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
      <span className="text-xs text-[var(--fg-muted)]">{count}</span>
    </div>
  )
}

/** How many ingredients the filter offers before "show all". */
const INGREDIENTS_SHOWN = 12

function parseIngredientsFromUrl(raw: string | null): string[] {
  return (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean)
}

const BAR_BUTTON = cn(
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)]',
  'bg-[var(--card)] text-[var(--fg)] transition-colors hover:bg-[var(--card-hover)]',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
)

/** The unfiltered menu. One constant so the rail and the list share a cached request. */
const WHOLE_MENU: MenuFilters = { sort: 'popular', page: 1, page_size: DEFAULT_PAGE_SIZE }

interface MenuContentProps {
  /** Branch slug to scope the menu to. Falls back to the customer's active branch (useBranchStore) when omitted. */
  branchId?: string
}

function parseTagIdsFromUrl(raw: string | null): number[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0)
}

function parsePriceBands(raw: string | null): number[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => n >= 1 && n <= 3)
}

export function MenuContent({ branchId }: MenuContentProps = {}) {
  const t = useTranslations('menu')
  // Phase 1 — service verticals (salon, clinic) word the catalog as services.
  const { vertical, term } = useCatalogTerms()
  const isFood = vertical.family === 'food'
  const tCommon = useTranslations('common')
  const tSearch = useTranslations('searchUi')
  const reduceMotion = useReducedMotion()

  const SORT_OPTIONS = [
    { value: 'popular', label: t('sortOptions.popular') },
    { value: 'rating', label: t('sortOptions.rating') },
    { value: 'price_asc', label: t('sortOptions.priceAsc') },
    { value: 'price_desc', label: t('sortOptions.priceDesc') },
    { value: 'newest', label: t('sortOptions.newest') },
  ]

  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const categoryFromUrl = searchParams.get('category') || ''
  const qFromUrl = searchParams.get('q') || ''
  const selectedTagIds = useMemo(
    () => parseTagIdsFromUrl(searchParams.get('tags')),
    [searchParams],
  )
  const selectedIngredients = useMemo(
    () => parseIngredientsFromUrl(searchParams.get('ingredients')),
    [searchParams],
  )
  const priceBandsFromUrl = useMemo(
    () => parsePriceBands(searchParams.get('price')),
    [searchParams],
  )

  const [activeCategory, setActiveCategory] = useState(categoryFromUrl)
  const [search, setSearch] = useState(qFromUrl)
  const [debouncedSearch, setDebouncedSearch] = useState(qFromUrl)
  const [sort, setSort] = useState<MenuFilters['sort']>('popular')
  const [showFilters, setShowFilters] = useState(false)
  const [allIngredients, setAllIngredients] = useState(false)
  const [priceBands, setPriceBands] = useState<number[]>(priceBandsFromUrl)
  const [onlyAvailable, setOnlyAvailable] = useState(false)
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const recents = useRecentSearches('menu')
  const { items: recentlyViewed } = useRecentlyViewedStore()
  const cartCount = useCartItemCount()
  const hasTenant = useTenantStore((s) => !!s.tenant)
  const fallbackBranchId = useActiveBranchId()
  const scopedBranchId = branchId ?? fallbackBranchId

  const isSearching = debouncedSearch.trim().length > 0
  // A shared link with ?q= opens with its search visible.
  const searchVisible = searchOpen || search.length > 0

  const debouncedSetSearch = useCallback(
    debounce((v: string) => setDebouncedSearch(v), 350),
    [],
  )

  const handleSearch = (v: string) => {
    setSearch(v)
    debouncedSetSearch(v)
  }

  const { data: categories, isLoading: catsLoading, isError: categoriesError } = useCategories(branchId)
  const {
    data: availableTags,
    isLoading: tagsLoading,
    isError: tagsError,
  } = useAvailableMenuTags(branchId)
  const { data: availableIngredients } = useAvailableIngredients(branchId)

  const categoryFilterId = useMemo(() => {
    if (!activeCategory) return undefined
    const match = categories?.find(
      (c) => c.slug === activeCategory || c.id === activeCategory,
    )
    return match?.id
  }, [activeCategory, categories])

  const priceRange = bandsToPriceRange(priceBands)

  const browsingAll = !activeCategory && !debouncedSearch

  const filters: MenuFilters = {
    category: categoryFilterId,
    search: debouncedSearch || undefined,
    sort,
    min_price: priceRange.min,
    max_price: priceRange.max,
    available: onlyAvailable ? true : undefined,
    tags: selectedTagIds.length > 0 ? selectedTagIds : undefined,
    ingredients: selectedIngredients.length > 0 ? selectedIngredients : undefined,
    // All view only. Category tabs and search keep the previous unpaged request.
    // page_size is the documented list param; sections are built from this page.
    ...(browsingAll ? { page: 1, page_size: DEFAULT_PAGE_SIZE } : {}),
  }

  const { data, isLoading } = useMenuItems(branchId, filters)
  const items = data?.results || []
  // Pictures for the categories, whatever the list is filtered to right now.
  const { data: wholeMenu } = useMenuItems(branchId, WHOLE_MENU)

  const { sections, unmatched } = useMemo(
    () => groupMenuItemsByCategory(categoriesError ? undefined : categories, items),
    [categories, categoriesError, items],
  )
  const showCategorySections = browsingAll && !categoriesError && sections.length > 0 && !isLoading
  // Tapping a category scrolls to it only when every item is on the page;
  // on a longer menu a section may be cut short, so the tap filters instead.
  const jumpsToSections = showCategorySections && (data?.count ?? 0) <= items.length

  const sectionIds = useMemo(
    () => (showCategorySections ? sections.map((section) => section.id) : []),
    [showCategorySections, sections],
  )
  const { activeId: readingId, tucked, jumpTo } = useMenuScroll({
    sectionIds,
    toolbarRef,
    reduceMotion: !!reduceMotion,
  })

  const railCategories: MenuRailCategory[] = useMemo(() => {
    const withSection = new Set(sectionIds)
    const all = [...(categories ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    const shown = jumpsToSections ? all.filter((cat) => withSection.has(cat.id)) : all
    return [
      { id: '', name: t('allCategories') },
      ...shown.map((cat) => ({
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        image:
          resolveMediaUrl(cat.image) ||
          wholeMenu?.results.find((item) => item.category_id === cat.id && item.image)?.image,
      })),
    ]
  }, [categories, jumpsToSections, sectionIds, wholeMenu, t])

  const replaceParams = (mutate: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(searchParams.toString())
    const before = params.toString()
    mutate(params)
    const after = params.toString()
    if (after === before) return
    router.replace(after ? `${pathname}?${after}` : pathname, { scroll: false })
  }

  const syncTagsToUrl = (tagIds: number[]) => {
    replaceParams((params) => {
      if (tagIds.length > 0) params.set('tags', tagIds.join(','))
      else params.delete('tags')
    })
  }

  const syncIngredientsToUrl = (names: string[]) => {
    replaceParams((params) => {
      if (names.length > 0) params.set('ingredients', names.join(','))
      else params.delete('ingredients')
    })
  }

  const toggleIngredient = (name: string) =>
    syncIngredientsToUrl(
      selectedIngredients.includes(name)
        ? selectedIngredients.filter((n) => n !== name)
        : [...selectedIngredients, name],
    )

  const handleCategoryChange = (slug: string) => {
    setActiveCategory(slug)
    replaceParams((params) => {
      if (slug) params.set('category', slug)
      else params.delete('category')
    })
  }

  useEffect(() => {
    setActiveCategory(categoryFromUrl)
  }, [categoryFromUrl])

  useEffect(() => {
    if (qFromUrl !== debouncedSearch) {
      setSearch(qFromUrl)
      setDebouncedSearch(qFromUrl)
    }
    // Only follow URL → state when the URL itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qFromUrl])

  useEffect(() => {
    replaceParams((params) => {
      if (debouncedSearch) params.set('q', debouncedSearch)
      else params.delete('q')
      if (priceBands.length > 0) params.set('price', priceBands.join(','))
      else params.delete('price')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, priceBands])

  const selectCategory = (id: string) => {
    if (jumpsToSections) {
      jumpTo(id)
      return
    }
    handleCategoryChange(categories?.find((cat) => cat.id === id)?.slug ?? '')
    jumpTo('')
  }

  const openSearch = () => {
    // Focus inside the tap itself: iOS opens the keyboard only then.
    flushSync(() => setSearchOpen(true))
    searchInputRef.current?.focus()
  }

  const closeSearch = () => {
    flushSync(() => {
      setSearchOpen(false)
      setSearch('')
      setDebouncedSearch('')
    })
    searchButtonRef.current?.focus({ preventScroll: true })
  }

  const handleOpenDetail = (item: MenuItem) => {
    setSelectedItem(item)
    setModalOpen(true)
  }

  const toggleTag = (tagId: number) => {
    const next = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId]
    syncTagsToUrl(next)
  }

  const clearFilters = () => {
    setPriceBands([])
    setOnlyAvailable(false)
    setSort('popular')
    setSearch('')
    setDebouncedSearch('')
    setActiveCategory('')
    replaceParams((params) => {
      params.delete('category')
      params.delete('tags')
      params.delete('ingredients')
      params.delete('q')
      params.delete('price')
    })
  }

  const sortChanged = !!sort && sort !== 'popular'
  const filterCount =
    priceBands.length + selectedTagIds.length + selectedIngredients.length + (onlyAvailable ? 1 : 0) + (sortChanged ? 1 : 0)

  const showTagFilters = !!scopedBranchId && !tagsError && (tagsLoading || (availableTags?.length ?? 0) > 0)

  // The chosen ones stay in sight even when they are far down the list.
  const ingredientChoices = useMemo(() => {
    const names = (availableIngredients ?? []).map((i) => i.name)
    if (allIngredients) return names
    const first = names.slice(0, INGREDIENTS_SHOWN)
    return [...first, ...selectedIngredients.filter((n) => !first.includes(n))]
  }, [availableIngredients, allIngredients, selectedIngredients])

  const activeFilterChips: ActiveFilter[] = useMemo(() => {
    const chips: ActiveFilter[] = []
    if (onlyAvailable) chips.push({ id: 'available', label: t('availableOnly') })
    priceBands.forEach((b) => chips.push({ id: `price-${b}`, label: PRICE_LEVEL_SYMBOLS[b] ?? String(b) }))
    availableTags
      ?.filter((tag) => selectedTagIds.includes(tag.id))
      .forEach((tag) => chips.push({ id: `tag-${tag.id}`, label: tag.name }))
    selectedIngredients.forEach((name) => chips.push({ id: `ingredient-${name}`, label: name }))
    return chips
  }, [onlyAvailable, priceBands, availableTags, selectedTagIds, selectedIngredients, t])

  function removeActiveFilter(id: string) {
    if (id === 'available') {
      setOnlyAvailable(false)
      return
    }
    if (id.startsWith('price-')) {
      const n = Number(id.slice(6))
      setPriceBands((prev) => prev.filter((b) => b !== n))
      return
    }
    if (id.startsWith('ingredient-')) {
      toggleIngredient(id.slice('ingredient-'.length))
      return
    }
    if (id.startsWith('tag-')) {
      const n = Number(id.slice(4))
      syncTagsToUrl(selectedTagIds.filter((tid) => tid !== n))
    }
  }

  const resultLabel = isSearching
    ? t('resultsForQuery', { count: items.length, query: debouncedSearch })
    : t('itemsFound', { count: items.length })

  const narrowed = isSearching || filterCount > 0

  const showRecent = !isSearching && !activeCategory && recentlyViewed.length > 0

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* /menu has no business in its URL; TenantHeader renders nothing without one. */}
      {hasTenant ? <TenantHeader tucked={tucked} /> : <Header tucked={tucked} />}

      <div
        ref={toolbarRef}
        className={cn(
          'sticky z-30 bg-[var(--card)]/95 backdrop-blur-xl border-b border-[var(--border)]',
          'transition-[top] duration-300 motion-reduce:transition-none',
          tucked ? 'top-0' : 'top-16',
        )}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2">
          {searchVisible ? (
            <form
              role="search"
              className="flex min-w-0 flex-1 items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                setDebouncedSearch(search)
                if (search.trim()) recents.add(search.trim())
              }}
            >
              <SearchField
                ref={searchInputRef}
                className="min-w-0 flex-1"
                variant="chrome"
                value={search}
                onChange={(value) => {
                  // Emptying the field keeps it open; only the close button leaves search.
                  setSearchOpen(true)
                  handleSearch(value)
                }}
                onClear={() => {
                  setSearch('')
                  setDebouncedSearch('')
                  searchInputRef.current?.focus()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') closeSearch()
                }}
                label={isFood ? t('searchAriaLabel') : term('searchPlaceholder')}
                clearLabel={t('clearSearch')}
                placeholder={isFood ? t('searchPlaceholder') : term('searchPlaceholder')}
              />
              <button
                type="button"
                aria-label={t('closeSearch')}
                onClick={closeSearch}
                className={BAR_BUTTON}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <>
              <button
                ref={searchButtonRef}
                type="button"
                aria-label={isFood ? t('searchAriaLabel') : term('searchPlaceholder')}
                onClick={openSearch}
                className={BAR_BUTTON}
              >
                <Search className="h-5 w-5" aria-hidden="true" />
              </button>
              {catsLoading ? (
                <div className="flex min-w-0 flex-1 gap-2 overflow-hidden" aria-hidden="true">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-11 w-28 shrink-0 rounded-full bg-[var(--card-hover)] animate-pulse" />
                  ))}
                </div>
              ) : (
                <MenuCategoryRail
                  categories={railCategories}
                  activeId={activeCategory ? categoryFilterId ?? '' : readingId}
                  onSelect={selectCategory}
                  ariaLabel={t('categoriesAriaLabel')}
                  reduceMotion={!!reduceMotion}
                />
              )}
            </>
          )}
          <button
            type="button"
            aria-label={filterCount > 0 ? `${tSearch('filters')} (${filterCount})` : tSearch('filters')}
            aria-haspopup="dialog"
            onClick={() => setShowFilters(true)}
            className={cn(BAR_BUTTON, 'relative', filterCount > 0 && 'border-[var(--accent-border)] text-[var(--accent-text)]')}
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            {filterCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -end-1 h-4 min-w-4 rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-fg)] inline-flex items-center justify-center"
              >
                {filterCount}
              </span>
            )}
          </button>
        </div>
      </div>

      <main className={cn('max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6', cartCount > 0 && 'pb-28')}>
        <div className={cn(narrowed && 'mb-4 space-y-3')}>
          {/* Plain browsing needs no count; it is still announced to screen readers. */}
          <p
            className={narrowed ? 'text-sm text-[var(--fg-muted)]' : 'sr-only'}
            aria-live="polite"
            aria-atomic="true"
          >
            {isLoading || (browsingAll && catsLoading && !categories) ? tCommon('loading') : resultLabel}
          </p>
          <ActiveFilterRow
            filters={activeFilterChips}
            onRemove={removeActiveFilter}
            ariaLabel={tSearch('activeFilters')}
            removeLabel={(label) => tSearch('removeFilter', { label })}
          />
        </div>

        {isLoading || (browsingAll && catsLoading && !categories) ? (
          <div className={cn('grid gap-6', isSearching ? 'grid-cols-1 max-w-2xl' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3')}>
            {Array.from({ length: 9 }).map((_, i) => <FoodCardSkeleton key={i} />)}
          </div>
        ) : items.length === 0 ? (
          <EmptySearch
            title={isFood ? t('noDishesFound') : term('emptyState')}
            description={
              debouncedSearch
                ? t('noResultsFor', { query: debouncedSearch })
                : t('noItemsMatchFilters')
            }
            action={<Button variant="outline" onClick={clearFilters}>{t('clearFiltersButton')}</Button>}
          >
            {debouncedSearch && categories && categories.length > 0 && (
              <div className="flex flex-col items-center -mt-4 mb-8">
                <p className="text-sm text-[var(--fg-muted)] mb-3">{t('browseByCategoryInstead')}</p>
                <div className="flex flex-wrap gap-2 justify-center">
                  {categories.slice(0, 3).map((cat) => (
                    <FilterChip
                      key={cat.id}
                      onClick={() => { handleSearch(''); handleCategoryChange(cat.slug) }}
                    >
                      {cat.name}
                    </FilterChip>
                  ))}
                </div>
              </div>
            )}
          </EmptySearch>
        ) : showCategorySections ? (
          <div id={MENU_ALL_ANCHOR_ID} className="space-y-10">
            {sections.map((section) => (
              <section
                key={section.id}
                id={menuCategorySectionId(section.id)}
                aria-labelledby={`menu-category-heading-${section.id}`}
              >
                <MenuSectionHeading
                  id={`menu-category-heading-${section.id}`}
                  name={section.name}
                  count={t('itemsFoundShort', { count: section.items.length })}
                />
                <MenuItemGrid
                  items={section.items}
                  reduceMotion={!!reduceMotion}
                  onOpenDetail={handleOpenDetail}
                />
              </section>
            ))}
            {unmatched.length > 0 && (
              <section
                aria-labelledby="menu-category-heading-unassigned"
              >
                <MenuSectionHeading
                  id="menu-category-heading-unassigned"
                  name={t('otherCategory')}
                  count={t('itemsFoundShort', { count: unmatched.length })}
                />
                <MenuItemGrid
                  items={unmatched}
                  reduceMotion={!!reduceMotion}
                  onOpenDetail={handleOpenDetail}
                />
              </section>
            )}
          </div>
        ) : (
          <MenuItemGrid
            items={items}
            compact={isSearching}
            highlightQuery={debouncedSearch}
            reduceMotion={!!reduceMotion}
            onOpenDetail={handleOpenDetail}
          />
        )}

        {showRecent && items.length > 0 && (
          <div className="mt-10">
            <CollectionRail title={t('recentlyViewed')}>
              {recentlyViewed.slice(0, 4).map((item) => (
                <CollectionRailCard key={item.id} className="w-[min(80vw,18rem)] sm:w-64">
                  <FoodCard item={item} compact onOpenDetail={handleOpenDetail} />
                </CollectionRailCard>
              ))}
            </CollectionRail>
          </div>
        )}
      </main>

      <Footer />

      <FilterSheet
        open={showFilters}
        onClose={() => setShowFilters(false)}
        title={tSearch('filters')}
        dirty={filterCount > 0}
        onReset={() => {
          setSort('popular')
          setOnlyAvailable(false)
          setPriceBands([])
          // One change: two would each start from the old address and undo the other.
          replaceParams((params) => {
            params.delete('tags')
            params.delete('ingredients')
          })
        }}
      >
        <FilterSection title={t('sortBy')}>
          {SORT_OPTIONS.map((option) => (
            <FilterChip
              key={option.value}
              selected={(sort ?? 'popular') === option.value}
              onClick={() => setSort(option.value as MenuFilters['sort'])}
            >
              {option.label}
            </FilterChip>
          ))}
        </FilterSection>
        <FilterSection title={t('availability')}>
          <FilterChip selected={onlyAvailable} onClick={() => setOnlyAvailable((v) => !v)}>
            {t('availableOnly')}
          </FilterChip>
        </FilterSection>
        <FilterSection title={t('priceBand')}>
          {([1, 2, 3] as const).map((band) => (
            <FilterChip
              key={band}
              selected={priceBands.includes(band)}
              onClick={() =>
                setPriceBands((prev) =>
                  prev.includes(band) ? prev.filter((b) => b !== band) : [...prev, band],
                )
              }
            >
              {PRICE_LEVEL_SYMBOLS[band]}
            </FilterChip>
          ))}
        </FilterSection>
        {showTagFilters && (
          <FilterSection title={t('tagFiltersAriaLabel')}>
            {tagsLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-11 w-20 rounded-full bg-[var(--card-hover)] animate-pulse" />
                ))
              : availableTags?.map((tag) => (
                  <FilterChip
                    key={tag.id}
                    selected={selectedTagIds.includes(tag.id)}
                    onClick={() => toggleTag(tag.id)}
                  >
                    <MenuTagLabel tag={tag} />
                  </FilterChip>
                ))}
          </FilterSection>
        )}
        {ingredientChoices.length > 0 && (
          <FilterSection title={t('ingredientsFilter')}>
            {ingredientChoices.map((name) => (
              <FilterChip key={name} selected={selectedIngredients.includes(name)} onClick={() => toggleIngredient(name)}>
                {name}
              </FilterChip>
            ))}
            {!allIngredients && (availableIngredients?.length ?? 0) > INGREDIENTS_SHOWN && (
              <Button variant="link" className="min-h-11" onClick={() => setAllIngredients(true)}>
                {t('ingredientsShowAll', { count: availableIngredients?.length ?? 0 })}
              </Button>
            )}
            <p className="w-full text-xs text-[var(--fg-muted)]">{t('ingredientsNote')}</p>
          </FilterSection>
        )}
      </FilterSheet>

      <LazyFoodDetailModal
        item={selectedItem}
        open={modalOpen}
        branchId={branchId}
        onClose={() => { setModalOpen(false); setTimeout(() => setSelectedItem(null), 300) }}
        onOpenRelated={handleOpenDetail}
      />
    </div>
  )
}
