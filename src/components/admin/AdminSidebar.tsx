'use client'

/**
 * AdminSidebar — P8.9.4
 *
 * Redesigned with:
 * - Related pages in drop-down groups, one open at a time (lib/admin-nav-groups)
 * - Lucide icons on every item
 * - Role chip in header
 * - Focus trap on mobile
 * - aria-expanded on mobile toggle handled by parent via aria-controls
 * - 44px+ touch targets
 */

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  X,
  LayoutDashboard,
  Home,
  LogOut,
  ShoppingBag,
  CalendarDays,
  CalendarClock,
  ChefHat,
  Activity,
  UtensilsCrossed,
  Tag,
  Tags,
  Star,
  Heart,
  Contact,
  TrendingUp,
  BarChart3,
  Users,
  UserCog,
  Shield,
  KeyRound,
  Layers,
  GitBranch,
  Globe,
  ScrollText,
  Bell,
  Settings,
  SlidersHorizontal,
  QrCode,
  Zap,
  Plus,
  ClipboardList,
  Landmark,
  Wallet,
  Store,
} from 'lucide-react'
import { cn } from '@/utils'
import { useAdminModuleNav, useLogout, usePermissions } from '@/hooks'
import { useAuthStore, useRbacStore, useTenantStore } from '@/stores'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import { isConsoleMembershipTenantInactive } from '@/lib/console-tenant-access'
import { Button } from '@/components/ui/Button'
import { ConsoleGroupPendingBadge, ConsoleNavPendingBadge } from '@/components/admin/ConsoleNavPendingBadge'
import { SidebarGroup } from '@/components/admin/SidebarGroup'
import type { NavItem } from '@/types'
import { SuperuserNavSection, isSuperuserNavPath } from '@/components/superadmin/SuperuserNav'
import { activeNavHref, groupAdminNav } from '@/lib/admin-nav-groups'
import { isLockedRoute } from '@/config/locked-features'

// ── Icon registry ─────────────────────────────────────────────────────────────

const ICON_MAP: Record<string, React.ElementType> = {
  ShoppingBag,
  CalendarDays,
  CalendarClock,
  ChefHat,
  Activity,
  UtensilsCrossed,
  Tag,
  Tags,
  Star,
  Heart,
  Contact,
  TrendingUp,
  BarChart3,
  Users,
  UserCog,
  Shield,
  KeyRound,
  Layers,
  GitBranch,
  Globe,
  Home,
  ScrollText,
  Bell,
  Settings,
  SlidersHorizontal,
  LayoutDashboard,
  QrCode,
  Zap,
  ClipboardList,
  Landmark,
  Wallet,
  Store,
}

// ── Quick Actions ─────────────────────────────────────────────────────────────

const QUICK_ACTIONS = [
  { key: 'newMenuItem', href: '/console/menu', icon: UtensilsCrossed, permissionKey: 'menu.manage' as const },
  { key: 'newPromotion', href: '/console/promotions', icon: Tag, permissionKey: 'promotions.manage' as const },
  { key: 'newReservation', href: '/console/reservations', icon: CalendarDays, permissionKey: 'reservations.manage' as const },
  { key: 'inviteStaff', href: '/console/staff', icon: Users, permissionKey: 'staff.manage' as const },
] as const

function QuickActions({ onClose }: { onClose: () => void }) {
  const t = useTranslations('console')
  const permissions = usePermissions()
  const visible = QUICK_ACTIONS.filter((action) => !isLockedRoute(action.href) && permissions.includes(action.permissionKey))
  if (visible.length === 0) return null

  return (
    <div className="shrink-0 border-t border-[var(--border)] px-2 pt-2 pb-1">
      <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)] select-none flex items-center gap-1">
        <Zap className="h-3 w-3"/>
        {t('quickActions')}
      </p>
      <div className="grid grid-cols-2 gap-1">
        {visible.map(({ key, href }) => (
          <a
            key={href}
            href={href}
            onClick={onClose}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--card-hover)] transition-colors min-h-[36px] border border-[var(--border)] border-dashed"
          >
            <Plus className="h-3 w-3 shrink-0 text-[var(--accent-text)]"/>
            <span className="truncate leading-tight">{t(`quickActionItems.${key}`)}</span>
          </a>
        ))}
      </div>
    </div>
  )
}

function NavIcon({ name, className }: { name?: string; className?: string }) {
  const Icon = name ? (ICON_MAP[name] ?? LayoutDashboard) : LayoutDashboard
  return <Icon className={className ?? 'h-3.5 w-3.5 shrink-0'} />
}

// ── Labels ────────────────────────────────────────────────────────────────────

/**
 * i18n key for an admin nav item, derived from its route so the module
 * registry stays label-agnostic: /console/branches/analytics →
 * adminNav.branches_analytics. Items with an explicit labelKey use that.
 */
export function adminNavLabelKey(href: string): string {
  const path = href.replace(/^\/console\/?/, '') || 'dashboard'
  return `adminNav.${path.replace(/[/-]/g, '_')}`
}

// ── Role chip ─────────────────────────────────────────────────────────────────

function RoleChip() {
  const tenantId = useConsoleTenantId()
  // Phase X.3 — reads the live currentTenantSession instead of the
  // persisted tenantRoles array (via getRolesForTenant()), which can
  // retain a stale role entry for a tenant across a switch — see the
  // Phase X audit finding B5 and console/page.tsx's matching fix.
  const currentTenantSession = useRbacStore((s) => s.currentTenantSession)
  const user = useAuthStore((s) => s.user)
  if (!tenantId || !user) return null
  if (!currentTenantSession || currentTenantSession.tenantId !== tenantId) return null
  const roles = currentTenantSession.roles
  if (roles.length === 0) return null
  const label = roles.map((r) => r.charAt(0).toUpperCase() + r.slice(1)).join(' · ')
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--accent-subtle)] text-[var(--accent-text)] truncate max-w-[140px]">
      {label}
    </span>
  )
}

/** Key of the platform superuser's own group in the same menu. */
const SUPERUSER_GROUP = 'superuser'

// ── Sidebar ───────────────────────────────────────────────────────────────────

export interface AdminSidebarProps {
  open: boolean
  onClose: () => void
}

export function AdminSidebar({ open, onClose }: AdminSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const t = useTranslations('console')
  const navItems = useAdminModuleNav()
  const { mutate: logout, isPending: isLoggingOut } = useLogout()
  const sidebarRef = useRef<HTMLElement>(null)
  const activeTenantId = useRbacStore((s) => s.activeMembership?.tenantId)
  const sessionMemberships = useRbacStore((s) => s.sessionMemberships)
  const tenant = useTenantStore((s) => s.tenant)
  const activeMembershipRecord = activeTenantId
    ? (sessionMemberships ?? []).find((m) => m.tenantId === activeTenantId)
    : undefined
  const hideConsoleNav = isConsoleMembershipTenantInactive(
    activeMembershipRecord,
    tenant?.id === activeTenantId ? tenant : null,
  )

  // Focus trap on mobile when open
  useEffect(() => {
    if (!open) return
    const el = sidebarRef.current
    if (!el) return
    const focusables = el.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    function handleKey(e: KeyboardEvent) {
      if (e.key !== 'Tab') return
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last?.focus() }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first?.focus() }
      }
    }
    document.addEventListener('keydown', handleKey)
    first?.focus()
    return () => document.removeEventListener('keydown', handleKey)
  }, [open])

  // Close on Escape
  useEffect(() => {
    if (!open) return
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  const groups = groupAdminNav(navItems)
  const activeHref = activeNavHref(pathname, navItems.map((item) => item.href))
  const activeGroup = isSuperuserNavPath(pathname)
    ? SUPERUSER_GROUP
    : groups.find(({ items }) => items.some((item) => item.href === activeHref))?.key

  // One group open at a time. Opening a page opens its group; the pages load
  // after the first render, so the group is part of what is compared.
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup ?? null)
  const place = `${pathname}|${activeGroup ?? ''}`
  const [seenPlace, setSeenPlace] = useState(place)
  if (place !== seenPlace) {
    setSeenPlace(place)
    if (activeGroup) setOpenGroup(activeGroup)
  }
  const toggleGroup = (key: string) => setOpenGroup((current) => (current === key ? null : key))

  const renderItem = (item: NavItem) => {
    const isActive = item.href === activeHref
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onClose}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 min-h-[44px]',
          isActive
            ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]'
            : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--card-hover)]',
        )}
      >
        <NavIcon
          name={item.icon}
          className={cn('h-4 w-4 shrink-0', isActive ? 'text-[var(--accent-text)]' : 'text-[var(--fg-muted)]')}
        />
        <span className="truncate flex-1">
          {item.labelKey
            ? t(item.labelKey)
            : t.has(adminNavLabelKey(item.href)) ? t(adminNavLabelKey(item.href)) : item.label}
        </span>
        <ConsoleNavPendingBadge href={item.href} />
      </Link>
    )
  }

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-[var(--overlay)] backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        ref={sidebarRef}
        id="admin-sidebar"
        className={cn(
          'fixed inset-y-0 start-0 z-40 flex w-60 flex-col bg-[var(--card)] border-e border-[var(--border)] pt-1 transition-transform duration-300 lg:static lg:translate-x-0 lg:z-auto lg:shrink-0',
          open ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full lg:rtl:translate-x-0',
        )}
        aria-label={t('adminNavigationAria')}
      >
        {/* Header: identity */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)] shrink-0 gap-2">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
              <LayoutDashboard className="h-4 w-4 text-[var(--accent-text)] shrink-0"/>
              {t('adminPanel')}
            </span>
            <RoleChip />
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            className="lg:hidden shrink-0"
            aria-label={t('closeSidebarAria')}
          >
            <X className="h-4 w-4"/>
          </Button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-2"role="navigation"aria-label={t('adminMenuAria')}>
          {/* Customer Dashboard shortcut */}
          <div className="px-2 mb-1">
            <Link
              href="/dashboard"
              onClick={onClose}
              aria-current={pathname === '/dashboard' ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 min-h-[44px]',
                pathname === '/dashboard'
                  ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--card-hover)]',
              )}
            >
              <Home className="h-4 w-4 shrink-0"/>
              <span>{t('customerDashboard')}</span>
            </Link>
          </div>

          {/* Platform superusers: search businesses, requests, ready-made menus */}
          <SuperuserNavSection
            onNavigate={onClose}
            open={openGroup === SUPERUSER_GROUP}
            onToggle={() => toggleGroup(SUPERUSER_GROUP)}
          />

          {/* Groups of related pages; a group of one page is a plain link */}
          {hideConsoleNav ? null : groups.map(({ key, icon, items }) =>
            items.length === 1 ? (
              <div key={key} className="px-2 mb-1">{renderItem(items[0])}</div>
            ) : (
              <SidebarGroup
                key={key}
                label={t(`adminNavGroups.${key}`)}
                icon={ICON_MAP[icon] ?? LayoutDashboard}
                open={openGroup === key}
                hasActive={activeGroup === key}
                onToggle={() => toggleGroup(key)}
                badge={<ConsoleGroupPendingBadge hrefs={items.map((item) => item.href)} />}
              >
                {items.map(renderItem)}
              </SidebarGroup>
            ),
          )}
        </nav>

        {/* Quick actions */}
        <QuickActions onClose={onClose} />

        {/* Footer: public site + logout */}
        <div className="shrink-0 border-t border-[var(--border)] p-2 space-y-0.5">
          <Link
            href="/"
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--card-hover)] transition-all duration-150 min-h-[44px]"
            aria-label={t('returnToPublicWebsiteAria')}
          >
            <Home className="h-4 w-4 shrink-0 text-[var(--accent-text)]"/>
            <span>{t('backToPublicSite')}</span>
          </Link>
          <button
            type="button"
            onClick={() => logout(undefined, { onSuccess: () => router.push('/login') })}
            disabled={isLoggingOut}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--fg-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-subtle)] transition-all duration-150 disabled:opacity-50 min-h-[44px]"
          >
            <LogOut className="h-4 w-4 shrink-0"/>
            <span>{t('logOut')}</span>
          </button>
        </div>
      </aside>
    </>
  )
}
