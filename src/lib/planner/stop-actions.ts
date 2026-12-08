/**
 * What a customer can do at a stop of their day route: only what that
 * business has switched on, decided by the same rules as the business's own
 * pages (src/utils/public-context.ts): the menu and ordering from the
 * resolved feature flags (module defaults + the business's own settings),
 * the business status and kind; reservations from the branch's own switch.
 */
import { featureFlagsService } from '@/services/feature-flags.service'
import { resolveOrderingEnabled, resolveReservationsEnabled } from '@/utils/public-context'
import type { Tenant } from '@/types'
import type { PublicBranchInfo } from '@/types/marketplace'

export type StopActionKind = 'order' | 'menu' | 'reserve' | 'call'

export interface StopAction {
  kind: StopActionKind
  href: string
}

export function stopActions(
  tenant: Pick<Tenant, 'slug' | 'businessTypes' | 'settings'> & { status?: string | null },
  branch: Pick<PublicBranchInfo, 'slug' | 'reservationsEnabled' | 'phone_number'> & { orderingEnabled?: boolean },
): StopAction[] {
  const flags = featureFlagsService.resolve(tenant as Tenant)
  const base = `/${tenant.slug}/${branch.slug}`
  const out: StopAction[] = []
  const hasMenu = flags['menu.enabled'] === true
  if (resolveOrderingEnabled(flags, hasMenu, { orderingEnabled: branch.orderingEnabled }, tenant)) {
    out.push({ kind: 'order', href: `${base}/menu` })
  } else if (hasMenu) {
    out.push({ kind: 'menu', href: `${base}/menu` })
  }
  if (resolveReservationsEnabled(branch)) out.push({ kind: 'reserve', href: `${base}/reservation` })
  const phone = branch.phone_number?.replace(/[^0-9+]/g, '')
  if (phone) out.push({ kind: 'call', href: `tel:${phone}` })
  return out
}
