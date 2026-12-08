'use client'

/**
 * Screen 7: open the route in a navigation app. Each app says how much of
 * the route it takes (all remaining stops, or the next one only). The route,
 * bookings and stop actions stay in Samoon; the customer comes back here.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ExternalLink, Info } from 'lucide-react'
import { useNavigationStore } from '@/stores/navigation-store'
import { readMapsSettings } from '@/lib/maps/config'
import { appsForPlatform, detectPlatform, type NavigationAppId } from '@/lib/navigation/deep-links'
import { handoffFor, type HandoffStop } from '@/lib/planner/handoff'
import type { TravelMode } from '@/lib/travel'
import { cn } from '@/utils'
import { RouteSheet } from './RouteSheet'

export function HandoffSheet({ stops, mode, onClose }: { stops: readonly HandoffStop[]; mode: TravelMode; onClose: () => void }) {
  const t = useTranslations('planner')
  const tDir = useTranslations('directions')
  const { preferredApp, setPreferredApp } = useNavigationStore()
  const settings = useMemo(() => readMapsSettings(), [])
  const [platform, setPlatform] = useState<ReturnType<typeof detectPlatform>>('desktop')
  useEffect(() => setPlatform(detectPlatform(typeof navigator === 'undefined' ? '' : navigator.userAgent)), [])
  const [remember, setRemember] = useState(true)

  const apps = appsForPlatform(platform, preferredApp)
  const next = stops[0]

  return (
    <RouteSheet title={t('handoffTitle')} subtitle={t('handoffSubtitle')} onClose={onClose}>
      <div className="space-y-3" data-testid="handoff-sheet">
        <ul className="space-y-2">
          {apps.map((a, i) => {
            const h = handoffFor(a.id as NavigationAppId, stops, mode, settings.navTemplates)
            if (!h) return null
            const name = a.id === 'geo' ? tDir('otherApp') : a.name
            const primary = i === 0 && preferredApp === a.id
            return (
              <li key={a.id}>
                <a
                  href={h.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-nav-app={a.id}
                  onClick={() => {
                    if (remember) setPreferredApp(a.id)
                    onClose()
                  }}
                  className={cn(
                    'flex min-h-[56px] items-center gap-3 rounded-2xl border px-4 py-2.5',
                    primary ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)] text-[var(--fg)] hover:bg-[var(--card-hover)]',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{name}</span>
                    <span className={cn('block text-xs', primary ? 'opacity-90' : 'text-[var(--fg-muted)]')}>
                      {h.stops > 1 ? t('handoffAllStops', { count: h.stops }) : t('handoffNextOnly', { name: next?.label ?? '' })}
                    </span>
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              </li>
            )
          })}
        </ul>
        <label className="inline-flex items-center gap-2 text-xs text-[var(--fg-muted)]">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          {tDir('rememberApp')}
        </label>
        <p className="flex gap-2 rounded-xl bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--fg-muted)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t('handoffComeBack')}
        </p>
      </div>
    </RouteSheet>
  )
}
