'use client'

/**
 * Drawing of a floor plan's parts, in centimetres (an SVG user unit = 1 cm).
 * Used by the console editor and, read-only, wherever a plan is shown.
 */
import type { FloorBackground, PlanArea, PlanFixture, PlanTable } from '@/types/floor-plan'
import { chairSpots } from '@/lib/floor-plan/geometry'

const CHAIR = 34

/**
 * A floor's picture, under everything else. `onlyPublic`: drawn only when the
 * business shows it beyond the editor (guests, the live floor).
 */
export function FloorBackdrop({ background, onlyPublic = false }: { background?: FloorBackground | null; onlyPublic?: boolean }) {
  if (!background?.url || (onlyPublic && !background.public)) return null
  return (
    <image
      href={background.url}
      x={background.x}
      y={background.y}
      width={background.width}
      height={background.height}
      opacity={background.opacity / 100}
      preserveAspectRatio="none"
      pointerEvents="none"
      aria-hidden="true"
      data-testid="floor-backdrop"
    />
  )
}
const transform = (s: { x: number; y: number; rotation?: number }) =>
  `translate(${s.x} ${s.y})${s.rotation ? ` rotate(${s.rotation})` : ''}`

/** Text that stays upright while its shape turns. */
function Label({ text, rotation = 0, size, y = 0, weight = 600, fill = 'var(--fg)' }: {
  text: string; rotation?: number; size: number; y?: number; weight?: number; fill?: string
}) {
  return (
    <text
      transform={rotation ? `rotate(${-rotation})` : undefined}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      {text}
    </text>
  )
}

export function AreaShape({ area }: { area: PlanArea }) {
  const color = area.color || 'var(--accent)'
  const size = Math.max(14, Math.min(40, Math.min(area.width, area.height) * 0.08))
  return (
    <g transform={transform(area)}>
      <rect
        x={-area.width / 2} y={-area.height / 2} width={area.width} height={area.height} rx={12}
        fill={color} fillOpacity={0.08} stroke={color} strokeOpacity={0.6} strokeWidth={3} strokeDasharray="14 10"
      />
      <text
        x={-area.width / 2 + 12} y={-area.height / 2 + 10 + size} fontSize={size} fontWeight={600} fill={color}
        // The plan is not mirrored in right-to-left pages, so the name always grows
        // rightwards from the corner; plaintext keeps Persian/Arabic names in order.
        style={{ pointerEvents: 'none', userSelect: 'none', direction: 'ltr', unicodeBidi: 'plaintext' }}
      >
        {area.name}
      </text>
    </g>
  )
}

/** Colours for a table's state (the live floor view). */
export interface TableTone {
  fill: string
  stroke: string
  /** Text colour on this fill; default the normal text colours. */
  ink?: string
}

export function TableShape({ table, highlight, dim, tone, caption }: {
  table: PlanTable
  highlight?: boolean
  dim?: boolean
  tone?: TableTone
  /** Shown under the code in place of its seats (e.g. a reservation's time). */
  caption?: string
}) {
  const { width: w, height: h } = table
  const round = table.shape === 'round' || table.shape === 'oval' || table.kind === 'seat'
  const stroke = highlight ? 'var(--accent)' : tone?.stroke ?? 'var(--border-strong)'
  const fill = tone?.fill ?? (highlight ? 'var(--accent-subtle)' : 'var(--card)')
  const size = Math.max(12, Math.min(36, Math.min(w, h) * 0.26))
  return (
    <g transform={transform(table)} opacity={dim ? 0.45 : 1}>
      {chairSpots(table).map((c, i) => (
        <rect
          key={i} x={c.x - CHAIR / 2} y={c.y - CHAIR / 2} width={CHAIR} height={CHAIR} rx={9}
          fill="var(--surface-sunken)" stroke="var(--border-strong)" strokeWidth={2}
        />
      ))}
      {round ? (
        <ellipse rx={w / 2} ry={h / 2} fill={fill} stroke={stroke} strokeWidth={highlight ? 5 : 3}
          strokeDasharray={table.bookable ? undefined : '10 7'} />
      ) : (
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={8} fill={fill} stroke={stroke} strokeWidth={highlight ? 5 : 3}
          strokeDasharray={table.bookable ? undefined : '10 7'} />
      )}
      <Label text={table.code} rotation={table.rotation} size={size} y={table.kind === 'seat' ? 0 : -size * 0.35} fill={tone?.ink} />
      {table.kind !== 'seat' && (
        <Label text={caption ?? `${table.seats}`} rotation={table.rotation} size={size * 0.7} y={size * 0.6} weight={400} fill={tone?.ink ?? 'var(--fg-muted)'} />
      )}
    </g>
  )
}

const SOLID = new Set(['wall', 'partition', 'column'])
const DOORS = new Set(['door', 'entrance', 'emergency_exit'])

export function FixtureShape({ fixture, label }: { fixture: PlanFixture; label: string }) {
  const { width: w, height: h, kind } = fixture
  const size = Math.max(12, Math.min(32, Math.min(Math.max(w, h) * 0.12, Math.min(w, h) * 0.5)))
  if (SOLID.has(kind)) {
    return (
      <g transform={transform(fixture)}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={kind === 'column' ? 4 : 1}
          fill={kind === 'partition' ? 'var(--fg-subtle)' : 'var(--fg-secondary)'} />
      </g>
    )
  }
  if (kind === 'window') {
    return (
      <g transform={transform(fixture)}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="var(--info)" fillOpacity={0.25} stroke="var(--info)" strokeWidth={2} />
        <line x1={-w / 2} x2={w / 2} y1={0} y2={0} stroke="var(--info)" strokeWidth={2} />
      </g>
    )
  }
  if (DOORS.has(kind)) {
    const color = kind === 'emergency_exit' ? 'var(--success)' : 'var(--warning)'
    const leaf = kind === 'entrance' ? w / 2 : w
    // The door leaf and its swing, on the room side (below in its own frame).
    const swing = kind === 'entrance'
      ? `M ${-w / 2} ${h / 2} A ${leaf} ${leaf} 0 0 1 0 ${h / 2 + leaf} M ${w / 2} ${h / 2} A ${leaf} ${leaf} 0 0 0 0 ${h / 2 + leaf}`
      : `M ${-w / 2} ${h / 2} L ${-w / 2} ${h / 2 + leaf} A ${leaf} ${leaf} 0 0 0 ${w / 2} ${h / 2}`
    return (
      <g transform={transform(fixture)}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={2} />
        <path d={swing} fill="none" stroke={color} strokeWidth={2} strokeDasharray="6 5" />
        <Label text={fixture.label || label} rotation={fixture.rotation} size={size} y={-h / 2 - size} fill={color} />
      </g>
    )
  }
  const tint = kind === 'wc' ? 'var(--info)' : kind === 'kitchen' || kind === 'bar' || kind === 'cashier' ? 'var(--warning)'
    : kind === 'plant' ? 'var(--success)' : 'var(--fg-muted)'
  return (
    <g transform={transform(fixture)}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={kind === 'plant' ? Math.min(w, h) / 2 : 6}
        fill={tint} fillOpacity={0.14} stroke={tint} strokeWidth={2} />
      {kind === 'stairs' && (() => {
        const steps = Math.max(2, Math.floor(h / 30))
        return Array.from({ length: steps }, (_, i) => {
          const y = -h / 2 + ((i + 1) * h) / (steps + 1)
          return <line key={i} x1={-w / 2} x2={w / 2} y1={y} y2={y} stroke={tint} strokeWidth={2} />
        })
      })()}
      {kind !== 'plant' && <Label text={fixture.label || label} rotation={fixture.rotation} size={size} fill="var(--fg-secondary)" />}
    </g>
  )
}
