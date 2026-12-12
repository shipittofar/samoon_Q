'use client'

/**
 * One floor, drawn to scale and edited with the pointer: click to select
 * (Shift adds), drag to move, the corner handle resizes, the top handle turns
 * (15° steps, Alt for free), dragging on empty floor selects with a frame.
 */
import { useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent } from 'react'
import type { PlanArea, PlanFixture, PlanFloor, PlanTable } from '@/types/floor-plan'
import { angleTo, MIN_SIZE, snap, toLocal, type Point } from '@/lib/floor-plan/geometry'
import { findItem, isSelected, type EditorAction, type EditorState, type ItemKind, type ItemRef } from '@/lib/floor-plan/editor'
import { AreaShape, FixtureShape, FloorBackdrop, TableShape } from './PlanShapes'

type Drag =
  | { mode: 'move'; start: Point; origins: Array<ItemRef & Point>; lead: ItemRef & Point; moved: boolean }
  | { mode: 'resize'; start: Point; ref: ItemRef; width: number; height: number; rotation: number; keepRound: boolean; moved: boolean }
  | { mode: 'rotate'; ref: ItemRef; center: Point; moved: boolean }
  | { mode: 'frame'; start: Point; now: Point; additive: boolean }

/** Pixels a pointer must travel before a press becomes a drag. */
const DEAD_ZONE_PX = 3

export function FloorCanvas({
  floor, state, dispatch, zoom, grid, snapOn, readOnly, fixtureLabel, tableLabel,
}: {
  floor: PlanFloor
  state: EditorState
  dispatch: Dispatch<EditorAction>
  /** Screen pixels per centimetre. */
  zoom: number
  /** Grid spacing (cm), drawn always, snapped to when snapOn. */
  grid: number
  snapOn: boolean
  readOnly: boolean
  fixtureLabel: (f: PlanFixture) => string
  tableLabel: (t: PlanTable) => string
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [frame, setFrame] = useState<{ a: Point; b: Point } | null>(null)
  const step = snapOn ? grid : 1
  const handle = 9 / zoom

  const point = (e: { clientX: number; clientY: number }): Point => {
    const box = svgRef.current!.getBoundingClientRect()
    return {
      x: ((e.clientX - box.left) / box.width) * floor.width_cm,
      y: ((e.clientY - box.top) / box.height) * floor.height_cm,
    }
  }
  const farEnough = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) * zoom >= DEAD_ZONE_PX

  const begin = (e: ReactPointerEvent, next: Drag) => {
    drag.current = next
    svgRef.current?.setPointerCapture?.(e.pointerId)
    e.stopPropagation()
  }

  const pressItem = (e: ReactPointerEvent, ref: ItemRef) => {
    if (e.button !== 0) return
    const on = isSelected(state, ref)
    if (e.shiftKey) {
      dispatch({ type: 'select', items: [ref], additive: true })
      e.stopPropagation()
      return
    }
    if (!on) dispatch({ type: 'select', items: [ref] })
    if (readOnly) {
      e.stopPropagation()
      return
    }
    const refs = on ? state.selection : [ref]
    const origins = refs
      .map((r) => {
        const item = findItem(floor, r)
        return item ? { ...r, x: item.x, y: item.y } : null
      })
      .filter((o): o is ItemRef & Point => !!o)
    const lead = origins.find((o) => o.kind === ref.kind && o.id === ref.id) ?? origins[0]
    if (lead) begin(e, { mode: 'move', start: point(e), origins, lead, moved: false })
  }

  const pressResize = (e: ReactPointerEvent, ref: ItemRef) => {
    const item = findItem(floor, ref)
    if (!item || readOnly) return
    const keepRound = ref.kind === 'table' && (item as PlanTable).shape === 'round'
    begin(e, {
      mode: 'resize', start: point(e), ref, width: item.width, height: item.height,
      rotation: 'rotation' in item ? item.rotation : 0, keepRound, moved: false,
    })
  }

  const pressRotate = (e: ReactPointerEvent, ref: ItemRef) => {
    const item = findItem(floor, ref)
    if (!item || readOnly) return
    begin(e, { mode: 'rotate', ref, center: { x: item.x, y: item.y }, moved: false })
  }

  const pressFloor = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    const p = point(e)
    drag.current = { mode: 'frame', start: p, now: p, additive: e.shiftKey }
    svgRef.current?.setPointerCapture?.(e.pointerId)
  }

  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = point(e)
    if (d.mode === 'frame') {
      d.now = p
      if (farEnough(d.start, p)) setFrame({ a: d.start, b: p })
      return
    }
    if (d.mode !== 'rotate' && !d.moved) {
      if (!farEnough(d.start, p)) return
      dispatch({ type: 'checkpoint' })
      d.moved = true
    }
    if (d.mode === 'move') {
      // Snap the grabbed item; the rest move by the same amount.
      const dx = snap(d.lead.x + p.x - d.start.x, step) - d.lead.x
      const dy = snap(d.lead.y + p.y - d.start.y, step) - d.lead.y
      dispatch({ type: 'place', positions: d.origins.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })) })
    } else if (d.mode === 'resize') {
      // The centre stays put, so the shape grows by twice the pull.
      const local = toLocal(p.x - d.start.x, p.y - d.start.y, d.rotation)
      let width = Math.max(MIN_SIZE, snap(d.width + 2 * local.x, step))
      let height = Math.max(MIN_SIZE, snap(d.height + 2 * local.y, step))
      if (d.keepRound) width = height = Math.max(width, height)
      dispatch({ type: 'update', ref: d.ref, patch: { width, height }, record: false })
    } else if (d.mode === 'rotate') {
      if (!d.moved) {
        dispatch({ type: 'checkpoint' })
        d.moved = true
      }
      const angle = angleTo(d.center, p)
      dispatch({ type: 'update', ref: d.ref, patch: { rotation: e.altKey ? angle : Math.round(angle / 15) * 15 }, record: false })
    }
  }

  const onUp = (e: ReactPointerEvent) => {
    const d = drag.current
    drag.current = null
    svgRef.current?.releasePointerCapture?.(e.pointerId)
    if (d?.mode !== 'frame') return
    setFrame(null)
    if (!farEnough(d.start, d.now)) {
      if (!d.additive) dispatch({ type: 'select', items: [] })
      return
    }
    const [x0, x1] = [Math.min(d.start.x, d.now.x), Math.max(d.start.x, d.now.x)]
    const [y0, y1] = [Math.min(d.start.y, d.now.y), Math.max(d.start.y, d.now.y)]
    const inside = (s: { x: number; y: number }) => s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1
    const items: ItemRef[] = [
      ...floor.tables.filter(inside).map((t) => ({ kind: 'table' as const, id: t.id })),
      ...floor.fixtures.filter(inside).map((f) => ({ kind: 'fixture' as const, id: f.id })),
      // Areas only when nothing else is caught: they sit under everything.
      ...(floor.tables.some(inside) || floor.fixtures.some(inside) ? [] : floor.areas.filter(inside).map((a) => ({ kind: 'area' as const, id: a.id }))),
    ]
    if (d.additive) {
      const fresh = items.filter((i) => !isSelected(state, i))
      if (fresh.length) dispatch({ type: 'select', items: fresh, additive: true })
    } else {
      dispatch({ type: 'select', items })
    }
  }

  const single = state.selection.length === 1 ? state.selection[0] : null
  const singleItem = single ? findItem(floor, single) : undefined

  const hit = (kind: ItemKind, item: PlanTable | PlanFixture | PlanArea, label: string) => ({
    onPointerDown: (e: ReactPointerEvent) => pressItem(e, { kind, id: item.id }),
    role: 'button',
    'aria-label': label,
    'aria-pressed': isSelected(state, { kind, id: item.id }),
    style: { cursor: readOnly ? 'pointer' : 'move' },
    'data-testid': `plan-${kind}`,
  })

  return (
    <svg
      ref={svgRef}
      width={Math.round(floor.width_cm * zoom)}
      height={Math.round(floor.height_cm * zoom)}
      viewBox={`0 0 ${floor.width_cm} ${floor.height_cm}`}
      className="block select-none touch-none rounded-lg shadow-sm"
      onPointerDown={pressFloor}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      data-testid="floor-canvas"
    >
      <defs>
        <pattern id={`grid-${floor.id}`} width={grid} height={grid} patternUnits="userSpaceOnUse">
          <path d={`M ${grid} 0 L 0 0 0 ${grid}`} fill="none" stroke="var(--border)" strokeWidth={1 / zoom} />
        </pattern>
      </defs>
      <rect width={floor.width_cm} height={floor.height_cm} fill="var(--bg)" />
      <FloorBackdrop background={floor.background} />
      {grid * zoom >= 4 && <rect width={floor.width_cm} height={floor.height_cm} fill={`url(#grid-${floor.id})`} />}
      <rect width={floor.width_cm} height={floor.height_cm} fill="none" stroke="var(--border-strong)" strokeWidth={2 / zoom} />

      {floor.areas.map((a) => (
        <g key={a.id} {...hit('area', a, a.name)}>
          <AreaShape area={a} />
        </g>
      ))}
      {floor.fixtures.map((f) => (
        <g key={f.id} {...hit('fixture', f, fixtureLabel(f))}>
          <FixtureShape fixture={f} label={fixtureLabel(f)} />
        </g>
      ))}
      {floor.tables.map((t) => (
        <g key={t.id} {...hit('table', t, tableLabel(t))}>
          <TableShape table={t} highlight={isSelected(state, { kind: 'table', id: t.id })} />
        </g>
      ))}

      {/* Selection outlines */}
      {state.selection.map((s) => {
        const item = findItem(floor, s)
        if (!item) return null
        const rotation = 'rotation' in item ? item.rotation : 0
        const pad = 6 / zoom
        return (
          <rect
            key={`sel-${s.kind}-${s.id}`}
            transform={`translate(${item.x} ${item.y}) rotate(${rotation})`}
            x={-item.width / 2 - pad} y={-item.height / 2 - pad} width={item.width + 2 * pad} height={item.height + 2 * pad}
            fill="none" stroke="var(--accent)" strokeWidth={2 / zoom} strokeDasharray={`${6 / zoom} ${4 / zoom}`}
            style={{ pointerEvents: 'none' }}
          />
        )
      })}

      {/* Handles of a single selection */}
      {single && singleItem && !readOnly && (() => {
        const rotation = 'rotation' in singleItem ? singleItem.rotation : 0
        const canTurn = single.kind !== 'area'
        return (
          <g transform={`translate(${singleItem.x} ${singleItem.y}) rotate(${rotation})`}>
            <rect
              x={singleItem.width / 2 - handle} y={singleItem.height / 2 - handle} width={handle * 2} height={handle * 2}
              fill="var(--card)" stroke="var(--accent)" strokeWidth={2 / zoom} style={{ cursor: 'nwse-resize' }}
              onPointerDown={(e) => pressResize(e, single)} data-testid="plan-resize"
            />
            {canTurn && (
              <>
                <line x1={0} x2={0} y1={-singleItem.height / 2} y2={-singleItem.height / 2 - 28 / zoom}
                  stroke="var(--accent)" strokeWidth={2 / zoom} style={{ pointerEvents: 'none' }} />
                <circle cy={-singleItem.height / 2 - 28 / zoom} r={handle} fill="var(--card)" stroke="var(--accent)"
                  strokeWidth={2 / zoom} style={{ cursor: 'grab' }} onPointerDown={(e) => pressRotate(e, single)}
                  data-testid="plan-rotate" />
              </>
            )}
          </g>
        )
      })()}

      {frame && (
        <rect
          x={Math.min(frame.a.x, frame.b.x)} y={Math.min(frame.a.y, frame.b.y)}
          width={Math.abs(frame.a.x - frame.b.x)} height={Math.abs(frame.a.y - frame.b.y)}
          fill="var(--accent)" fillOpacity={0.08} stroke="var(--accent)" strokeWidth={1 / zoom}
          style={{ pointerEvents: 'none' }}
        />
      )}
    </svg>
  )
}
