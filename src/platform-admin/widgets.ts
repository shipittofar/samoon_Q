/**
 * Platform Dashboard widgets — P9.4 Phase D
 *
 * Every widget shows real data: platform numbers from the backend
 * (./live-stats) and localization numbers from the bundled messages.
 */
import { platformDashboardRegistry, type PlatformWidgetContext } from './dashboard'
import { getLiveStats } from './live-stats'
import type { PlatformStats } from '@/services/superadmin.service'
// P9.5.5.1 — import configurationService via the '@/config' barrel, not
// '@/config/service' directly. See register-module.ts's doc comment for
// why: only the barrel guarantees every core module (countries, languages,
// authentication, …) has registered before this file's widgets are
// defined, avoiding a "register after sealed" race.
import { configurationService } from '@/config'
import type { ConfigCollectionValue } from '@/config/collection'
import { analyzableLocales, computeAllQualityIssues, computeLocaleQualitySummary, getLocaleMessages } from '@/i18n/quality'

// ── Live platform numbers (GET /superadmin/stats/, see ./live-stats) ─────────
// Only real data: the earlier illustrative widgets (online users, MRR/ARR,
// error rate, queue, API usage, top countries, delivery success rates…) were
// removed because nothing measures them yet.
const fallbackT: PlatformWidgetContext['t'] = (key, values) =>
  values ? `${key} ${Object.values(values).join(' ')}` : key

/** The live value, or a placeholder while loading / after an error. */
function live<T>(pick: (data: PlatformStats) => T): T | string {
  const s = getLiveStats()
  if (s.status === 'ready') return pick(s.data)
  return s.status === 'error' ? '—' : '…'
}

function liveList(
  ctx: PlatformWidgetContext | undefined,
  pick: (data: PlatformStats, t: PlatformWidgetContext['t']) => { label: string; value: string }[],
) {
  const t = ctx?.t ?? fallbackT
  const s = getLiveStats()
  if (s.status !== 'ready') return { kind: 'list' as const, items: [{ label: s.status === 'error' ? t('unavailable') : t('loading'), value: '' }] }
  const items = pick(s.data, t)
  return { kind: 'list' as const, items: items.length ? items : [{ label: t('nothingYet'), value: '' }] }
}

platformDashboardRegistry.register({
  id: 'active_businesses', title: 'Active Businesses', group: 'Businesses', kind: 'stat', icon: 'Building2',
  platformPermission: 'platform.businesses.view',
  compute: () => ({ kind: 'stat', value: live((d) => d.active_businesses), higherIsBetter: true }),
})

platformDashboardRegistry.register({
  id: 'pending_business_requests', title: 'Business Requests Waiting', group: 'Businesses', kind: 'stat', icon: 'ListOrdered',
  platformPermission: 'platform.businesses.view',
  compute: () => ({ kind: 'stat', value: live((d) => d.pending_business_requests), higherIsBetter: false }),
})

platformDashboardRegistry.register({
  id: 'orders_today', title: 'Orders Today', group: 'Businesses', kind: 'stat', icon: 'ShoppingBag',
  platformPermission: 'platform.businesses.view',
  compute: () => ({ kind: 'stat', value: live((d) => d.orders_today), higherIsBetter: true }),
})

platformDashboardRegistry.register({
  id: 'revenue_today', title: 'Revenue Today', group: 'Businesses', kind: 'list', icon: 'DollarSign',
  platformPermission: 'platform.businesses.view',
  compute: (ctx) => liveList(ctx, (d) => d.revenue_today.map((r) => ({
    label: r.currency,
    value: Number(r.amount).toLocaleString(),
  }))),
})

platformDashboardRegistry.register({
  id: 'reservations_today', title: 'Reservations Today', group: 'Businesses', kind: 'stat', icon: 'CalendarClock',
  platformPermission: 'platform.businesses.view',
  compute: () => ({ kind: 'stat', value: live((d) => d.reservations_today), higherIsBetter: true }),
})

platformDashboardRegistry.register({
  id: 'new_signups', title: 'New Users (7 days)', group: 'Users', kind: 'stat', icon: 'UserPlus',
  platformPermission: 'platform.users.view',
  compute: () => ({ kind: 'stat', value: live((d) => d.new_users_7d), higherIsBetter: true }),
})

platformDashboardRegistry.register({
  id: 'new_businesses', title: 'New Businesses (7 days)', group: 'Businesses', kind: 'stat', icon: 'Store',
  platformPermission: 'platform.businesses.view',
  compute: () => ({ kind: 'stat', value: live((d) => d.new_businesses_7d), higherIsBetter: true }),
})

platformDashboardRegistry.register({
  id: 'failed_payments', title: 'Failed Top-ups Today', group: 'Subscriptions', kind: 'stat', icon: 'CreditCard',
  platformPermission: 'platform.subscriptions.view',
  compute: () => ({ kind: 'stat', value: live((d) => d.failed_topups_today), higherIsBetter: false }),
})

platformDashboardRegistry.register({
  id: 'top_businesses', title: 'Top Businesses (7 days)', group: 'Businesses', kind: 'list', icon: 'Trophy',
  platformPermission: 'platform.businesses.view',
  compute: (ctx) => liveList(ctx, (d, t) => d.top_businesses_7d.map((b) => ({
    label: b.name,
    value: t('ordersCount', { count: b.orders }),
  }))),
})

platformDashboardRegistry.register({
  id: 'delivery_status', title: 'Notification Delivery', group: 'Automation', kind: 'list', icon: 'BellRing',
  platformPermission: 'platform.automation.view',
  compute: (ctx) => liveList(ctx, (d, t) => (['push', 'email', 'sms'] as const).map((channel) => ({
    label: t(`channel.${channel}`),
    value: d.delivery[channel] ? t('configured') : t('notConfigured'),
  }))),
})

// ── P9.5.5 Phase H — Language Coverage Dashboard ─────────────────────────────
// Unlike every widget above (illustrative fixed mock numbers), these read
// live from `platform.languages.registry`'s actual resolved collection
// value — the same `configurationService.resolveField()` call any Console
// page uses — so editing a language's coverage/status in the Language
// Management Center immediately changes what these widgets report, with
// no separate "dashboard data" copy to keep in sync.
function languageEntries(): Record<string, Record<string, unknown>> {
  const resolved = configurationService.resolveField('platform.languages.registry')
  return (resolved.value ?? {}) as ConfigCollectionValue as Record<string, Record<string, unknown>>
}

platformDashboardRegistry.register({
  id: 'operational_languages', title: 'Operational Languages', group: 'Localization', kind: 'stat', icon: 'Languages',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const entries = Object.values(languageEntries())
    const enabled = entries.filter((v) => v.enabled).length
    return { kind: 'stat', value: enabled, unit: `/ ${entries.length}`, higherIsBetter: true }
  },
})

platformDashboardRegistry.register({
  id: 'avg_translation_coverage', title: 'Avg. Translation Coverage', group: 'Localization', kind: 'stat', icon: 'Percent',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const enabled = Object.values(languageEntries()).filter((v) => v.enabled)
    const avg = enabled.length === 0 ? 0 : Math.round(enabled.reduce((sum, v) => sum + Number(v.translationCoverage ?? 0), 0) / enabled.length)
    return { kind: 'stat', value: avg, unit: '%', higherIsBetter: true }
  },
})

platformDashboardRegistry.register({
  id: 'human_reviewed_languages', title: 'Human-Reviewed Languages', group: 'Localization', kind: 'stat', icon: 'BadgeCheck',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const entries = Object.values(languageEntries())
    const reviewed = entries.filter((v) => v.humanReviewed).length
    return { kind: 'stat', value: reviewed, unit: `/ ${entries.filter((v) => v.enabled).length} enabled`, higherIsBetter: true }
  },
})

platformDashboardRegistry.register({
  id: 'lowest_coverage_languages', title: 'Lowest Coverage (Enabled)', group: 'Localization', kind: 'list', icon: 'AlertTriangle',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const entries = Object.entries(languageEntries()).filter(([, v]) => v.enabled)
    const lowest = entries
      .sort((a, b) => Number(a[1].translationCoverage ?? 0) - Number(b[1].translationCoverage ?? 0))
      .slice(0, 3)
      .map(([code, v]) => ({ label: `${String(v.nativeName ?? code)} (${code})`, value: `${v.translationCoverage ?? 0}%` }))
    return { kind: 'list', items: lowest }
  },
})

// ── P9.5.6 Phase E/F — Missing Translation Center ────────────────────────────
// Unlike every widget above, these read real (not mocked) results from
// src/i18n/quality.ts's static analysis of the actual locale message
// bundles — the same "reference (en) locale, flatten and compare" approach
// scripts/check-translation-coverage.mjs already uses at CI time, now also
// surfaced where a Platform Admin actually looks. Zero new widget-kind
// support needed — 'stat' and 'list' already exist.
platformDashboardRegistry.register({
  id: 'translation_quality_issues', title: 'Translation Quality Issues', group: 'Localization', kind: 'stat', icon: 'AlertTriangle',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const issues = computeAllQualityIssues()
    return { kind: 'stat', value: issues.length, higherIsBetter: false }
  },
})

platformDashboardRegistry.register({
  id: 'missing_translation_keys', title: 'Missing Translation Keys', group: 'Localization', kind: 'list', icon: 'Search',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const missing = computeAllQualityIssues().filter((i) => i.kind === 'missing')
    const items = missing.slice(0, 10).map((i) => ({ label: `${i.locale}: ${i.key}`, value: 'missing' }))
    return { kind: 'list', items }
  },
})

platformDashboardRegistry.register({
  id: 'broken_icu_placeholder_keys', title: 'Broken ICU / Placeholder Keys', group: 'Localization', kind: 'list', icon: 'Bug',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const broken = computeAllQualityIssues().filter((i) => i.kind === 'broken-icu' || i.kind === 'broken-placeholder' || i.kind === 'broken-html')
    const items = broken.slice(0, 10).map((i) => ({ label: `${i.locale}: ${i.key}`, value: i.kind }))
    return { kind: 'list', items }
  },
})

// ── P9.5.6 Phase J — Runtime Performance (bundle size is real; the rest is
// honestly labeled as estimated, since no cache/load-time instrumentation
// exists to measure from) ────────────────────────────────────────────────
platformDashboardRegistry.register({
  id: 'locale_bundle_sizes', title: 'Locale Bundle Sizes', group: 'Localization', kind: 'list', icon: 'HardDrive',
  platformPermission: 'platform.localization.view',
  compute: () => {
    const items = analyzableLocales().map((locale) => {
      const summary = computeLocaleQualitySummary(locale)
      // Real byte count of the actual JSON module (not measured over the
      // network — an in-process estimate of the source payload each
      // dynamic import() in i18n/runtime.ts's loadMessages() would fetch).
      const bytes = JSON.stringify(getLocaleMessages(locale) ?? {}).length
      return { label: `${locale} (${summary.totalKeys} keys)`, value: `${(bytes / 1024).toFixed(1)} KB` }
    })
    return { kind: 'list', items }
  },
})
