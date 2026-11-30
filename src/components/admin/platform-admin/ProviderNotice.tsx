'use client'

/**
 * Notice on the provider modules of /platform-admin. Their choices are stored
 * but nothing reads them yet: sending uses the server settings (backend .env:
 * FCM_SERVICE_ACCOUNT_JSON, EMAIL_*), and there is no SMS provider or social
 * sign-in yet. Shows what the server is actually set up to send.
 */
import { useTranslations } from 'next-intl'
import { Info } from 'lucide-react'
import { useLiveStats } from '@/platform-admin/use-live-stats'

const CHANNEL_BY_MODULE: Record<string, 'push' | 'email' | 'sms'> = {
  'platform.email_providers': 'email',
  'platform.sms_providers': 'sms',
  'platform.push_providers': 'push',
}
export const PROVIDER_NOTICE_MODULES = [...Object.keys(CHANNEL_BY_MODULE), 'platform.oauth_providers']

function DeliveryNotice({ channel }: { channel: 'push' | 'email' | 'sms' }) {
  const t = useTranslations('console.providerNotice')
  const tw = useTranslations('platformWidgets')
  const live = useLiveStats()
  const status =
    live.status === 'ready'
      ? (live.data.delivery[channel] ? tw('configured') : tw('notConfigured'))
      : live.status === 'error' ? tw('unavailable') : tw('loading')
  const ready = live.status === 'ready' && live.data.delivery[channel]
  return (
    <>
      <p>{t(`delivery.${channel}`)}</p>
      <p className="mt-1 font-medium">
        {t('serverStatus')}{' '}
        <span className={ready ? 'text-[var(--success-text)]' : 'text-[var(--warning-text)]'}>{status}</span>
      </p>
    </>
  )
}

export function ProviderNotice({ moduleId }: { moduleId: string }) {
  const t = useTranslations('console.providerNotice')
  const channel = CHANNEL_BY_MODULE[moduleId]
  if (!channel && moduleId !== 'platform.oauth_providers') return null
  return (
    <div
      role="note"
      className="mt-4 flex gap-2.5 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-subtle)] p-3 text-sm text-[var(--fg)]"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-text)]" aria-hidden="true" />
      <div>{channel ? <DeliveryNotice channel={channel} /> : <p>{t('oauth')}</p>}</div>
    </div>
  )
}
