'use client'

/**
 * Platform superuser: is the server all right? Problems first, then the two
 * backend instances, the server and its services, history, and the API
 * routes worth looking at. Only shows; changes nothing.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle2, Cpu, Database, HardDrive, ListChecks, MemoryStick, Server } from 'lucide-react'
import { Badge, Card, Ltr, Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { ErrorBox, PageHeader } from '@/components/superadmin/shared'
import { TimeChart } from '@/components/superadmin/monitoring/TimeChart'
import { useDateTime } from '@/i18n/hooks'
import { formatNumber } from '@/i18n/runtime'
import { cn } from '@/utils'
import {
  ALERT_KINDS,
  monitoringService,
  share,
  type MonitoredInstance,
  type MonitoringAlert,
  type MonitoringRange,
  type RouteOrder,
  type RouteStats,
  type ServerHistory,
  type ServerStatus,
} from '@/services/monitoring.service'

const STATUS_EVERY = 15_000
const HISTORY_EVERY = 60_000
/** The collector runs every minute; older numbers are not "now" any more. */
const STALE_MS = 3 * 60_000
const RANGES: MonitoringRange[] = ['24h', '7d']
const ORDERS: RouteOrder[] = ['slow', 'errors', 'busy']
const SERIES_COLORS = ['var(--series-1)', 'var(--series-2)']

/** Runs now and then every `ms`, but not while the tab is in the background. */
function usePolling(run: () => void, ms: number) {
  useEffect(() => {
    run()
    const timer = setInterval(() => { if (!document.hidden) run() }, ms)
    const onShow = () => { if (!document.hidden) run() }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [run, ms])
}

function useUnits() {
  const { locale } = useDateTime()
  const t = useTranslations('monitoring')
  const n = (v: number, digits = 0) => formatNumber(locale, v, { maximumFractionDigits: digits })
  return {
    n,
    percent: (v: number) => t('unit.percent', { value: n(v) }),
    ms: (v: number) => (v >= 1000 ? t('unit.seconds', { value: n(v / 1000, 1) }) : t('unit.ms', { value: n(v) })),
    bytes: (v: number) =>
      v >= 1024 ** 3 ? t('unit.gb', { value: n(v / 1024 ** 3, 1) }) : t('unit.mb', { value: n(v / 1024 ** 2) }),
  }
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-[var(--fg-muted)]">{label}</dt>
      <dd className="text-end font-medium tabular-nums text-[var(--fg)]">{children}</dd>
    </div>
  )
}

function useAlertText() {
  const t = useTranslations('monitoring')
  const { n } = useUnits()
  return (a: MonitoringAlert) =>
    (ALERT_KINDS as readonly string[]).includes(a.kind)
      ? t(`alert.${a.kind}`, { subject: a.subject, percent: n(a.data.percent ?? 0, 1), count: n(a.data.count ?? 0) })
      : a.kind
}

function InstanceCard({ instance: i }: { instance: MonitoredInstance }) {
  const t = useTranslations('monitoring')
  const dt = useDateTime()
  const u = useUnits()
  return (
    <Card padding="sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
          <Server className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
          <Ltr>{i.name}</Ltr>
        </h3>
        <Badge variant={i.status === 'up' ? 'success' : i.status === 'down' ? 'danger' : 'secondary'}>
          {t(`status.${i.status}`)}
        </Badge>
      </div>
      <dl className="divide-y divide-[var(--border)]">
        {i.status === 'up' ? (
          <>
            <Row label={t('instance.requests')}>{u.n(i.requests10m)}</Row>
            <Row label={t('instance.errors')}>{u.n(i.errors10m)}</Row>
            <Row label={t('instance.avg')}>{i.avgMs10m === null ? '—' : u.ms(i.avgMs10m)}</Row>
            <Row label={t('instance.cpu')}>{i.cpuPercent === null ? '—' : u.percent(i.cpuPercent)}</Row>
            <Row label={t('instance.memory')}>{i.memory === null ? '—' : u.bytes(i.memory)}</Row>
            <Row label={t('instance.websockets')}>{i.websockets === null ? '—' : u.n(i.websockets)}</Row>
            <Row label={t('instance.started')}>{i.startedAt ? dt.relative(i.startedAt) : '—'}</Row>
          </>
        ) : (
          <Row label={t('instance.lastSeen')}>{i.lastSeenAt ? dt.relative(i.lastSeenAt) : t('never')}</Row>
        )}
        {i.version && <Row label={t('instance.version')}><Ltr className="font-mono text-xs">{i.version}</Ltr></Row>}
      </dl>
    </Card>
  )
}

function Meter({ icon: Icon, label, value, limit, detail }: {
  icon: typeof Cpu
  label: string
  value: number | null
  limit: number
  detail: string
}) {
  const t = useTranslations('monitoring')
  const u = useUnits()
  const over = value !== null && value >= limit
  return (
    <Card padding="sm">
      <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </div>
      <p className="mt-1 flex items-center gap-2 text-2xl font-semibold text-[var(--fg)]">
        {value === null ? '—' : u.percent(value)}
        {over && <AlertTriangle className="h-5 w-5 text-[var(--danger-text)]" role="img" aria-label={t('overLimit')} />}
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border)]" aria-hidden="true">
        <div
          className={cn('h-full rounded-full', over ? 'bg-[var(--danger)]' : 'bg-[var(--series-1)]')}
          style={{ width: `${Math.min(value ?? 0, 100)}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-[var(--fg-muted)]">{detail}</p>
    </Card>
  )
}

function Choice<T extends string>({ value, options, onChange, label, text }: {
  value: T
  options: readonly T[]
  onChange: (value: T) => void
  label: string
  text: (value: T) => string
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <Button key={o} size="sm" variant={o === value ? 'default' : 'secondary'} aria-pressed={o === value} onClick={() => onChange(o)}>
          {text(o)}
        </Button>
      ))}
    </div>
  )
}

function Charts({ history }: { history: ServerHistory }) {
  const t = useTranslations('monitoring')
  const dt = useDateTime()
  const u = useUnits()
  const { points, instances, stepSeconds } = history
  const common = {
    times: points.map((p) => p.at),
    formatTime: (iso: string) => dt.format(iso),
    formatTick: (iso: string) =>
      dt.format(iso, stepSeconds >= 3600 ? { month: 'short', day: 'numeric' } : { hour: '2-digit', minute: '2-digit' }),
    emptyText: t('noHistory'),
  }
  const one = (key: 'cpu' | 'memory' | 'avgMs' | 'errors' | 'queue') => [
    { key, label: t(`chart.${key}`), color: SERIES_COLORS[0], values: points.map((p) => p[key]) },
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card padding="sm">
        <TimeChart
          {...common} title={t('chart.requests')} formatValue={(v) => u.n(v, 1)}
          series={instances.map((name, i) => ({
            key: name, label: name, color: SERIES_COLORS[i % SERIES_COLORS.length],
            values: points.map((p) => (p.requests ? p.requests[name] ?? 0 : null)),
          }))}
        />
      </Card>
      <Card padding="sm"><TimeChart {...common} title={t('chart.avgMs')} formatValue={u.ms} series={one('avgMs')} /></Card>
      <Card padding="sm"><TimeChart {...common} title={t('chart.errors')} formatValue={(v) => u.n(v, 1)} series={one('errors')} /></Card>
      <Card padding="sm"><TimeChart {...common} title={t('chart.cpu')} max={100} formatValue={u.percent} series={one('cpu')} /></Card>
      <Card padding="sm"><TimeChart {...common} title={t('chart.memory')} max={100} formatValue={u.percent} series={one('memory')} /></Card>
      <Card padding="sm"><TimeChart {...common} title={t('chart.queue')} formatValue={(v) => u.n(v, 1)} series={one('queue')} /></Card>
    </div>
  )
}

function Routes({ range }: { range: MonitoringRange }) {
  const t = useTranslations('monitoring')
  const u = useUnits()
  const [order, setOrder] = useState<RouteOrder>('slow')
  const [rows, setRows] = useState<RouteStats[] | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    let current = true
    setFailed(false)
    monitoringService.routes(range, order)
      .then((r) => { if (current) setRows(r) })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [range, order])
  useEffect(load, [load])

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-[var(--fg)]">{t('routes.title')}</h2>
        <Choice value={order} options={ORDERS} onChange={setOrder} label={t('routes.order')} text={(o) => t(`routes.by.${o}`)} />
      </div>
      {failed ? <ErrorBox message={t('loadFailed')} onRetry={load} /> : !rows ? <Skeleton className="h-40 w-full rounded-2xl" /> : rows.length === 0 ? (
        <Card padding="sm"><p className="text-sm text-[var(--fg-muted)]">{t(order === 'errors' ? 'routes.noErrors' : 'routes.empty')}</p></Card>
      ) : (
        <Card padding="none" className="card-table-frame overflow-hidden">
          <div className="card-table-frame overflow-x-auto">
            <table className="card-table w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs text-[var(--fg-muted)]">
                  {(['route', 'requests', 'errors', 'avg', 'max'] as const).map((c) => (
                    <th key={c} scope="col" className="px-4 py-3 text-start font-medium">{t(`routes.${c}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.method} ${r.route}`} className="border-b border-[var(--border)] last:border-0">
                    <td data-card="title" className="px-4 py-3">
                      <Ltr className="break-all font-mono text-xs text-[var(--fg)]">{`${r.method} ${r.route}`}</Ltr>
                    </td>
                    <td data-label={t('routes.requests')} className="px-4 py-3 tabular-nums">{u.n(r.requests)}</td>
                    <td data-label={t('routes.errors')} className="px-4 py-3 tabular-nums">{u.n(r.errors)}</td>
                    <td data-label={t('routes.avg')} className="px-4 py-3 tabular-nums">{u.ms(r.avgMs)}</td>
                    <td data-label={t('routes.max')} className="px-4 py-3 tabular-nums">{u.ms(r.maxMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  )
}

export function ServerStatusView() {
  const t = useTranslations('monitoring')
  const dt = useDateTime()
  const u = useUnits()
  const alertText = useAlertText()
  const [status, setStatus] = useState<ServerStatus | null>(null)
  const [failed, setFailed] = useState(false)
  const [range, setRange] = useState<MonitoringRange>('24h')
  const [history, setHistory] = useState<ServerHistory | null>(null)
  const [historyFailed, setHistoryFailed] = useState(false)
  const wanted = useRef(range)

  const loadStatus = useCallback(() => {
    monitoringService.status()
      .then((s) => { setStatus(s); setFailed(false) })
      .catch(() => setFailed(true))
  }, [])
  const loadHistory = useCallback(() => {
    wanted.current = range
    monitoringService.history(range)
      .then((h) => { if (wanted.current === range) { setHistory(h); setHistoryFailed(false) } })
      .catch(() => { if (wanted.current === range) setHistoryFailed(true) })
  }, [range])
  usePolling(loadStatus, STATUS_EVERY)
  usePolling(loadHistory, HISTORY_EVERY)

  const s = status?.server ?? null
  const stale = !!status && (!status.collectedAt || Date.parse(status.now) - Date.parse(status.collectedAt) > STALE_MS)
  const versions = new Set(status?.instances.filter((i) => i.status === 'up' && i.version).map((i) => i.version))
  const well = !!status && !stale && status.openAlerts.length === 0 && status.instances.every((i) => i.status === 'up')

  return (
    <div className="space-y-6 [--series-1:#2563eb] [--series-2:#b45309] dark:[--series-1:#338ced] dark:[--series-2:#d28e05]">
      <PageHeader title={t('title')} subtitle={t('subtitle')} />

      {/* Old numbers stay on screen, but never pass for new ones. */}
      {failed && <ErrorBox message={t(status ? 'refreshFailed' : 'loadFailed')} onRetry={loadStatus} />}
      {!status && !failed && <Skeleton className="h-64 w-full rounded-2xl" />}

      {status && (
        <>
          <section aria-live="polite" className="space-y-2">
            {well && !failed && (
              <Card padding="sm" className="flex items-center gap-2 text-sm text-[var(--fg)]">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
                {t('allWell')}
              </Card>
            )}
            {status.openAlerts.map((a) => (
              <div key={a.id} className="flex items-start gap-2 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-4 text-sm text-[var(--danger-text)]">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{alertText(a)} <span className="opacity-80">({t('since', { time: dt.relative(a.openedAt) })})</span></span>
              </div>
            ))}
            {stale && (
              <div className="flex items-start gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-subtle)] p-4 text-sm text-[var(--warning-text)]">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{status.collectedAt ? t('stale', { time: dt.relative(status.collectedAt) }) : t('notCollected')}</span>
              </div>
            )}
            {versions.size > 1 && (
              <Card padding="sm" className="text-sm text-[var(--fg)]">{t('versionsDiffer')}</Card>
            )}
          </section>

          <section>
            <h2 className="mb-1 text-base font-semibold text-[var(--fg)]">{t('instance.title')}</h2>
            <p className="mb-3 text-xs text-[var(--fg-muted)]">{t('instance.hint')}</p>
            <div className="grid gap-3 md:grid-cols-2">
              {status.instances.map((i) => <InstanceCard key={i.name} instance={i} />)}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-base font-semibold text-[var(--fg)]">{t('server.title')}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Meter
                icon={Cpu} label={t('server.cpu')} value={s?.cpuPercent ?? null} limit={status.limits.cpu}
                detail={s?.cpuCount ? t('server.cores', { count: s.cpuCount, value: u.n(s.cpuCount), load: u.n(s.load1 ?? 0, 2) }) : '—'}
              />
              <Meter
                icon={MemoryStick} label={t('server.memory')} value={s ? share(s.memoryUsed, s.memoryTotal) : null} limit={status.limits.memory}
                detail={s?.memoryUsed && s.memoryTotal ? t('server.of', { used: u.bytes(s.memoryUsed), total: u.bytes(s.memoryTotal) }) : '—'}
              />
              <Meter
                icon={HardDrive} label={t('server.disk')} value={s ? share(s.diskUsed, s.diskTotal) : null} limit={status.limits.disk}
                detail={s?.diskUsed && s.diskTotal ? t('server.of', { used: u.bytes(s.diskUsed), total: u.bytes(s.diskTotal) }) : '—'}
              />
              <Meter
                icon={Database} label={t('server.db')} value={s ? share(s.dbConnections, s.dbMaxConnections) : null} limit={status.limits.dbConnections}
                detail={s?.dbConnections != null && s.dbMaxConnections ? t('server.of', { used: u.n(s.dbConnections), total: u.n(s.dbMaxConnections) }) : '—'}
              />
            </div>
            <Card padding="sm" className="mt-3">
              <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
                <ListChecks className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
                {t('services.title')}
              </h3>
              <dl className="divide-y divide-[var(--border)]">
                {status.queues.map((q) => (
                  <div key={q.name} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <dt className="text-[var(--fg-muted)]">{t.has(`queue.${q.name}`) ? t(`queue.${q.name}`) : q.name}</dt>
                    <dd className="flex items-center gap-3 text-[var(--fg)]">
                      <span className="tabular-nums">{q.waiting === null ? '—' : t('services.waiting', { count: q.waiting, value: u.n(q.waiting) })}</span>
                      <Badge variant={q.workerUp === null ? 'secondary' : q.workerUp ? 'success' : 'danger'}>
                        {t(`status.${q.workerUp === null ? 'unknown' : q.workerUp ? 'up' : 'down'}`)}
                      </Badge>
                    </dd>
                  </div>
                ))}
                <Row label={t('services.dbSize')}>{s?.dbSize != null ? u.bytes(s.dbSize) : '—'}</Row>
                <Row label={t('services.redis')}>{s?.redisMemory != null ? u.bytes(s.redisMemory) : '—'}</Row>
              </dl>
            </Card>
          </section>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-[var(--fg)]">{t('history')}</h2>
        <Choice value={range} options={RANGES} onChange={setRange} label={t('period')} text={(r) => t(`range.${r}`)} />
      </div>
      {historyFailed && <ErrorBox message={t('loadFailed')} onRetry={loadHistory} />}
      {history ? <Charts history={history} /> : !historyFailed && <Skeleton className="h-64 w-full rounded-2xl" />}

      <Routes range={range} />

      {status && status.pastAlerts.length > 0 && (
        <section>
          <h2 className="mb-3 text-base font-semibold text-[var(--fg)]">{t('pastAlerts')}</h2>
          <Card padding="sm">
            <ul className="divide-y divide-[var(--border)] text-sm">
              {status.pastAlerts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span className="text-[var(--fg)]">{alertText(a)}</span>
                  <span className="text-xs text-[var(--fg-muted)]">
                    {t('fromTo', { from: dt.format(a.openedAt), to: a.closedAt ? dt.format(a.closedAt) : '' })}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  )
}
