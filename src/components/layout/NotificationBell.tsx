'use client'

import { useState, useRef, useEffect } from 'react'
import { Bell, X, Check, Archive, Trash2, ExternalLink, AlertTriangle, Info, AlertCircle } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslations } from 'next-intl'
import { cn } from '@/utils'
import { Badge } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import {
  useNotificationSummary,
  useUnreadNotifications,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
  useArchiveNotification,
} from '@/hooks'
import { useOpenNotification } from '@/hooks/open-notification'
import { useLocalizedNumber } from '@/i18n/hooks'
import { notificationsPage } from '@/lib/notification-target'
import type { RichNotification, NotificationPriority } from '@/types/notification'

const PRIORITY_ICON: Record<NotificationPriority, React.ReactNode> = {
  low: <Info className="w-3.5 h-3.5 text-muted-foreground"/>,
  normal: <Info className="w-3.5 h-3.5 text-[var(--info-text)]"/>,
  high: <AlertTriangle className="w-3.5 h-3.5 text-[var(--rating)]"/>,
  urgent: <AlertCircle className="w-3.5 h-3.5 text-[var(--danger-text)]"/>,
}

const PRIORITY_DOT: Record<NotificationPriority, string> = {
  low: 'bg-muted-foreground',
  normal: 'bg-[var(--info)]',
  high: 'bg-[var(--warning)]',
  urgent: 'bg-[var(--danger)]',
}

function timeAgo(iso: string, formatRelativeTime: ReturnType<typeof useLocalizedNumber>['formatRelativeTime']): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60_000)
  if (mins < 1) return formatRelativeTime(0, 'second')
  if (mins < 60) return formatRelativeTime(-mins, 'minute')
  const hours = Math.floor(mins / 60)
  if (hours < 24) return formatRelativeTime(-hours, 'hour')
  return formatRelativeTime(-Math.floor(hours / 24), 'day')
}

interface NotifItemProps {
  notification: RichNotification
  onRead: (id: string) => void
  onArchive: (id: string) => void
  onOpen: (n: RichNotification) => void
}

function NotifItem({ notification, onRead, onArchive, onOpen }: NotifItemProps) {
  const t = useTranslations('notifications')
  const { formatRelativeTime } = useLocalizedNumber()
  return (
    <div
      className={cn(
        'group flex gap-3 px-4 py-3 hover:bg-muted/50 transition-colors border-b border-border last:border-0',
        notification.status === 'unread' && 'bg-[var(--info-subtle)]/30',
      )}
    >
      <div className="mt-1 flex-shrink-0">
        {PRIORITY_ICON[notification.priority]}
      </div>
      <button type="button" onClick={() => onOpen(notification)} className="flex-1 min-w-0 text-start">
        <div className="flex items-start justify-between gap-2">
          <p className={cn('text-sm truncate', notification.status === 'unread' && 'font-medium')}>
            {notification.title}
          </p>
          <span className="text-xs text-muted-foreground whitespace-nowrap flex-shrink-0">
            {timeAgo(notification.created_at, formatRelativeTime)}
          </span>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{notification.message}</p>
        {notification.deepLink && (
          <span className="inline-flex items-center gap-1 mt-1 text-xs text-primary group-hover:underline">
            {t('view')} <ExternalLink className="w-3 h-3"/>
          </span>
        )}
      </button>
      <div className="flex-shrink-0 flex flex-col gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
        {notification.status === 'unread' && (
          <button
            onClick={() => onRead(notification.id)}
            title={t('markRead')}
            className="p-1 rounded hover:bg-muted"
          >
            <Check className="w-3.5 h-3.5"/>
          </button>
        )}
        <button
          onClick={() => onArchive(notification.id)}
          title={t('archive')}
          className="p-1 rounded hover:bg-muted"
        >
          <Archive className="w-3.5 h-3.5"/>
        </button>
      </div>
    </div>
  )
}

interface NotificationBellProps {
  tenantId?: string
  branchId?: string
  className?: string
}

export function NotificationBell({ tenantId, branchId, className }: NotificationBellProps) {
  const t = useTranslations('notifications')
  const tc = useTranslations('common')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const { data: summary } = useNotificationSummary(tenantId, branchId)
  const { data: unreadPage } = useUnreadNotifications({ tenantId, branchId, pageSize: 8 })
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()
  const archive = useArchiveNotification()
  const openNotification = useOpenNotification()
  const pathname = usePathname()

  const unreadCount = summary?.unreadCount ?? 0
  const urgentCount = summary?.urgentCount ?? 0
  const notifications = unreadPage?.results ?? []

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  // On phones the panel is pinned to the screen edges just below the bell
  // instead of hanging off the bell (384px off a mid-row icon runs off-screen).
  // Both possible containing blocks (the viewport, or the fixed full-width
  // header once backdrop-blur applies) start at the viewport's top-left, so
  // the bell's viewport bottom works as the panel's top in either case.
  const [panelTop, setPanelTop] = useState(72)
  useEffect(() => {
    if (!open) return
    function measure() {
      const rect = ref.current?.getBoundingClientRect()
      if (rect) setPanelTop(Math.round(rect.bottom + 8))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [open])

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? t('bellWithUnreadAria', { count: unreadCount }) : t('title')}
        className={cn(
          'relative p-2 rounded-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open && 'bg-muted',
        )}
      >
        <Bell className="w-5 h-5"/>
        {unreadCount > 0 && (
          <span
            className={cn(
              'absolute -top-0.5 -end-0.5 flex items-center justify-center text-[10px] font-bold text-white rounded-full min-w-[16px] h-4 px-0.5',
              urgentCount > 0 ? 'bg-[var(--danger)]' : 'bg-[var(--info)]',
            )}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            style={{ '--bell-panel-top': `${panelTop}px` } as React.CSSProperties}
            className={cn(
              'flex flex-col bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden',
              // Larger screens: the usual dropdown under the bell.
              'absolute end-0 top-full mt-2 w-96 max-h-[480px]',
              // Phones: full width minus a small gutter, just under the bell.
              // A 384px panel hung off a mid-row icon ran off the screen.
              // `!` because the build turns end-0 into :lang()-qualified
              // left/right rules that outrank a plain class.
              'max-sm:fixed max-sm:mt-0 max-sm:w-auto max-sm:left-2! max-sm:right-2!',
              'max-sm:top-[var(--bell-panel-top)] max-sm:max-h-[calc(100dvh-var(--bell-panel-top)-0.5rem)]',
            )}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
              {/* Wraps on narrow screens so the actions and close button stay visible. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                <Bell className="w-4 h-4 shrink-0"/>
                <span className="font-semibold text-sm whitespace-nowrap">{t('title')}</span>
                {unreadCount > 0 && (
                  <Badge variant="info"className="text-xs whitespace-nowrap">
                    {t('unreadCount', { count: unreadCount })}
                  </Badge>
                )}
                {urgentCount > 0 && (
                  <Badge variant="danger"className="text-xs whitespace-nowrap">
                    {t('urgentCount', { count: urgentCount })}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => markAll.mutate({ tenantId, branchId })}
                    className="text-xs h-7"
                  >
                    {t('markAllRead')}
                  </Button>
                )}
                <button onClick={() => setOpen(false)} aria-label={tc('close')} className="p-1 rounded hover:bg-muted">
                  <X className="w-4 h-4"/>
                </button>
              </div>
            </div>

            {/* List */}
            <div className="overflow-y-auto flex-1 scrollbar-thin">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Bell className="w-8 h-8 mb-2 opacity-30"/>
                  <p className="text-sm">{t('noUnreadNotifications')}</p>
                </div>
              ) : (
                notifications.map((n) => (
                  <NotifItem
                    key={n.id}
                    notification={n}
                    onRead={(id) => markRead.mutate(id)}
                    onArchive={(id) => archive.mutate(id)}
                    onOpen={(item) => {
                      setOpen(false)
                      void openNotification(item)
                    }}
                  />
                ))
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-border px-4 py-2.5">
              <Link
                href={notificationsPage(pathname)}
                onClick={() => setOpen(false)}
                className="flex items-center justify-center gap-1.5 text-sm text-primary hover:underline"
              >
                {t('viewAllNotifications')} <ExternalLink className="w-3.5 h-3.5"/>
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
