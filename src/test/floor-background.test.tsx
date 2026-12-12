/**
 * Phase 7: a picture under a floor (the architect's plan) that the owner
 * places and fades in the editor, and shows guests only when they choose.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import type { FloorBackground, PlanFloor } from '@/types/floor-plan'
import { fitToFloor, resizeKeepingShape } from '@/lib/floor-plan/background'
import { FloorBackdrop } from '@/components/floor-plan/PlanShapes'

const h = vi.hoisted(() => ({ upload: vi.fn() }))
vi.mock('@/services/axios.instance', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() } }))
vi.mock('@/hooks/console-workspace', () => ({ useConsoleTenantId: () => 'tenant-1' }))
vi.mock('@/services/upload.service', () => ({ uploadService: { uploadFile: h.upload } }))

const withIntl = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
)
const floor = (over: Partial<PlanFloor> = {}): PlanFloor => ({
  id: 'f1', name: 'Ground', level: 0, width_cm: 1000, height_cm: 800, areas: [], tables: [], fixtures: [], ...over,
})
const bg = (over: Partial<FloorBackground> = {}): FloorBackground => ({
  asset_id: 'a1', url: 'https://cdn.example/plan.png', x: 0, y: 0, width: 1000, height: 500, opacity: 40, public: false, ...over,
})
const LIMITS = {
  floors: 20, areas_per_floor: 50, tables: 500, fixtures_per_floor: 500, floor_size: [100, 50_000] as [number, number],
  shape_size: [10, 50_000] as [number, number], level: [-10, 200] as [number, number], seats: [1, 50] as [number, number],
  party: [1, 100] as [number, number],
}

describe('placing the picture', () => {
  it('fits the floor keeping its shape, centred', () => {
    // Wide picture: as wide as the floor, centred top to bottom.
    expect(fitToFloor(floor(), 2)).toEqual({ x: 0, y: 150, width: 1000, height: 500 })
    // Tall picture: as deep as the floor, centred left to right.
    expect(fitToFloor(floor(), 0.5)).toEqual({ x: 300, y: 0, width: 400, height: 800 })
    // Unknown shape (it did not load): the floor itself.
    expect(fitToFloor(floor(), Number.NaN)).toEqual({ x: 0, y: 0, width: 1000, height: 800 })
  })

  it('resizes by width or depth without stretching', () => {
    expect(resizeKeepingShape(bg(), { width: 500 })).toEqual({ x: 0, y: 0, width: 500, height: 250 })
    expect(resizeKeepingShape(bg({ x: 20 }), { height: 100 })).toEqual({ x: 20, y: 0, width: 200, height: 100 })
  })

  it('draws under the plan, faded; beyond the editor only when public', () => {
    const { container, rerender } = render(<svg><FloorBackdrop background={bg({ opacity: 30 })} /></svg>)
    const image = container.querySelector('image')!
    expect(image.getAttribute('href')).toBe('https://cdn.example/plan.png')
    expect(image.getAttribute('opacity')).toBe('0.3')
    expect(image.getAttribute('pointer-events')).toBe('none')
    rerender(<svg><FloorBackdrop background={bg()} onlyPublic /></svg>)
    expect(container.querySelector('image')).toBeNull()
    rerender(<svg><FloorBackdrop background={bg({ public: true })} onlyPublic /></svg>)
    expect(container.querySelector('image')).not.toBeNull()
    rerender(<svg><FloorBackdrop background={null} /></svg>)
    expect(container.querySelector('image')).toBeNull()
  })
})

describe('mock floor plans', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'true')
  })

  it('keeps the picture, hides it from guests unless shown, and leaves it out of copies', async () => {
    const { consoleFloorPlanService: svc, floorPlanService, resetMockFloorPlans } = await import('@/services/floor-plan.service')
    resetMockFloorPlans()
    const t = 'tenant-samoon-01'
    const [main, other] = (await svc.branches(t)).map((b) => b.branch_id)
    const { id: _id, ...input } = floor({ background: bg() })
    void _id
    let saved = await svc.save(t, main, { version: 0, floors: [input] })
    expect(saved.floors[0].background?.asset_id).toBe('a1')
    expect((await floorPlanService.publicPlan(main)).floors[0].background).toBeNull()

    saved = await svc.save(t, main, { version: 1, floors: [{ ...saved.floors[0], background: bg({ public: true }) }] })
    const guest = (await floorPlanService.publicPlan(main, 2)).floors[0].background
    expect(guest).toMatchObject({ public: true, url: 'https://cdn.example/plan.png' })
    expect(guest).not.toHaveProperty('asset_id')

    await svc.copy(t, main, [other])
    expect((await svc.layout(t, other)).floors[0].background).toBeNull()
  })
})

describe('the editor section', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    h.upload.mockReset()
    // jsdom loads no pictures: every one fails at once, so its shape is unknown.
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 0
      naturalHeight = 0
      set src(_url: string) { queueMicrotask(() => this.onerror?.()) }
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  async function section(f: PlanFloor, readOnly = false) {
    const { FloorBackgroundSection } = await import('@/components/floor-plan/FloorBackgroundSection')
    const dispatch = vi.fn()
    render(withIntl(<FloorBackgroundSection floor={f} branchId="b1" dispatch={dispatch} readOnly={readOnly} limits={LIMITS} />))
    return dispatch
  }

  it('uploads a first picture for the branch and lays it over the floor', async () => {
    h.upload.mockResolvedValue({ assetId: 'new-asset', url: 'https://cdn.example/new.png' })
    const dispatch = await section(floor())
    const file = new File(['x'], 'plan.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('floor-background-input'), { target: { files: [file] } })
    await waitFor(() => expect(dispatch).toHaveBeenCalled())
    expect(h.upload).toHaveBeenCalledWith({ file, purpose: 'floor_plan_background', tenantId: 'tenant-1', branchId: 'b1' })
    // The shape is unknown, so it covers the floor.
    expect(dispatch).toHaveBeenCalledWith({
      type: 'updateFloor',
      patch: { background: { asset_id: 'new-asset', url: 'https://cdn.example/new.png', x: 0, y: 0, width: 1000, height: 800, opacity: 40, public: false } },
    })
  })

  it('a replacement keeps where the old one lay and how it was shown', async () => {
    h.upload.mockResolvedValue({ assetId: 'next', url: 'https://cdn.example/next.png' })
    const dispatch = await section(floor({ background: bg({ x: 50, opacity: 70, public: true }) }))
    fireEvent.change(screen.getByTestId('floor-background-input'), { target: { files: [new File(['x'], 'p.png', { type: 'image/png' })] } })
    await waitFor(() => expect(dispatch).toHaveBeenCalled())
    expect(dispatch.mock.calls[0][0].patch.background).toMatchObject({ asset_id: 'next', x: 50, width: 1000, height: 500, opacity: 70, public: true })
  })

  it('says why an upload failed', async () => {
    h.upload.mockRejectedValue({ status: 403 })
    const dispatch = await section(floor())
    fireEvent.change(screen.getByTestId('floor-background-input'), { target: { files: [new File(['x'], 'p.png', { type: 'image/png' })] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission to upload this file.')
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('fades, shows to guests and removes', async () => {
    const dispatch = await section(floor({ background: bg() }))
    expect(screen.getByRole('img', { name: 'Background picture of Ground' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('slider', { name: /Visibility/ }), { target: { value: '65' } })
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'updateFloor', patch: { background: bg({ opacity: 65 }) } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Show to guests/ }))
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'updateFloor', patch: { background: bg({ public: true }) } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'updateFloor', patch: { background: null } })
  })

  it('read-only: no upload or remove buttons', async () => {
    await section(floor({ background: bg() }), true)
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    expect(screen.getByRole('slider', { name: /Visibility/ })).toBeDisabled()
  })
})
