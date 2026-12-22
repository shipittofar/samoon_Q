import { useCallback, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { invalidateBranchQueryConsumers, synchronizeTenantMutation } from '@/lib/entity-sync'
import { businessTypesService, type BusinessTypeOption, type ChosenCategory } from '@/services/business-types.service'
import { mockBusinessTypes } from '@/services/business-types.mock'
import { BUSINESS_TYPE_VALUES } from '@/services/superadmin.service'
import { tenantService } from '@/services/tenant.service'

export const BUSINESS_TYPES_KEY = ['business-types'] as const
const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

/** Business types with their categories, disabled ones too (`active`), named in the page language. */
export function useBusinessTypes() {
  const locale = useLocale()
  const { data, isError, refetch } = useQuery({
    queryKey: [...BUSINESS_TYPES_KEY, locale],
    queryFn: () => businessTypesService.list(locale),
    staleTime: 5 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
    ...(USE_MOCK ? { initialData: () => mockBusinessTypes(locale) } : {}),
  })
  return { types: data, isError: isError && !data, retry: () => void refetch() }
}

/** `(slug) => name` for business types, in the page language. */
export function useBusinessTypeName(): (slug: string) => string {
  const { types } = useBusinessTypes()
  const t = useTranslations('marketplace.businessTypes')
  return useCallback(
    // Until the list is here, the translated names of the built-in types.
    (slug: string) => types?.find((type) => type.slug === slug)?.name || (t.has(slug) ? t(slug) : slug.replace(/_/g, ' ')),
    [types, t],
  )
}

/** Types to choose from: `[{ slug, name }]`. `keep` adds disabled ones: those already in use, or 'all'. */
export function useBusinessTypeOptions(keep: readonly string[] | 'all' = []): Pick<BusinessTypeOption, 'slug' | 'name' | 'icon'>[] {
  const { types } = useBusinessTypes()
  const nameOf = useBusinessTypeName()
  if (types) return types.filter((type) => type.active || keep === 'all' || keep.includes(type.slug))
  return BUSINESS_TYPE_VALUES.map((slug) => ({ slug, name: nameOf(slug), icon: '' }))
}

/** Chosen categories named in the page language (they arrive in the language of their request). */
export function useCategoryNames(): (categories: readonly ChosenCategory[] | undefined) => ChosenCategory[] {
  const { types } = useBusinessTypes()
  const known = useMemo(
    () => new Map(types?.flatMap((type) => type.categories.map((c) => [c.id, { name: c.name, label: type.categoryLabel }] as const))),
    [types],
  )
  return useCallback((categories) => (categories ?? []).map((c) => ({ ...c, ...known.get(c.id) })), [known])
}

/** Save a business's types and categories; its branches may lose ones that no longer fit. */
export function useClassifyTenant(tenantId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { businessTypes: string[]; categoryIds: number[] }) => tenantService.classifyTenant(tenantId, input),
    onSuccess: async (tenant) => {
      await synchronizeTenantMutation(qc, tenant, { discover: true, publicTenants: true })
      invalidateBranchQueryConsumers(qc, tenantId)
      void qc.invalidateQueries({ queryKey: ['admin-branch', tenantId] })
    },
  })
}
