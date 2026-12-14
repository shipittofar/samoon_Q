'use client'

import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { KitchenDisplay } from '@/components/admin/KitchenDisplay'
import { KitchenSettingsPanel } from '@/components/admin/KitchenSettingsPanel'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { useSelectedBranch, useBranchState, useIsBranchReady, useConsoleTenantId, useWebSocketStatus } from '@/hooks'
import { kitchenQueueKey } from '@/hooks/kitchen'
import { Maximize2, Minimize2, RefreshCw, Settings2, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react'

/**
 * Fallback refetch while the console socket is down; with it up, the screen
 * refetches on each order event instead.
 */
const REFRESH_OPTIONS = [
  { key: 'refresh10s', ms: 10_000 },
  { key: 'refresh30s', ms: 30_000 },
  { key: 'refreshOff', ms: 0      },
]

const SOUND_KEY = 'samoon.kitchen.sound'

/** The console socket (order events for the selected branch), not a guess. */
function ConnectionStatus() {
  const t = useTranslations('console')
  const status = useWebSocketStatus()
  const connected = status === 'connected'
  const connecting = status === 'connecting' || status === 'reconnecting'
  return (
    <div className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full ${connected ? 'bg-[var(--success-subtle)] text-[var(--success-text)]' : connecting ? 'bg-[var(--warning-subtle)] text-[var(--warning-text)]' : 'bg-[var(--danger-subtle)] text-[var(--danger-text)]'}`}>
      {connected ? <Wifi className="h-3 w-3"/> : <WifiOff className="h-3 w-3"/>}
      {connected ? t('connectionLive') : connecting ? t('connectionConnecting') : t('connectionOffline')}
    </div>
  )
}

function KitchenPageContent() {
  const t = useTranslations('console')
  const tk = useTranslations('kitchen')
  const qc = useQueryClient()
  // Phase 3 — the console's Kitchen Display is admin-context, not
  // customer-storefront: it must read the branch the AdminBranchSwitcher
  // (AdminContextBar, rendered once by the console layout) resolved, not
  // the unrelated customer-facing `activeBranch` slice. `branchState` is
  // consulted explicitly below rather than only checking `branchId`
  // truthiness, so a 'loading'/'error' state renders distinctly instead
  // of collapsing into the same "select a branch" empty copy.
  const selectedBranch = useSelectedBranch()
  const branchState = useBranchState()
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [refreshMs, setRefreshMs] = useState(30_000)
  const [sound, setSound] = useState(false)
  const [showSettings, setShowSettings] = useState(false)

  const branchId = useIsBranchReady() ? selectedBranch?.id ?? '' : ''
  const tenantId = useConsoleTenantId() ?? ''

  useEffect(() => {
    try { setSound(localStorage.getItem(SOUND_KEY) === '1') } catch { /* no storage */ }
  }, [])
  const toggleSound = () => {
    setSound((on) => {
      try { localStorage.setItem(SOUND_KEY, on ? '0' : '1') } catch { /* no storage */ }
      return !on
    })
  }

  const refresh = () => {
    if (tenantId && branchId) qc.invalidateQueries({ queryKey: kitchenQueueKey(tenantId, branchId) })
  }

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
      setIsFullscreen(true)
    } else {
      document.exitFullscreen().catch(() => {})
      setIsFullscreen(false)
    }
  }

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* AdminHeader is rendered by the layout; no per-page header needed */}
      <div className={isFullscreen ? 'p-4' : 'pt-20 px-4 pb-6'}>
        {/* Toolbar */}
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-[var(--fg)]">
              {t('kitchenDisplay')}
              {selectedBranch ? <span className="ms-2 text-sm font-normal text-[var(--fg-muted)]">{selectedBranch.name}</span> : null}
            </h1>
            <ConnectionStatus />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Branch selection lives once in AdminContextBar's AdminBranchSwitcher
                (console layout) — this page only reads the resolved selection. */}
            <div className="flex items-center gap-1 text-xs text-[var(--fg-muted)]">
              <RefreshCw className="h-3 w-3"/>
              <span>{t('autoRefreshLabel')}</span>
              {REFRESH_OPTIONS.map(({ key, ms }) => (
                <button
                  key={key}
                  onClick={() => setRefreshMs(ms)}
                  className={`px-2 py-1 min-h-[28px] rounded text-xs font-medium transition-colors ${
                    refreshMs === ms
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {t(key)}
                </button>
              ))}
            </div>
            <button
              onClick={toggleSound}
              aria-pressed={sound}
              className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
              title={sound ? tk('soundOn') : tk('soundOff')}
            >
              {sound ? <Volume2 className="h-4 w-4"/> : <VolumeX className="h-4 w-4"/>}
            </button>
            <button
              onClick={() => setShowSettings((on) => !on)}
              aria-pressed={showSettings}
              aria-expanded={showSettings}
              disabled={!branchId}
              className={`p-1.5 rounded-lg border border-[var(--border)] transition-colors disabled:opacity-50 ${showSettings ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'}`}
              title={tk('settingsTitle')}
              aria-label={tk('settingsTitle')}
            >
              <Settings2 className="h-4 w-4"/>
            </button>
            <button
              onClick={refresh}
              className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
              title={t('refreshNow')}
            >
              <RefreshCw className="h-4 w-4"/>
            </button>
            <button
              onClick={toggleFullscreen}
              className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
              title={isFullscreen ? t('exitFullscreen') : t('fullscreen')}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4"/> : <Maximize2 className="h-4 w-4"/>}
            </button>
          </div>
        </div>

        {branchState === 'loading' ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-8 text-center">
            <p className="text-sm text-[var(--fg-muted)]">{t('loadingBranchesEllipsis')}</p>
          </div>
        ) : branchState === 'error' ? (
          <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--card)] p-8 text-center">
            <p className="text-sm text-[var(--danger-text)]">{t('failedToLoadBranches')}</p>
          </div>
        ) : !branchId ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-8 text-center">
            <p className="text-sm text-[var(--fg-muted)]">{t('selectBranchToViewKitchenQueue')}</p>
          </div>
        ) : (
          <>
            {showSettings && (
              <div className="mb-4 max-w-xl rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                <KitchenSettingsPanel tenantId={tenantId} branchId={branchId} />
              </div>
            )}
            <KitchenDisplay branchId={branchId} tenantId={tenantId} refetchMs={refreshMs} sound={sound} />
          </>
        )}
      </div>
    </div>
  )
}

export default function KitchenPage() {
  return (
    <ErrorBoundary feature="Kitchen Display">
      <PermissionGuard permission="kitchen.view"fallback={<AccessDenied />}>
        <KitchenPageContent />
      </PermissionGuard>
    </ErrorBoundary>
  )
}
