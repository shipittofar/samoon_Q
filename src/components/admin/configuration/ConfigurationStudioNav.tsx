'use client'

/**
 * ConfigurationStudioNav — P9.3 Phase C (Framework Improvement)
 *
 * The Studio's left rail: every module from `PlatformConfigurationRegistry`,
 * grouped by `category`, with search, pinning, and recents — entirely
 * driven by the registry and `useConfigurationStudioNav`'s localStorage
 * state. No module id is ever hardcoded, so a future module (Themes,
 * Payments, …) appears here automatically the moment it registers.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Clock, Pin, PinOff, Search } from 'lucide-react'
import { Badge } from '@/components/ui'
import { EmptyState } from '@/components/ui/EmptyState'
import { platformConfigurationRegistry, resolveConfigText } from '@/config'
import type { ConfigModuleDefinition } from '@/config'
import { usePlatformConfiguration } from '@/hooks/use-platform-configuration'
import { useConfigurationStudioNav } from '@/hooks/use-configuration-studio-nav'
import { usePlatformRole } from '@/platform-admin/hooks'
import { hasPlatformPermission } from '@/platform-admin/permissions'
import { useAuthStore } from '@/stores'
import { isPlatformSuperuser } from '@/lib/platform-admin-access'
import { resolvePlatformAdminIcon } from '@/platform-admin/icon-map'
import { buildSearchHaystack } from './configUiHelpers'

const LIFECYCLE_BADGE_VARIANT = {
  draft: 'secondary',
  testing: 'purple',
  published: 'success',
  deprecated: 'warning',
  archived: 'outline',
} as const

/** Translation-key suffixes for the Platform Administration IA groups (src/platform-admin/nav-groups.ts), resolved under the console.* namespace. Unmapped/legacy category values fall back to their raw string. */
const NAV_GROUP_KEY: Record<string, string> = {
  Platform: 'navGroupPlatform',
  Users: 'navGroupUsers',
  Businesses: 'navGroupBusinesses',
  Subscriptions: 'navGroupSubscriptions',
  Configuration: 'navGroupConfiguration',
  Localization: 'navGroupLocalization',
  Security: 'navGroupSecurity',
  Monitoring: 'navGroupMonitoring',
  Infrastructure: 'navGroupInfrastructure',
  Automation: 'navGroupAutomation',
  Developer: 'navGroupDeveloper',
  Support: 'navGroupSupport',
  System: 'navGroupSystem',
}

export interface ConfigurationStudioNavProps {
  activeModuleId?: string
  onSelect: (moduleId: string) => void
}

export function ConfigurationStudioNav({ activeModuleId, onSelect }: ConfigurationStudioNavProps) {
  const t = useTranslations('console')
  const tFields = useTranslations('configFields')
  const moduleName = (mod: ConfigModuleDefinition) => resolveConfigText(tFields, mod.id, 'name', mod.name) ?? mod.name
  const allModules = usePlatformConfiguration()
  const { pinned, recent, togglePinned, isPinned } = useConfigurationStudioNav()
  const platformRole = usePlatformRole()
  const isSuperuser = useAuthStore((s) => isPlatformSuperuser(s.user))
  const [search, setSearch] = useState('')
  const [focusedIndex, setFocusedIndex] = useState(0)
  const itemRefs = useRef<HTMLButtonElement[]>([])

  // Platform Administration modules gate on platformPermission for in-center
  // UI metadata. Django superusers see every module; that is not a route grant.
  const modules = useMemo(
    () =>
      isSuperuser
        ? allModules
        : allModules.filter((m) => !m.platformPermission || hasPlatformPermission(platformRole, m.platformPermission)),
    [allModules, platformRole, isSuperuser],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return modules
    return modules.filter((m) => buildSearchHaystack([
      moduleName(m),
      resolveConfigText(tFields, m.id, 'description', m.description),
      m.category,
    ]).includes(q))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modules, search])

  const pinnedModules = filtered.filter((m) => isPinned(m.id))
  const recentModules = filtered.filter((m) => recent.includes(m.id) && !isPinned(m.id))
  const grouped = useMemo(() => {
    const map = new Map<string, ConfigModuleDefinition[]>()
    for (const m of filtered) {
      if (isPinned(m.id) || recent.includes(m.id)) continue
      // P9.4 Phase B — `group` (a top-level IA group) takes priority over
      // the finer-grained `category` used since P9.0; modules that don't
      // set `group` (every pre-P9.4 module) keep grouping by ` category`
      // exactly as before.
      const key = m.group ?? m.category
      map.set(key, [...(map.get(key) ?? []), m])
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, pinned, recent])

  const flatOrder = [...pinnedModules, ...recentModules, ...grouped.flatMap(([, mods]) => mods)]

  useEffect(() => {
    itemRefs.current = itemRefs.current.slice(0, flatOrder.length)
  }, [flatOrder.length])

  function onNavKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = Math.min(focusedIndex + 1, flatOrder.length - 1)
      setFocusedIndex(next)
      itemRefs.current[next]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = Math.max(focusedIndex - 1, 0)
      setFocusedIndex(prev)
      itemRefs.current[prev]?.focus()
    } else if (e.key === 'Enter' && flatOrder[focusedIndex]) {
      onSelect(flatOrder[focusedIndex].id)
    }
  }

  function renderModuleButton(mod: ConfigModuleDefinition, index: number) {
    const Icon = resolvePlatformAdminIcon(mod.icon)
    const lifecycle = platformConfigurationRegistry.getModuleLifecycle(mod.id)
    const isActive = mod.id === activeModuleId
    return (
      <div key={mod.id} className="group flex items-center gap-1">
        <button
          ref={(el) => { if (el) itemRefs.current[index] = el }}
          type="button"
          onClick={() => onSelect(mod.id)}
          onFocus={() => setFocusedIndex(index)}
          aria-current={isActive ? 'page' : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-start text-sm transition-colors ${
            isActive ? 'bg-[var(--accent)]/10 text-[var(--accent-text)]' : 'text-[var(--fg)] hover:bg-[var(--card-hover)]'
          }`}
        >
          <Icon className="h-4 w-4 shrink-0"aria-hidden="true"/>
          <span className="truncate">{moduleName(mod)}</span>
          {lifecycle !== 'published' && (
            <Badge variant={LIFECYCLE_BADGE_VARIANT[lifecycle]} className="ms-auto shrink-0 text-xs">{t(`moduleLifecycle.${lifecycle}`)}</Badge>
          )}
        </button>
        <button
          type="button"
          onClick={() => togglePinned(mod.id)}
          aria-label={isPinned(mod.id) ? t('unpinAria', { name: moduleName(mod) }) : t('pinAria', { name: moduleName(mod) })}
          className="shrink-0 rounded-lg p-1.5 text-[var(--fg-muted)] opacity-0 hover:bg-[var(--card-hover)] hover:text-[var(--fg)] focus-visible:opacity-100 group-hover:opacity-100"
        >
          {isPinned(mod.id) ? <PinOff className="h-3.5 w-3.5"/> : <Pin className="h-3.5 w-3.5"/>}
        </button>
      </div>
    )
  }

  return (
    <nav className="flex h-full flex-col"aria-label={t('navAria')} onKeyDown={onNavKeyDown}>
      <div className="border-b border-[var(--border)] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-muted)]"aria-hidden="true"/>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchModulesPlaceholder')}
            aria-label={t('searchModulesAria')}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] py-1.5 ps-8 pe-3 text-xs text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40"
          />
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {flatOrder.length === 0 ? (
          <EmptyState title={t('noModulesMatch')} description={t('nothingMatchesQuery', { query: search })} />
        ) : (
          <>
            {pinnedModules.length > 0 && (
              <div>
                <p className="mb-1 flex items-center gap-1 px-2 text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
                  <Pin className="h-3 w-3"/> {t('pinned')}
                </p>
                <div className="space-y-0.5">{pinnedModules.map((m) => renderModuleButton(m, flatOrder.indexOf(m)))}</div>
              </div>
            )}
            {recentModules.length > 0 && (
              <div>
                <p className="mb-1 flex items-center gap-1 px-2 text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
                  <Clock className="h-3 w-3"/> {t('recent')}
                </p>
                <div className="space-y-0.5">{recentModules.map((m) => renderModuleButton(m, flatOrder.indexOf(m)))}</div>
              </div>
            )}
            {grouped.map(([category, mods]) => (
              <div key={category}>
                <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">{NAV_GROUP_KEY[category] ? t(NAV_GROUP_KEY[category]) : category}</p>
                <div className="space-y-0.5">{mods.map((m) => renderModuleButton(m, flatOrder.indexOf(m)))}</div>
              </div>
            ))}
          </>
        )}
      </div>
    </nav>
  )
}
