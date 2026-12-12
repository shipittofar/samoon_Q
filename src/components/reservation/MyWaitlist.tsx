'use client'

/**
 * The guest's places on waitlists, in their dashboard: where and when, their
 * place in line, and when a table is ready for them. They can leave any time.
 */
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { BellRing, Calendar, Clock, ListOrdered, Users } from 'lucide-react'
import { Card } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { useLeaveWaitlist, useMyWaitlist } from '@/hooks/waitlist'
import { useDateTime } from '@/i18n/hooks'
import { apiErrorMessage } from '@/services/superadmin.service'

export function MyWaitlist() {
  const t = useTranslations('dashboard.waitlist')
  const dt = useDateTime()
  const { data: entries = [] } = useMyWaitlist()
  const leave = useLeaveWaitlist()
  if (!entries.length) return null

  return (
    <section aria-labelledby="my-waitlist" className="space-y-3" data-testid="my-waitlist">
      <h2 id="my-waitlist" className="flex items-center gap-2 font-semibold text-[var(--fg)]">
        <ListOrdered className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        {t('title')}
      </h2>
      <ul className="space-y-3">
        {entries.map((e) => (
          <li key={e.id}>
            <Card
              className={`flex flex-wrap items-center gap-4 p-4 ${e.status === 'called' ? 'border-[var(--success)] bg-[var(--success-subtle)]' : ''}`}
              data-testid={`my-waitlist-${e.id}`}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="font-semibold text-[var(--fg)]">{e.branch_name}</p>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--fg-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    {dt.day(e.date, 'dateFull')}
                  </span>
                  {e.wanted_time && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {dt.clock(e.wanted_time)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('guests', { count: e.party_size })}
                  </span>
                </p>
                {e.status === 'called' ? (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--success-text)]" role="status">
                    <BellRing className="h-4 w-4" aria-hidden="true" />
                    {e.called_table_code ? t('readyAt', { table: e.called_table_code }) : t('ready')}
                  </p>
                ) : (
                  <p className="text-sm text-[var(--fg-muted)]">{t('place', { place: e.position })}</p>
                )}
              </div>
              <Button
                size="sm" variant="ghost" disabled={leave.isPending}
                onClick={() => leave.mutate(e.id, {
                  onSuccess: () => toast.success(t('left')),
                  onError: (err) => toast.error(apiErrorMessage(err, t('leaveFailed'))),
                })}
              >
                {t('leave')}
              </Button>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  )
}
