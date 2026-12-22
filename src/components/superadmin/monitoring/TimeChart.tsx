'use client'

/**
 * Lines over time with one shared crosshair and tooltip. Time runs left to
 * right in every language. A gap in a line means nothing was measured, which
 * is not the same as zero. Arrow keys move the crosshair.
 */
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'

export interface ChartSeries {
  key: string
  label: string
  color: string
  values: (number | null)[]
}

interface TimeChartProps {
  title: string
  times: string[]
  series: ChartSeries[]
  /** Fixed top of the scale (100 for percentages); otherwise fits the data. */
  max?: number
  formatValue: (value: number) => string
  formatTime: (iso: string) => string
  /** Short time under the axis. */
  formatTick: (iso: string) => string
  emptyText: string
}

const W = 600
const H = 160

/** 1, 2 or 5 times a power of ten, at least the largest value. */
export function niceMax(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 5, 10].find((s) => s * power >= value) ?? 10
  return step * power
}

/** SVG path with a break at every missing value; a lone point becomes a dot-long line. */
export function linePath(values: (number | null)[], top: number): string {
  let path = ''
  let drawing = false
  values.forEach((v, i) => {
    if (v === null) {
      drawing = false
      return
    }
    const x = ((i / Math.max(values.length - 1, 1)) * W).toFixed(1)
    const y = (H - (Math.min(v, top) / top) * H).toFixed(1)
    path += drawing ? `L${x} ${y}` : `M${x} ${y}h0.01`
    drawing = true
  })
  return path
}

export function TimeChart({ title, times, series, max, formatValue, formatTime, formatTick, emptyText }: TimeChartProps) {
  const [active, setActive] = useState<number | null>(null)
  const titleId = useId()
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null)
  const top = max ?? niceMax(Math.max(0, ...all))
  const last = times.length - 1
  const percentAt = (i: number) => (last > 0 ? (i / last) * 100 : 0)

  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (!box.width) return
    setActive(Math.min(last, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * last))))
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const step = e.key === 'ArrowRight' ? 1 : -1
    setActive((i) => Math.min(last, Math.max(0, (i ?? last + 1) + step)))
  }

  return (
    <figure aria-labelledby={titleId} className="min-w-0">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span id={titleId} className="text-sm font-semibold text-[var(--fg)]">{title}</span>
        {series.length > 1 && (
          <span className="flex flex-wrap gap-3 text-xs text-[var(--fg-muted)]">
            {series.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.5 w-4 rounded" style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </span>
        )}
      </figcaption>
      {all.length === 0 ? (
        <p className="flex h-40 items-center justify-center text-sm text-[var(--fg-muted)]">{emptyText}</p>
      ) : (
        <div dir="ltr" className="grid grid-cols-[auto_1fr] gap-x-2">
          <div className="flex h-40 flex-col justify-between text-end text-[11px] leading-none tabular-nums text-[var(--fg-muted)]">
            <span>{formatValue(top)}</span>
            <span>{formatValue(top / 2)}</span>
            <span>{formatValue(0)}</span>
          </div>
          <div
            role="group"
            aria-label={title}
            tabIndex={0}
            className="relative h-40 touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
          >
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden="true">
              {[0, H / 2, H].map((y) => (
                <line key={y} x1={0} x2={W} y1={y} y2={y} stroke="var(--border)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              ))}
              {series.map((s) => (
                <path
                  key={s.key} d={linePath(s.values, top)} fill="none" stroke={s.color} strokeWidth={2}
                  strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            {active !== null && times[active] && (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-px bg-[var(--fg-muted)]"
                  style={{ left: `${percentAt(active)}%` }}
                />
                <div
                  role="status"
                  className="pointer-events-none absolute top-0 z-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs shadow-lg"
                  style={active > last / 2
                    ? { right: `calc(${100 - percentAt(active)}% + 8px)` }
                    : { left: `calc(${percentAt(active)}% + 8px)` }}
                >
                  <p dir="auto" className="mb-1 whitespace-nowrap text-[var(--fg-muted)]">{formatTime(times[active])}</p>
                  {series.map((s) => {
                    const v = s.values[active]
                    return (
                      <p key={s.key} className="flex items-center gap-2 whitespace-nowrap">
                        <span aria-hidden="true" className="h-0.5 w-3 rounded" style={{ background: s.color }} />
                        <strong className="tabular-nums text-[var(--fg)]">{v === null || v === undefined ? '—' : formatValue(v)}</strong>
                        {series.length > 1 && <span className="text-[var(--fg-muted)]">{s.label}</span>}
                      </p>
                    )
                  })}
                </div>
              </>
            )}
          </div>
          <span />
          <div className="mt-2 flex justify-between text-[11px] text-[var(--fg-muted)]">
            {[0, Math.round(last / 2), last].map((i) => <span key={i} dir="auto">{times[i] ? formatTick(times[i]) : ''}</span>)}
          </div>
        </div>
      )}
    </figure>
  )
}
