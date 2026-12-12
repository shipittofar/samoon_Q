/**
 * Phase 6: table stats (API, shading, hours, table), the editor honouring the
 * platform's fixture kinds, and the superuser defaults page.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import type { TableStatRow } from '@/services/table-stats.service'
import type { PlatformFloorPlanDefaults } from '@/services/floor-plan-defaults.service'

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, put: h.put, post: vi.fn(), patch: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: h.toast }))

const withIntl = (ui: React.ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
    </QueryClientProvider>
  )
}

const stat = (code: string, over: Partial<TableStatRow> = {}): TableStatRow => ({
  id: `id-${code}`, code, name: '', seats: 4, floor_id: 'f1', floor_name: 'Ground', visits: 2, guests: 6,
  no_shows: 0, walk_ins: 0, occupied_minutes: 240, occupancy: 0.2, turns_per_day: 1, seat_fill: 0.75, ...over,
})

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
  h.get.mockReset()
  h.put.mockReset()
})

describe('table stats', () => {
  beforeAll(async () => { await import('@/components/floor-plan/TableStats') }, 120_000)

  it('asks the server for the chosen days', async () => {
    vi.resetModules()
    const { tableStatsService } = await import('@/services/table-stats.service')
    h.get.mockResolvedValue({ data: { tables: [] } })
    await tableStatsService.stats('t1', 'b1', 7)
    expect(h.get).toHaveBeenCalledWith('/floor-plans/console/tenants/t1/branches/b1/stats/', { params: { days: 7 } })
  })

  it('shades one hue by occupancy, clamped', async () => {
    const { heatTone } = await import('@/components/floor-plan/TableStats')
    expect(heatTone(0).fill).toContain('var(--accent) 8%')
    expect(heatTone(1).fill).toContain('var(--accent) 80%')
    expect(heatTone(2).fill).toBe(heatTone(1).fill)
    expect(heatTone(-1).fill).toBe(heatTone(0).fill)
    expect(heatTone(0.5).stroke).toBe(heatTone(0.9).stroke)
  })

  it('fills the hours between the first and last arrival', async () => {
    const { hourSpan } = await import('@/components/floor-plan/TableStats')
    expect(hourSpan([])).toEqual([])
    expect(hourSpan([{ hour: 21, visits: 1, guests: 3 }, { hour: 18, visits: 2, guests: 5 }]).map((x) => [x.hour, x.guests]))
      .toEqual([[18, 5], [19, 0], [20, 0], [21, 3]])
  })

  it('sorts by any column, ties by code in number order', async () => {
    const { sortRows } = await import('@/components/floor-plan/TableStats')
    const rows = [stat('T-10', { occupancy: 0.5 }), stat('T-2', { occupancy: 0.5 }), stat('T-1', { occupancy: 0.9 })]
    expect(sortRows(rows, 'occupancy', true).map((r) => r.code)).toEqual(['T-1', 'T-2', 'T-10'])
    expect(sortRows(rows, 'code', false).map((r) => r.code)).toEqual(['T-1', 'T-2', 'T-10'])
    expect(sortRows(rows, 'occupancy', false).map((r) => r.code)).toEqual(['T-2', 'T-10', 'T-1'])
  })

  it('lists every table and sorts on header click', async () => {
    const { StatsTable } = await import('@/components/floor-plan/TableStats')
    render(withIntl(<StatsTable rows={[stat('T-1', { occupancy: 0.1, visits: 9 }), stat('T-2', { occupancy: 0.6, visits: 0 })]} />))
    const table = screen.getByTestId('stats-table')
    const codes = () => within(table).getAllByRole('rowheader').map((c) => c.textContent?.split('4 seats')[0])
    expect(codes()).toEqual(['T-2', 'T-1'])
    // Seat fill means nothing without visits.
    expect(within(table).getAllByRole('row')[1].textContent).toContain('—')
    fireEvent.click(within(table).getByRole('button', { name: 'Visits' }))
    expect(codes()).toEqual(['T-1', 'T-2'])
    expect(within(table).getByRole('columnheader', { name: /Visits/ })).toHaveAttribute('aria-sort', 'descending')
  })

  it('shows each hour on hover and focus', async () => {
    const { HourBars } = await import('@/components/floor-plan/TableStats')
    render(withIntl(<HourBars hours={[{ hour: 19, visits: 2, guests: 5 }, { hour: 21, visits: 1, guests: 2 }]} />))
    const bars = within(screen.getByTestId('hour-bars')).getAllByRole('button')
    expect(bars).toHaveLength(3)
    fireEvent.focus(bars[0])
    expect(screen.getByRole('tooltip')).toHaveTextContent('19:00: 2 visits, 5 guests')
    fireEvent.mouseEnter(bars[1])
    expect(screen.getByRole('tooltip')).toHaveTextContent('20:00: 0 visits, 0 guests')
  })
})

const ADMIN: PlatformFloorPlanDefaults = {
  fixture_kinds: ['entrance', 'wc'],
  print: { size: 'medium', show_branch: true, show_details: true, hint: { fa: '', en: '', ar: '' } },
  built_in: {
    fixture_kinds: ['entrance', 'door', 'wc'],
    print: { size: 'medium', show_branch: true, show_details: true, hint: { fa: '', en: '', ar: '' } },
  },
  choices: { fixture_kinds: ['entrance', 'door', 'wc'], card_sizes: ['small', 'medium', 'large'], languages: ['fa', 'en', 'ar'] },
  limits: { hint: 120 },
}

describe('platform defaults', () => {
  beforeAll(async () => { await import('@/app/console/platform/floor-plans/page') }, 120_000)

  it('the palette offers only the platform kinds', async () => {
    h.get.mockResolvedValue({ data: { fixture_kinds: ['wc', 'bar'], print: ADMIN.print } })
    const { Palette } = await import('@/components/floor-plan/Palette')
    render(withIntl(<Palette dispatch={vi.fn()} disabled={false} />))
    // Built-in kinds until the platform's arrive.
    expect(screen.getByRole('button', { name: 'Kitchen' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Kitchen' })).not.toBeInTheDocument())
    expect(screen.getAllByRole('button', { name: /Toilets|Bar counter/ }).map((b) => b.textContent)).toEqual(['Toilets', 'Bar counter'])
    expect(h.get).toHaveBeenCalledWith('/floor-plans/console/defaults/')
  })

  it('edits and saves the defaults, keeping at least one kind', async () => {
    h.get.mockResolvedValue({ data: ADMIN })
    h.put.mockImplementation(async (_url: string, body: object) => ({ data: { ...ADMIN, ...body } }))
    const { default: Page } = await import('@/app/console/platform/floor-plans/page')
    render(withIntl(<Page />))
    const save = await screen.findByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    const entrance = screen.getByRole('checkbox', { name: 'Entrance' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Toilets' }))
    // The last one cannot be unticked.
    expect(entrance).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Print the branch name' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'English' }), { target: { value: 'Scan me' } })
    // The preview follows the draft.
    const preview = screen.getByTestId('card-preview')
    expect(preview).toHaveTextContent('Scan me')
    expect(preview).not.toHaveTextContent('Sample branch')
    fireEvent.click(save)
    await waitFor(() => expect(h.put).toHaveBeenCalledWith('/floor-plans/platform-defaults/', {
      fixture_kinds: ['entrance'],
      print: { size: 'medium', show_branch: false, show_details: true, hint: { fa: '', en: 'Scan me', ar: '' } },
    }))
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled())
  })

  it('blocks a hint that is too long', async () => {
    h.get.mockResolvedValue({ data: ADMIN })
    const { default: Page } = await import('@/app/console/platform/floor-plans/page')
    render(withIntl(<Page />))
    const box = await screen.findByRole('textbox', { name: 'Persian' })
    fireEvent.change(box, { target: { value: 'x'.repeat(121) } })
    expect(box).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})
