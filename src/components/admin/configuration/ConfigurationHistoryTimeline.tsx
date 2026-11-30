'use client'

/**
 * ConfigurationHistoryTimeline — P9.3 Phase K (Framework Improvement)
 *
 * Full audit timeline for one field — who/when/old/new, filter/search, and
 * a rollback action — reused by the Inspector's History tab and the
 * toolbar's History drawer alike. Generic: it reads `configurationAudit.
 * listForField(fieldId)`and writes back through the one sanctioned
 * `configurationService.updateField()` path, exactly like every other
 * write in the Studio (no second persistence mechanism for rollback).
 */
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { RotateCcw, Search } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { Button } from '@/components/ui/Button'
import { configurationAudit, configurationService } from '@/config'
import type { ConfigActor, ConfigAuditEntry } from '@/config'
import toast from 'react-hot-toast'
import { saveConfigChanges } from '@/config/platform-overrides-client'
import { apiErrorMessage } from '@/services/superadmin.service'

export function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

/**
 * Writes an audit entry's `previousValue` back through
 * `configurationService.updateField()` — the one rollback implementation
 * shared by this timeline and the Studio toolbar's module-wide history
 * drawer, so "roll back a change" is defined exactly once (Rule 3).
 * Platform- and business-level values are saved to Django first; if that fails nothing
 * changes and the promise rejects.
 */
export async function rollbackAuditEntry(entry: ConfigAuditEntry, actor: ConfigActor): Promise<void> {
  const reason = `Rollback to the value before ${formatTimestamp(entry.timestamp)}`
  if (entry.level === 'platform' || entry.level === 'tenant') {
    await saveConfigChanges([{ fieldId: entry.fieldId, value: entry.previousValue }], reason, {
      tenantId: entry.scope.tenantId,
    })
  }
  configurationService.updateField({
    fieldId: entry.fieldId,
    value: entry.previousValue,
    level: entry.level,
    scope: entry.scope,
    actor,
    reason,
  })
}

/** Runs a rollback from a click handler: shows the server's error instead of throwing. */
export async function rollbackAuditEntryWithFeedback(entry: ConfigAuditEntry, actor: ConfigActor): Promise<boolean> {
  try {
    await rollbackAuditEntry(entry, actor)
    return true
  } catch (err) {
    toast.error(apiErrorMessage(err, err instanceof Error ? err.message : 'Rollback failed.'))
    return false
  }
}

export interface ConfigurationHistoryTimelineProps {
  fieldId: string
  actor: ConfigActor
  canEdit: boolean
  onRolledBack?: (entry: ConfigAuditEntry) => void
}

export function ConfigurationHistoryTimeline({ fieldId, actor, canEdit, onRolledBack }: ConfigurationHistoryTimelineProps) {
  const t = useTranslations('console')
  const [query, setQuery] = useState('')
  const [rollingBackId, setRollingBackId] = useState<string | null>(null)
  const allEntries = configurationAudit.listForField(fieldId)

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allEntries
    return allEntries.filter((e) =>
      e.actorName.toLowerCase().includes(q) ||
      (e.reason ?? '').toLowerCase().includes(q) ||
      e.level.toLowerCase().includes(q),
    )
  }, [allEntries, query])

  async function rollback(entry: ConfigAuditEntry) {
    setRollingBackId(entry.id)
    try {
      if (await rollbackAuditEntryWithFeedback(entry, actor)) onRolledBack?.(entry)
    } finally {
      setRollingBackId(null)
    }
  }

  if (allEntries.length === 0) {
    return (
      <EmptyState
        icon={<RotateCcw className="h-6 w-6"/>}
        title={t('noHistoryYetTitle')}
        description={t('noHistoryYetFieldDesc')}
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-muted)]"aria-hidden="true"/>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('filterHistoryPlaceholder')}
          aria-label={t('filterHistoryAria')}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] py-1.5 ps-8 pe-3 text-xs text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40"
        />
      </div>

      {entries.length === 0 ? (
        <EmptyState title={t('noMatchingHistoryTitle')} description={t('nothingMatchesQuery', { query })} />
      ) : (
        <ol className="space-y-2 border-s border-[var(--border)] ps-4">
          {entries.map((entry) => (
            <li key={entry.id} className="relative text-xs">
              <span className="absolute -start-[19px] top-1.5 h-2 w-2 rounded-full bg-[var(--accent)]"aria-hidden="true"/>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[var(--fg)]">
                    <span className="font-medium">{entry.actorName}</span> {t('changedThisAt')} <span className="capitalize">{entry.level}</span> {t('levelSuffix')}
                  </p>
                  <p className="mt-0.5 font-mono text-[var(--fg-muted)]">
                    {JSON.stringify(entry.previousValue)} <span className="flip-rtl" aria-hidden="true">→</span> {JSON.stringify(entry.newValue)}
                  </p>
                  {entry.reason && <p className="mt-0.5 italic text-[var(--fg-muted)]">“{entry.reason}”</p>}
                  <p className="mt-0.5 text-[10px] text-[var(--fg-muted)] opacity-70">{formatTimestamp(entry.timestamp)}</p>
                </div>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => rollback(entry)}
                    disabled={rollingBackId === entry.id}
                    aria-label={t('rollbackToValueFromAria', { date: formatTimestamp(entry.timestamp) })}
                    className="shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5"/>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
