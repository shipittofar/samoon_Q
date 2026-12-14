'use client'

import { useTranslations } from 'next-intl'
import { useWebSocketStatus } from '@/hooks'

// ── RealtimeConnectionStatus ─────────────────────────────────────────────────

export function RealtimeConnectionStatus() {
  const t = useTranslations('console')
  const status = useWebSocketStatus()
  const connected = status === 'connected'
  const connecting = status === 'connecting' || status === 'reconnecting'

  const label = connected ? t('connectionLive') : connecting ? t('connectionConnecting') : t('connectionOffline')
  const color = connected
    ? 'bg-[var(--success)]'
    : connecting
    ? 'bg-[var(--warning)] animate-pulse'
    : 'bg-[var(--danger)]'

  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span className={`w-2 h-2 rounded-full ${color}`} />
      <span className="text-[var(--fg-muted)]">{label}</span>
    </div>
  )
}

// ── BranchContextIndicator ────────────────────────────────────────────────────

interface BranchContextIndicatorProps {
  branchId?: string
  branchName?: string
}

export function BranchContextIndicator({ branchId, branchName }: BranchContextIndicatorProps) {
  const t = useTranslations('console')
  if (!branchId) {
    return (
      <span className="text-xs bg-[var(--chart-5)]/10 text-[var(--chart-5)] border border-[var(--chart-5)]/30 rounded px-2 py-0.5">
        {t('allBranches')}
      </span>
    )
  }
  return (
    <span className="text-xs bg-[var(--info-subtle)] text-[var(--info-text)] border border-[var(--info-border)] rounded px-2 py-0.5">
      {branchName ?? branchId}
    </span>
  )
}
