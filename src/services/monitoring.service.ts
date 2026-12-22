/**
 * Server status for platform superusers (backend monitoring app). Read-only:
 * the backend offers no way to restart or change anything from here.
 */
import api from './axios.instance'

export type MonitoringRange = '24h' | '7d'
export type RouteOrder = 'slow' | 'errors' | 'busy'
export type InstanceStatus = 'up' | 'down' | 'unknown'

export const ALERT_KINDS = [
  'instance_down', 'worker_down', 'collector_down', 'disk_full', 'memory_high',
  'cpu_high', 'db_connections_high', 'queue_long', 'errors_high',
] as const

export interface MonitoredInstance {
  name: string
  status: InstanceStatus
  lastSeenAt: string | null
  startedAt: string | null
  version: string
  /** Share of one CPU core. */
  cpuPercent: number | null
  memory: number | null
  websockets: number | null
  requests10m: number
  errors10m: number
  avgMs10m: number | null
}

export interface MonitoringAlert {
  id: number
  kind: string
  subject: string
  data: { percent?: number; count?: number }
  openedAt: string
  closedAt: string | null
}

export interface ServerNumbers {
  cpuPercent: number | null
  cpuCount: number | null
  load1: number | null
  memoryUsed: number | null
  memoryTotal: number | null
  diskUsed: number | null
  diskTotal: number | null
  dbConnections: number | null
  dbMaxConnections: number | null
  dbSize: number | null
  redisMemory: number | null
}

export interface ServerStatus {
  now: string
  collectedAt: string | null
  instances: MonitoredInstance[]
  server: ServerNumbers | null
  queues: { name: string; waiting: number | null; workerUp: boolean | null }[]
  /** Percentages (queue: jobs) from which an alert is sent. */
  limits: { disk: number; memory: number; cpu: number; dbConnections: number; queue: number }
  openAlerts: MonitoringAlert[]
  pastAlerts: MonitoringAlert[]
}

export interface HistoryPoint {
  at: string
  cpu: number | null
  memory: number | null
  queue: number | null
  dbConnections: number | null
  /** Requests per minute by instance; null when nothing was measured. */
  requests: Record<string, number> | null
  errors: number | null
  avgMs: number | null
}

export interface ServerHistory {
  stepSeconds: number
  instances: string[]
  points: HistoryPoint[]
}

export interface RouteStats {
  method: string
  route: string
  requests: number
  errors: number
  avgMs: number
  maxMs: number
}

export const monitoringService = {
  status: () => api.get<ServerStatus>('/superadmin/monitoring/').then((r) => r.data),
  history: (range: MonitoringRange) =>
    api.get<ServerHistory>('/superadmin/monitoring/history/', { params: { range } }).then((r) => r.data),
  routes: (range: MonitoringRange, order: RouteOrder) =>
    api.get<{ results: RouteStats[] }>('/superadmin/monitoring/routes/', { params: { range, order } }).then((r) => r.data.results),
}

/** Used share in percent, or null when it was not measured. */
export function share(used: number | null, total: number | null): number | null {
  return used === null || !total ? null : (100 * used) / total
}
