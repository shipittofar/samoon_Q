import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { ALERT_KINDS, monitoringService, share, type ServerStatus } from '@/services/monitoring.service'
import { linePath, niceMax, TimeChart } from '@/components/superadmin/monitoring/TimeChart'
import { ServerStatusView } from '@/components/superadmin/monitoring/ServerStatusView'

const now = '2026-12-23T10:00:00Z'
const instance = (name: string, extra = {}) => ({
  name, status: 'up' as const, lastSeenAt: now, startedAt: now, version: 'abc1234', cpuPercent: 5, memory: 160 * 1024 ** 2,
  websockets: 2, requests10m: 40, errors10m: 0, avgMs10m: 80, ...extra,
})
const status = (extra: Partial<ServerStatus> = {}): ServerStatus => ({
  now, collectedAt: now, instances: [instance('web'), instance('web2')],
  server: {
    cpuPercent: 20, cpuCount: 4, load1: 0.5, memoryUsed: 2 * 1024 ** 3, memoryTotal: 8 * 1024 ** 3, diskUsed: 10, diskTotal: 100,
    dbConnections: 9, dbMaxConnections: 100, dbSize: 5 * 1024 ** 2, redisMemory: 1024 ** 2,
  },
  queues: [{ name: 'celery', waiting: 0, workerUp: true }, { name: 'heavy', waiting: 1, workerUp: true }],
  limits: { disk: 85, memory: 90, cpu: 90, dbConnections: 80, queue: 100 }, openAlerts: [], pastAlerts: [], ...extra,
})
const show = () => render(
  <NextIntlClientProvider locale="en" messages={en} timeZone="UTC"><ServerStatusView /></NextIntlClientProvider>,
)

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(monitoringService, 'history').mockResolvedValue({ stepSeconds: 600, instances: ['web', 'web2'], points: [] })
  vi.spyOn(monitoringService, 'routes').mockResolvedValue([])
})

describe('server status page', () => {
  it('says so when everything is healthy', async () => {
    vi.spyOn(monitoringService, 'status').mockResolvedValue(status())
    show()
    expect(await screen.findByText(en.monitoring.allWell)).toBeTruthy()
    expect(screen.getAllByText('web2').length).toBeGreaterThan(0)
  })

  it('shows a problem instead of "all is well"', async () => {
    vi.spyOn(monitoringService, 'status').mockResolvedValue(status({
      instances: [instance('web'), instance('web2', { status: 'down' })],
      openAlerts: [{ id: 1, kind: 'instance_down', subject: 'web2', data: {}, openedAt: now, closedAt: null }],
    }))
    show()
    expect(await screen.findByText(/Instance web2 is down/)).toBeTruthy()
    expect(screen.queryByText(en.monitoring.allWell)).toBeNull()
  })

  it('never passes old numbers for new ones', async () => {
    vi.spyOn(monitoringService, 'status').mockResolvedValue(status({ collectedAt: '2026-12-23T09:50:00Z' }))
    show()
    expect(await screen.findByText(/Background jobs have probably stopped/)).toBeTruthy()
    expect(screen.queryByText(en.monitoring.allWell)).toBeNull()
  })

  it('offers a retry when the first load fails', async () => {
    const load = vi.spyOn(monitoringService, 'status').mockRejectedValueOnce(new Error('x')).mockResolvedValue(status())
    show()
    fireEvent.click(await screen.findByText(en.superadmin.common.retry))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(en.monitoring.allWell)).toBeTruthy()
  })
})

describe('time chart', () => {
  it('breaks the line where nothing was measured', () => {
    expect(linePath([0, 10, null, 5], 10).match(/M/g)).toHaveLength(2)
    expect(niceMax(0)).toBe(1)
    expect(niceMax(37)).toBe(50)
    expect(niceMax(100)).toBe(100)
  })

  it('reads out every series at the crosshair, also with the keyboard', () => {
    render(
      <TimeChart
        title="Requests" times={['a', 'b']} emptyText="none" formatTick={(x) => x} formatTime={(x) => `at ${x}`} formatValue={(v) => `${v}/m`}
        series={[{ key: 'web', label: 'web', color: 'red', values: [1, 3] }, { key: 'web2', label: 'web2', color: 'blue', values: [2, null] }]}
      />,
    )
    fireEvent.keyDown(screen.getByRole('group', { name: 'Requests' }), { key: 'ArrowLeft' })
    const tip = screen.getByRole('status')
    expect(tip.textContent).toContain('at b')
    expect(tip.textContent).toContain('3/m')
    expect(tip.textContent).toContain('—')
  })
})

describe('texts and menu', () => {
  it('has the same strings in every language and a text for every alert', () => {
    const keys = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k]))
    const base = keys(en.monitoring).sort()
    expect(keys(fa.monitoring).sort()).toEqual(base)
    expect(keys(ar.monitoring).sort()).toEqual(base)
    for (const l of [en, fa, ar]) {
      expect(l.superadmin.nav.monitoring).toBeTruthy()
      for (const kind of ALERT_KINDS) expect(l.monitoring.alert[kind]).toBeTruthy()
    }
  })

  it('is in the superuser menu', () => {
    expect(readFileSync(resolve(__dirname, '../components/superadmin/SuperuserNav.tsx'), 'utf8')).toContain("'/console/platform/monitoring'")
  })

  it('knows unmeasured from zero', () => {
    expect(share(null, 10)).toBeNull()
    expect(share(0, 10)).toBe(0)
  })
})
