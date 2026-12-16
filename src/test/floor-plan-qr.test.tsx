/**
 * Floor plans phase 3: each table's printed QR code (console list, new code,
 * print sheet) and the table a guest scanned (dine-in store).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import type { PlanFloor, PlanTable, TableQrCode } from '@/types/floor-plan'

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, put: h.put, post: h.post } }))

const table = (code: string, over: Partial<PlanTable> = {}): PlanTable => ({
  id: `id-${code}`, area_id: null, kind: 'table', shape: 'square', code, name: '', seats: 4, min_party: 1, max_party: 4,
  bookable: true, tags: [], x: 100, y: 100, width: 80, height: 80, rotation: 0, ...over,
})
const floor = (tables: PlanTable[], id = 'f1', name = 'Ground'): PlanFloor => ({
  id, name, level: 0, width_cm: 1500, height_cm: 1000, areas: [], tables, fixtures: [],
})
const row = (code: string, floorId = 'f1', over: Partial<TableQrCode> = {}): TableQrCode => ({
  table_id: `id-${code}`, code, name: '', kind: 'table', seats: 4, floor_id: floorId, floor_name: 'Ground', area_name: '',
  qr: { code: `q${code}`, url: `https://api.example.com/qr/q${code}` }, ...over,
})

function withIntl(ui: React.ReactNode) {
  return <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
}

describe('table QR API', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    h.get.mockReset().mockResolvedValue({ data: [] })
    h.post.mockReset().mockResolvedValue({ data: {} })
  })

  it('lists, renews and looks up at the server URLs', async () => {
    const { consoleFloorPlanService, floorPlanService } = await import('@/services/floor-plan.service')
    await consoleFloorPlanService.qrCodes('t1', 'b1')
    expect(h.get).toHaveBeenLastCalledWith('/floor-plans/console/tenants/t1/branches/b1/qr-codes/')
    await consoleFloorPlanService.regenerateQr('t1', 'b1', 'tb')
    expect(h.post).toHaveBeenLastCalledWith('/floor-plans/console/tenants/t1/branches/b1/tables/tb/qr-code/regenerate/')
    await floorPlanService.table('tb')
    expect(h.get).toHaveBeenLastCalledWith('/floor-plans/tables/tb/')
  })

  it('mock mode keeps a table’s code until it is renewed, and forgets removed tables', async () => {
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'true')
    const svc = await import('@/services/floor-plan.service')
    svc.resetMockFloorPlans()
    const [branch] = (await svc.consoleFloorPlanService.branches('tenant-samoon-01')).map((b) => b.branch_id)
    const saved = await svc.consoleFloorPlanService.save('tenant-samoon-01', branch, {
      version: 0, floors: [floor([table('A-1'), table('A-2')])],
    })
    const first = await svc.consoleFloorPlanService.qrCodes('tenant-samoon-01', branch)
    expect(first.map((r) => r.code)).toEqual(['A-1', 'A-2'])
    expect(await svc.consoleFloorPlanService.qrCodes('tenant-samoon-01', branch)).toEqual(first)
    const renewed = await svc.consoleFloorPlanService.regenerateQr('tenant-samoon-01', branch, first[0].table_id)
    expect(renewed.qr.code).not.toBe(first[0].qr.code)

    const scanned = await svc.floorPlanService.table(first[1].table_id)
    expect([scanned.code, scanned.branch_id]).toEqual(["A-2", branch])
    await svc.consoleFloorPlanService.save('tenant-samoon-01', branch, {
      version: saved.version, floors: [{ ...saved.floors[0], tables: saved.floors[0].tables.slice(0, 1) }],
    })
    await expect(svc.floorPlanService.table(first[1].table_id)).rejects.toSatisfy(
      (e: unknown) => svc.floorPlanErrorCode(e) === 'table_not_found',
    )
  })
})

describe('print sheet', () => {
  it('picks chosen tables, a floor, or all', async () => {
    const { pickTables } = await import('@/components/floor-plan/QrSheet')
    const rows = [row('A-1'), row('A-2'), row('B-1', 'f2')]
    expect(pickTables(rows, 'all', null).map((r) => r.code)).toEqual(['A-1', 'A-2', 'B-1'])
    expect(pickTables(rows, 'f2', null).map((r) => r.code)).toEqual(['B-1'])
    expect(pickTables(rows, null, 'id-B-1,id-A-1').map((r) => r.code)).toEqual(['A-1', 'B-1'])
  })

  it('a card shows the branch, the table’s code and details, and its QR image', async () => {
    const { QrCard } = await import('@/components/floor-plan/QrSheet')
    render(<QrCard row={row('A-1', 'f1', { name: 'By the fountain', area_name: 'Terrace' })} size="medium"
      branchName="Valiasr" hint="Scan to order" qrLabel="QR of A-1" />)
    expect(screen.getByText('A-1')).toBeInTheDocument()
    expect(screen.getByText('Valiasr')).toBeInTheDocument()
    expect(screen.getByText('By the fountain · Terrace · Ground')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'QR of A-1' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('table-qr-svg').innerHTML).toContain('<svg'))
  })
})

describe('inspector QR section', () => {
  it('asks to save a new table first', async () => {
    const { TableQrSection } = await import('@/components/floor-plan/TableQr')
    render(withIntl(<TableQrSection saved={false} loading={false} canManage printHref="/p" regenerating={false} onRegenerate={vi.fn()} />))
    expect(screen.getByText(en.console.floorPlan.qr.saveFirst)).toBeInTheDocument()
  })

  it('makes a new code only after confirming; staff without rights cannot', async () => {
    const { TableQrSection } = await import('@/components/floor-plan/TableQr')
    const onRegenerate = vi.fn()
    const { rerender } = render(withIntl(
      <TableQrSection row={row('A-1')} saved loading={false} canManage printHref="/print?tables=id-A-1" regenerating={false} onRegenerate={onRegenerate} />,
    ))
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.qr.title }))
    expect(await screen.findByRole('link')).toHaveAttribute('href', '/print?tables=id-A-1')
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.qr.regenerate }))
    expect(onRegenerate).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('dialog', { name: en.console.floorPlan.qr.regenerate })
    await userEvent.click(within(dialog).getByRole('button', { name: en.console.floorPlan.qr.regenerate }))
    expect(onRegenerate).toHaveBeenCalledTimes(1)
    rerender(withIntl(
      <TableQrSection row={row('A-1')} saved loading={false} canManage={false} printHref="/p" regenerating={false} onRegenerate={onRegenerate} />,
    ))
    await waitFor(() => expect(screen.queryByRole('button', { name: en.console.floorPlan.qr.regenerate })).toBeNull())
  })
})

describe('scanned table', () => {
  it('is kept for checkout, with a number for numeric codes', async () => {
    const { useDineInStore } = await import('@/stores')
    const s = useDineInStore.getState()
    s.setScannedTable({ id: 't1', code: 'A-1', branchId: 'b1' })
    expect(useDineInStore.getState()).toMatchObject({ tableId: 't1', tableCode: 'A-1', tableBranchId: 'b1', tableNumber: null })
    s.setScannedTable({ id: 't7', code: '7', branchId: 'b1' })
    expect(useDineInStore.getState().tableNumber).toBe(7)
    s.setTableNumber(3)
    expect(useDineInStore.getState()).toMatchObject({ tableId: null, tableCode: null, tableNumber: 3 })
    s.clearTable()
    expect(useDineInStore.getState().tableNumber).toBeNull()
  })
})

