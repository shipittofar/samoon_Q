/**
 * Guests choose their table on the floor plan: free tables are lit and
 * pickable (mouse and keyboard), the others are not; the list stays as an
 * alternative, and the map is used only when the plan has every free table.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React, { useState } from 'react'
import en from '@/i18n/locales/en.json'
import type { PlanFloor, PlanTable } from '@/types/floor-plan'
import type { FreeTable } from '@/services/reservation-tables.service'

const h = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, put: vi.fn(), post: vi.fn(), patch: vi.fn() } }))

const withIntl = (ui: React.ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
    </QueryClientProvider>
  )
}

const table = (code: string, x: number, y: number, over: Partial<PlanTable> = {}): PlanTable => ({
  id: `id-${code}`, area_id: null, kind: 'table', shape: 'square', code, name: '', seats: 4, min_party: 1,
  max_party: 4, bookable: true, tags: [], x, y, width: 90, height: 90, rotation: 0, ...over,
})
const floor = (id: string, name: string, tables: PlanTable[]): PlanFloor => ({
  id, name, level: 0, width_cm: 1200, height_cm: 800, areas: [], tables, fixtures: [],
})
const free = (code: string, over: Partial<FreeTable> = {}): FreeTable => ({
  id: `id-${code}`, code, name: '', kind: 'table', seats: 4, tags: [], floor_name: 'Ground', area_name: '', ...over,
})

const GROUND = floor('f1', 'Ground', [table('T-1', 200, 200), table('T-2', 500, 200), table('T-3', 200, 500), table('T-4', 500, 500)])
const ROOF = floor('f2', 'Roof', [table('R-1', 300, 300)])

function Harness({ tables, initial = null }: { tables: FreeTable[]; initial?: string | null }) {
  const [value, setValue] = useState<string | null>(initial)
  return <Choice tables={tables} value={value} onChange={setValue} />
}
let Choice: React.ComponentType<{ tables: FreeTable[]; value: string | null; onChange: (id: string | null) => void }>

beforeAll(async () => {
  // Read when the services are first imported.
  vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
  const { TableChoice } = await import('@/components/reservation/TableChoice')
  Choice = (p) => <TableChoice {...p} loading={false} branchId="b1" />
}, 120_000)

beforeEach(() => {
  h.get.mockReset()
  h.get.mockResolvedValue({ data: { version: 1, updated_at: null, floors: [GROUND, ROOF] } })
})

describe('choosing a table on the map', () => {
  it('lights the free tables and picks one by click', async () => {
    render(withIntl(<Harness tables={[free('T-2', { tags: ['window'] }), free('T-3'), free('R-1')]} />))
    const map = await screen.findByTestId('table-map')
    expect(h.get).toHaveBeenCalledWith('/floor-plans/branches/b1/', { params: {} })
    const group = within(map).getByRole('radiogroup', { name: 'Ground: choose a free table' })
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual([
      'Table T-2, 4 seats, Ground, By the window', 'Table T-3, 4 seats, Ground',
    ])
    // Taken tables show but are not choices.
    expect(screen.getByTestId('map-taken-T-1')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByTestId('table-choice-chosen')).toHaveTextContent(en.reservation.table.noneChosen)
    await userEvent.click(screen.getByTestId('map-table-T-3'))
    expect(screen.getByTestId('map-table-T-3')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('table-choice-chosen')).toHaveTextContent('T-3')
    // Back to any free table.
    await userEvent.click(screen.getByTestId('table-choice-any'))
    expect(screen.getByTestId('map-table-T-3')).toHaveAttribute('aria-checked', 'false')
  })

  it('moves between free tables with the keyboard, in reading order', async () => {
    render(withIntl(<Harness tables={[free('T-4'), free('T-1'), free('T-2')]} />))
    await screen.findByTestId('table-map')
    // One tab stop: the first free table in reading order.
    const tabbable = screen.getAllByRole('radio').filter((r) => r.getAttribute('tabindex') === '0')
    expect(tabbable.map((r) => r.dataset.testid)).toEqual(['map-table-T-1'])
    const t1 = screen.getByTestId('map-table-T-1')
    t1.focus()
    fireEvent.keyDown(t1, { key: ' ' })
    expect(t1).toHaveAttribute('aria-checked', 'true')
    fireEvent.keyDown(t1, { key: 'ArrowRight' })
    expect(screen.getByTestId('map-table-T-2')).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(screen.getByTestId('map-table-T-2'))
    fireEvent.keyDown(screen.getByTestId('map-table-T-2'), { key: 'ArrowDown' })
    expect(screen.getByTestId('map-table-T-4')).toHaveAttribute('aria-checked', 'true')
    // Wraps around.
    fireEvent.keyDown(screen.getByTestId('map-table-T-4'), { key: 'ArrowRight' })
    expect(screen.getByTestId('map-table-T-1')).toHaveAttribute('aria-checked', 'true')
  })

  it('switches floors and opens on the chosen table’s floor', async () => {
    render(withIntl(<Harness tables={[free('T-1'), free('R-1')]} initial="id-R-1" />))
    await screen.findByTestId('table-map')
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tb) => tb.textContent)).toEqual(['Ground · 1 free', 'Roof · 1 free'])
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('map-table-R-1')).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(tabs[0])
    expect(screen.getByTestId('map-table-T-1')).toBeInTheDocument()
    expect(screen.queryByTestId('map-table-R-1')).not.toBeInTheDocument()
  })

  it('offers the list too, with the same choice', async () => {
    render(withIntl(<Harness tables={[free('T-1'), free('T-2')]} initial="id-T-2" />))
    await screen.findByTestId('table-map')
    await userEvent.click(screen.getByRole('button', { name: en.reservation.table.viewList }))
    expect(screen.queryByTestId('table-map')).not.toBeInTheDocument()
    expect(screen.getByTestId('table-choice-T-2')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: en.reservation.table.viewList })).toHaveAttribute('aria-pressed', 'true')
  })

  it('uses the list when the plan lacks a free table, or cannot be read', async () => {
    const { unmount } = render(withIntl(<Harness tables={[free('T-1'), free('X-9')]} />))
    await waitFor(() => expect(h.get).toHaveBeenCalled())
    await screen.findByTestId('table-choice-X-9')
    expect(screen.queryByTestId('table-map')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.reservation.table.viewMap })).not.toBeInTheDocument()
    unmount()
    h.get.mockRejectedValue(new Error('offline'))
    render(withIntl(<Harness tables={[free('T-1')]} />))
    expect(await screen.findByTestId('table-choice-T-1')).toBeInTheDocument()
    expect(screen.queryByTestId('table-map')).not.toBeInTheDocument()
  })

  it('reads the plan as soon as the branch is known, so the map is ready when free tables arrive', async () => {
    render(withIntl(<Harness tables={[]} />))
    await waitFor(() => expect(h.get).toHaveBeenCalled())
    expect(screen.queryByTestId('table-map')).toBeNull()
  })
})

describe('map helpers', () => {
  it('reading order goes by rows, then left to right', async () => {
    const { readingOrder, mapFloors } = await import('@/components/reservation/TableMap')
    const rows = readingOrder([table('C', 100, 520), table('B', 900, 210), table('A', 300, 190)])
    expect(rows.map((t) => t.code)).toEqual(['A', 'B', 'C'])
    const empty = floor('f0', 'Empty', [])
    const { shown, start } = mapFloors([empty, GROUND, ROOF], new Set(['id-R-1']), null)
    expect(shown.map((f) => f.id)).toEqual(['f1', 'f2'])
    expect(start?.id).toBe('f2')
  })
})

describe('mock restaurant branches', () => {
  it('start with a valid plan holding the fixed mock tables, which guests are offered', async () => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'true')
    const { floorPlanService, mockPlanTablesFor } = await import('@/services/floor-plan.service')
    const { MOCK_TABLES } = await import('@/lib/mock-reservation-tables')
    const { layoutIssues } = await import('@/lib/floor-plan/editor')
    const plan = await floorPlanService.publicPlan('branch-rest-01')
    const ids = plan.floors.flatMap((f) => f.tables.map((t) => t.id))
    expect(ids).toEqual(MOCK_TABLES.map((t) => t.id))
    expect(layoutIssues(plan.floors)).toEqual([])
    for (const t of plan.floors[0].tables) {
      expect(t.x - t.width / 2 - 45).toBeGreaterThanOrEqual(0)
      expect(t.y + t.height / 2 + 45).toBeLessThanOrEqual(plan.floors[0].height_cm)
    }
    expect(mockPlanTablesFor('branch-rest-01', 4)?.map((t) => t.code)).toEqual(['T-02', 'T-03'])
    // Other branches still start empty.
    expect((await floorPlanService.publicPlan('branch-glow-01')).floors).toEqual([])
    expect(mockPlanTablesFor('branch-glow-01', 2)).toBeNull()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
  }, 60_000)
})
