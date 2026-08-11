/**
 * Chart kit.
 *
 * Hand-rolled SVG rather than a charting library, for three reasons: the axes and gridlines
 * have to sit on the same hairline system as the rest of the interface, the palette is fixed
 * and must not be re-derived per chart, and every chart here needs the same crosshair readout.
 *
 * All arithmetic arrives pre-computed from `src/lib/ads.ts`. These components only draw.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import clsx from 'clsx'
import { TONE } from '@/lib/types'
import { spring } from './ui'

/* ── Scales and ticks ─────────────────────────────────────────── */

/** Round tick steps (1 / 2 / 5 × 10ⁿ) so axis labels read as numbers a human would pick. */
function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return []
  if (min === max) return [min]
  const raw = (max - min) / count
  const mag = 10 ** Math.floor(Math.log10(Math.abs(raw) || 1))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag
  const start = Math.floor(min / step) * step
  // Round the top up to a whole step so the highest tick always covers the data — otherwise
  // a peak between ticks draws above the plot area.
  const end = Math.ceil(max / step) * step
  const out: number[] = []
  for (let v = start; v <= end + step * 1e-6; v += step) out.push(Number(v.toFixed(10)))
  return out
}

function extent(series: number[][]): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const arr of series)
    for (const v of arr) {
      if (!Number.isFinite(v)) continue
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
  if (!Number.isFinite(lo)) return [0, 1]
  return [Math.min(0, lo), hi === lo ? lo + 1 : hi]
}

function useMeasure<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    setWidth(el.getBoundingClientRect().width)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/* ── Time chart ───────────────────────────────────────────────── */

export interface Serie {
  key: string
  label: string
  tone: string
  values: number[]
  axis?: 'left' | 'right'
  kind?: 'line' | 'area' | 'bar' | 'dashed'
  /** Stacked series share a band; used for the channel mix. */
  stacked?: boolean
  format?: (n: number) => string
  /** Hidden from the legend but still drawn — used for reference lines. */
  quiet?: boolean
}

export interface Marker {
  value: number
  axis?: 'left' | 'right'
  label: string
  tone?: string
}

export function TimeChart({
  labels,
  series,
  height = 240,
  leftFormat = (n) => `${Math.round(n)}`,
  rightFormat = (n) => `${Math.round(n)}`,
  leftLabel,
  rightLabel,
  markers = [],
  xTicks = 6,
  footnote,
}: {
  labels: string[]
  series: Serie[]
  height?: number
  leftFormat?: (n: number) => string
  rightFormat?: (n: number) => string
  leftLabel?: string
  rightLabel?: string
  markers?: Marker[]
  xTicks?: number
  footnote?: ReactNode
}) {
  const [box, width] = useMeasure<HTMLDivElement>()
  const [hidden, setHidden] = useState<string[]>([])
  const [hover, setHover] = useState<number | null>(null)

  const visible = series.filter((s) => !hidden.includes(s.key))
  const hasRight = visible.some((s) => s.axis === 'right')

  const m = { top: 16, right: hasRight ? 54 : 18, bottom: 28, left: 54 }
  const w = Math.max(240, width)
  const plotW = Math.max(10, w - m.left - m.right)
  const plotH = Math.max(40, height - m.top - m.bottom)
  const n = labels.length

  // Stacked series are drawn from accumulated bands rather than raw values.
  const stackedKeys = visible.filter((s) => s.stacked).map((s) => s.key)
  const bands = new Map<string, { lo: number[]; hi: number[] }>()
  if (stackedKeys.length) {
    const running = new Array(n).fill(0)
    for (const s of visible.filter((x) => x.stacked)) {
      const lo = [...running]
      const hi = running.map((v, i) => v + (Number.isFinite(s.values[i]) ? s.values[i] : 0))
      bands.set(s.key, { lo, hi })
      hi.forEach((v, i) => (running[i] = v))
    }
  }

  const leftArrays = visible
    .filter((s) => (s.axis ?? 'left') === 'left')
    .map((s) => (s.stacked ? (bands.get(s.key)?.hi ?? s.values) : s.values))
  const rightArrays = visible.filter((s) => s.axis === 'right').map((s) => s.values)

  const [lMin, lMax] = extent(leftArrays.length ? leftArrays : [[0, 1]])
  const [rMin, rMax] = extent(rightArrays.length ? rightArrays : [[0, 1]])

  const leftMarkers = markers.filter((k) => (k.axis ?? 'left') === 'left').map((k) => k.value)
  const rightMarkers = markers.filter((k) => k.axis === 'right').map((k) => k.value)
  const lTop = Math.max(lMax, ...leftMarkers)
  const rTop = Math.max(rMax, ...rightMarkers)

  const lTicks = niceTicks(lMin, lTop)
  const rTicks = niceTicks(rMin, rTop)
  const lHi = lTicks.length ? Math.max(...lTicks) : lTop
  const rHi = rTicks.length ? Math.max(...rTicks) : rTop

  const x = (i: number) => m.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW)
  const yL = (v: number) => m.top + plotH - ((v - lMin) / (lHi - lMin || 1)) * plotH
  const yR = (v: number) => m.top + plotH - ((v - rMin) / (rHi - rMin || 1)) * plotH
  const yOf = (s: Serie, v: number) => (s.axis === 'right' ? yR(v) : yL(v))

  function linePath(s: Serie): string {
    let d = ''
    let open = false
    s.values.forEach((v, i) => {
      if (!Number.isFinite(v)) {
        open = false
        return
      }
      d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${yOf(s, v).toFixed(1)} `
      open = true
    })
    return d.trim()
  }

  function areaPath(s: Serie): string {
    const band = bands.get(s.key)
    const hi = band ? band.hi : s.values
    const lo = band ? band.lo : null
    const pts = hi.map((v, i) => [x(i), yOf(s, Number.isFinite(v) ? v : 0)])
    if (!pts.length) return ''
    const up = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
    const back = lo
      ? [...lo].reverse().map((v, i) => `L${x(lo.length - 1 - i).toFixed(1)},${yOf(s, v).toFixed(1)}`).join('')
      : `L${x(pts.length - 1).toFixed(1)},${(m.top + plotH).toFixed(1)}L${x(0).toFixed(1)},${(m.top + plotH).toFixed(1)}`
    return `${up}${back}Z`
  }

  const barW = Math.max(1.5, Math.min(14, (plotW / Math.max(1, n)) * 0.62))

  const onMove = useCallback(
    (e: React.PointerEvent<SVGRectElement>) => {
      const rect = e.currentTarget.getBoundingClientRect()
      const rel = (e.clientX - rect.left) / Math.max(1, rect.width)
      setHover(Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1)))))
    },
    [n],
  )

  const tickIdx = Array.from({ length: Math.min(xTicks, n) }, (_, i) =>
    Math.round((i / Math.max(1, Math.min(xTicks, n) - 1)) * (n - 1)),
  )

  return (
    <div ref={box} className="w-full">
      {/* Legend doubles as a series toggle. */}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {series
          .filter((s) => !s.quiet)
          .map((s) => {
            const off = hidden.includes(s.key)
            return (
              <button
                key={s.key}
                onClick={() => setHidden((h) => (off ? h.filter((k) => k !== s.key) : [...h, s.key]))}
                className={clsx('flex items-center gap-1.5 text-[11px] transition-opacity', off ? 'opacity-35' : 'opacity-100')}
              >
                <span
                  className={clsx('inline-block rounded-full', s.kind === 'bar' || s.kind === 'area' ? 'h-2 w-2' : 'h-[2px] w-4')}
                  style={{ background: s.tone, opacity: s.kind === 'dashed' ? 0.6 : 1 }}
                />
                <span className="text-[var(--text-2)]">{s.label}</span>
              </button>
            )
          })}
        {(leftLabel || rightLabel) && (
          <span className="label ml-auto hidden sm:block">
            {leftLabel}
            {rightLabel ? ` · right: ${rightLabel}` : ''}
          </span>
        )}
      </div>

      <div className="relative">
        <svg width={w} height={height} className="block select-none overflow-visible">
          <defs>
            {visible.map((s) => (
              <linearGradient key={`g-${s.key}`} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.tone} stopOpacity={s.stacked ? 0.5 : 0.28} />
                <stop offset="100%" stopColor={s.tone} stopOpacity={s.stacked ? 0.28 : 0.01} />
              </linearGradient>
            ))}
          </defs>

          {/* Horizontal gridlines + left axis */}
          {lTicks.map((t) => (
            <g key={`l-${t}`}>
              <line x1={m.left} x2={m.left + plotW} y1={yL(t)} y2={yL(t)} stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
              <text x={m.left - 8} y={yL(t) + 3.5} textAnchor="end" className="fill-[var(--text-3)] font-mono" fontSize={9.5}>
                {leftFormat(t)}
              </text>
            </g>
          ))}

          {/* Right axis */}
          {hasRight &&
            rTicks.map((t) => (
              <text
                key={`r-${t}`}
                x={m.left + plotW + 8}
                y={yR(t) + 3.5}
                textAnchor="start"
                className="fill-[var(--text-3)] font-mono"
                fontSize={9.5}
              >
                {rightFormat(t)}
              </text>
            ))}

          {/* Reference markers */}
          {markers.map((k) => {
            const y = (k.axis === 'right' ? yR : yL)(k.value)
            return (
              <g key={k.label}>
                <line
                  x1={m.left}
                  x2={m.left + plotW}
                  y1={y}
                  y2={y}
                  stroke={k.tone ?? 'rgba(255,255,255,0.32)'}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <text x={m.left + 6} y={y - 5} textAnchor="start" className="fill-[var(--text-2)] font-mono" fontSize={9}>
                  {k.label}
                </text>
              </g>
            )
          })}

          {/* Areas first, then bars, then lines */}
          {visible
            .filter((s) => s.kind === 'area' || s.stacked)
            .map((s) => (
              <motion.path
                key={`a-${s.key}`}
                d={areaPath(s)}
                fill={`url(#grad-${s.key})`}
                stroke="none"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5 }}
              />
            ))}

          {visible
            .filter((s) => s.kind === 'bar')
            .map((s) => (
              <g key={`b-${s.key}`}>
                {s.values.map((v, i) =>
                  Number.isFinite(v) ? (
                    <motion.rect
                      key={i}
                      x={x(i) - barW / 2}
                      width={barW}
                      rx={1.5}
                      fill={s.tone}
                      fillOpacity={hover === null || hover === i ? 0.7 : 0.3}
                      initial={{ y: m.top + plotH, height: 0 }}
                      animate={{ y: yOf(s, v), height: Math.max(0, m.top + plotH - yOf(s, v)) }}
                      transition={{ duration: 0.5, delay: Math.min(i * 0.006, 0.3), ease: [0.32, 0.72, 0, 1] }}
                    />
                  ) : null,
                )}
              </g>
            ))}

          {visible
            .filter((s) => s.kind !== 'bar' && !s.stacked)
            .map((s) => (
              <motion.path
                key={`p-${s.key}`}
                d={linePath(s)}
                fill="none"
                stroke={s.tone}
                strokeWidth={s.kind === 'dashed' ? 1.2 : 1.6}
                strokeDasharray={s.kind === 'dashed' ? '4 4' : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.9, ease: [0.32, 0.72, 0, 1] }}
              />
            ))}

          {/* X axis */}
          <line x1={m.left} x2={m.left + plotW} y1={m.top + plotH} y2={m.top + plotH} stroke="rgba(255,255,255,0.1)" />
          {tickIdx.map((i) => (
            <text key={i} x={x(i)} y={m.top + plotH + 16} textAnchor="middle" className="fill-[var(--text-3)] font-mono" fontSize={9.5}>
              {labels[i]}
            </text>
          ))}

          {/* Crosshair */}
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={m.top} y2={m.top + plotH} stroke="rgba(255,255,255,0.25)" strokeWidth={1} />
              {visible
                .filter((s) => s.kind !== 'bar')
                .map((s) => {
                  const v = s.stacked ? bands.get(s.key)?.hi[hover] : s.values[hover]
                  if (v === undefined || !Number.isFinite(v)) return null
                  return <circle key={s.key} cx={x(hover)} cy={yOf(s, v)} r={3} fill={s.tone} stroke="#08080A" strokeWidth={1.5} />
                })}
            </g>
          )}

          <rect
            x={m.left}
            y={m.top}
            width={plotW}
            height={plotH}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>

        {/* Readout */}
        {hover !== null && (
          <div
            className="veil pointer-events-none absolute top-2 z-20 min-w-[168px] rounded-xl px-3 py-2.5"
            style={{
              left: Math.min(Math.max(8, x(hover) - 84), Math.max(8, w - 190)),
            }}
          >
            <p className="label mb-2">{labels[hover]}</p>
            <div className="space-y-1">
              {visible.map((s) => {
                const v = s.values[hover]
                if (!Number.isFinite(v)) return null
                return (
                  <div key={s.key} className="flex items-center gap-2 text-[11.5px]">
                    <span className="h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: s.tone }} />
                    <span className="text-[var(--text-3)]">{s.label}</span>
                    <span className="numeral ml-auto text-bone">{(s.format ?? ((x2: number) => x2.toFixed(0)))(v)}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {footnote && <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--text-3)]">{footnote}</p>}
    </div>
  )
}

/* ── Categorical bars ─────────────────────────────────────────── */

export function CategoryBars({
  rows,
  height = 210,
  format = (n) => `${Math.round(n)}`,
  secondaryFormat,
  footnote,
}: {
  rows: { label: string; value: number; secondary?: number; tone?: string; note?: string }[]
  height?: number
  format?: (n: number) => string
  secondaryFormat?: (n: number) => string
  footnote?: ReactNode
}) {
  const [box, width] = useMeasure<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const m = { top: 16, right: 12, bottom: 34, left: 54 }
  const w = Math.max(240, width)
  const plotW = Math.max(10, w - m.left - m.right)
  const plotH = Math.max(40, height - m.top - m.bottom)
  const max = Math.max(1, ...rows.map((r) => r.value))
  const ticks = niceTicks(0, max)
  const hi = ticks.length ? Math.max(...ticks) : max
  const step = plotW / Math.max(1, rows.length)
  const barW = Math.min(46, step * 0.56)

  return (
    <div ref={box} className="w-full">
      <div className="relative">
        <svg width={w} height={height} className="block select-none">
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={m.left}
                x2={m.left + plotW}
                y1={m.top + plotH - (t / hi) * plotH}
                y2={m.top + plotH - (t / hi) * plotH}
                stroke="rgba(255,255,255,0.05)"
              />
              <text
                x={m.left - 8}
                y={m.top + plotH - (t / hi) * plotH + 3.5}
                textAnchor="end"
                className="fill-[var(--text-3)] font-mono"
                fontSize={9.5}
              >
                {format(t)}
              </text>
            </g>
          ))}

          {rows.map((r, i) => {
            const cx = m.left + step * i + step / 2
            const h = (r.value / hi) * plotH
            return (
              // Labels are truncated for the axis and can collide, so position is the identity.
              <g key={`${i}-${r.label}`} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
                <rect x={cx - step / 2} y={m.top} width={step} height={plotH} fill="transparent" />
                <motion.rect
                  x={cx - barW / 2}
                  width={barW}
                  rx={3}
                  fill={r.tone ?? TONE.bone}
                  fillOpacity={hover === null || hover === i ? 0.8 : 0.35}
                  initial={{ y: m.top + plotH, height: 0 }}
                  animate={{ y: m.top + plotH - h, height: h }}
                  transition={{ duration: 0.6, delay: i * 0.04, ease: [0.32, 0.72, 0, 1] }}
                />
                {r.secondary !== undefined && secondaryFormat && (
                  <text x={cx} y={m.top + plotH - h - 7} textAnchor="middle" className="fill-[var(--text-3)] font-mono" fontSize={9.5}>
                    {secondaryFormat(r.secondary)}
                  </text>
                )}
                <text x={cx} y={m.top + plotH + 16} textAnchor="middle" className="fill-[var(--text-3)] font-mono" fontSize={9.5}>
                  {r.label}
                </text>
              </g>
            )
          })}
          <line x1={m.left} x2={m.left + plotW} y1={m.top + plotH} y2={m.top + plotH} stroke="rgba(255,255,255,0.1)" />
        </svg>

        {hover !== null && rows[hover] && (
          <div
            className="veil pointer-events-none absolute top-2 z-20 rounded-xl px-3 py-2.5"
            style={{ left: Math.min(Math.max(8, m.left + step * hover), Math.max(8, w - 180)) }}
          >
            <p className="label mb-1.5">{rows[hover].label}</p>
            <p className="numeral text-[13px] text-bone">{format(rows[hover].value)}</p>
            {rows[hover].note && <p className="mt-1 text-[11px] text-[var(--text-3)]">{rows[hover].note}</p>}
          </div>
        )}
      </div>
      {footnote && <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--text-3)]">{footnote}</p>}
    </div>
  )
}

/* ── Funnel ───────────────────────────────────────────────────── */

export function Funnel({
  steps,
  format,
  footnote,
}: {
  steps: { label: string; value: number; rate: number; note: string }[]
  format: (n: number) => string
  footnote?: ReactNode
}) {
  const max = Math.max(1, ...steps.map((s) => s.value))
  return (
    <div className="w-full">
      <div className="space-y-4">
        {steps.map((s, i) => (
          <div key={s.label}>
            <div className="mb-2 flex items-baseline gap-2">
              <span className="text-[12.5px] text-[var(--text-2)]">{s.label}</span>
              <span className="numeral ml-auto text-[15px] text-bone">{format(s.value)}</span>
              {i > 0 && (
                <span className="numeral w-16 text-right text-[11.5px]" style={{ color: TONE.blue }}>
                  {(s.rate * 100).toFixed(2)}%
                </span>
              )}
            </div>
            <div className="relative h-8 overflow-hidden rounded-lg bg-white/[0.035]">
              <motion.div
                className="h-full rounded-lg"
                style={{ background: `linear-gradient(90deg, ${TONE.blue}, color-mix(in srgb, ${TONE.blue} 40%, transparent))` }}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(1.5, (s.value / max) * 100)}%` }}
                transition={{ duration: 0.8, delay: i * 0.12, ease: [0.32, 0.72, 0, 1] }}
              />
              <span className="absolute inset-y-0 left-3 flex items-center text-[11px] text-[var(--text-2)]">{s.note}</span>
            </div>
            {i < steps.length - 1 && (
              <p className="mt-2 pl-1 text-[11px] text-[var(--text-4)]">
                ↓ {((1 - steps[i + 1].rate) * 100).toFixed(2)}% drop off before {steps[i + 1].label.toLowerCase()}
              </p>
            )}
          </div>
        ))}
      </div>
      {footnote && <p className="mt-4 text-[11.5px] leading-relaxed text-[var(--text-3)]">{footnote}</p>}
    </div>
  )
}

/* ── Scatter ──────────────────────────────────────────────────── */

export function Scatter({
  points,
  targetY,
  height = 260,
  xFormat,
  yFormat,
  xLabel,
  yLabel,
  footnote,
}: {
  points: { id: string; label: string; x: number; y: number; size: number; tone: string; detail: string }[]
  targetY: number
  height?: number
  xFormat: (n: number) => string
  yFormat: (n: number) => string
  xLabel: string
  yLabel: string
  footnote?: ReactNode
}) {
  const [box, width] = useMeasure<HTMLDivElement>()
  const [hover, setHover] = useState<string | null>(null)
  const m = { top: 18, right: 20, bottom: 34, left: 54 }
  const w = Math.max(240, width)
  const plotW = Math.max(10, w - m.left - m.right)
  const plotH = Math.max(40, height - m.top - m.bottom)

  const xTicks = niceTicks(0, Math.max(1, ...points.map((p) => p.x)))
  const yTicks = niceTicks(0, Math.max(targetY * 1.2, ...points.map((p) => p.y)))
  const xHi = Math.max(...xTicks, 1)
  const yHi = Math.max(...yTicks, 1)
  const maxSize = Math.max(1, ...points.map((p) => p.size))

  const px = (v: number) => m.left + (v / xHi) * plotW
  const py = (v: number) => m.top + plotH - (v / yHi) * plotH
  const r = (v: number) => 5 + Math.sqrt(v / maxSize) * 16

  return (
    <div ref={box} className="w-full">
      <div className="relative">
        <svg width={w} height={height} className="block select-none">
          {/* Quadrant wash: above target is where budget belongs. */}
          <rect x={m.left} y={m.top} width={plotW} height={py(targetY) - m.top} fill={TONE.green} opacity={0.045} />
          <rect x={m.left} y={py(targetY)} width={plotW} height={m.top + plotH - py(targetY)} fill={TONE.red} opacity={0.045} />

          {yTicks.map((t) => (
            <g key={`y${t}`}>
              <line x1={m.left} x2={m.left + plotW} y1={py(t)} y2={py(t)} stroke="rgba(255,255,255,0.05)" />
              <text x={m.left - 8} y={py(t) + 3.5} textAnchor="end" className="fill-[var(--text-3)] font-mono" fontSize={9.5}>
                {yFormat(t)}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={`x${t}`} x={px(t)} y={m.top + plotH + 16} textAnchor="middle" className="fill-[var(--text-3)] font-mono" fontSize={9.5}>
              {xFormat(t)}
            </text>
          ))}

          <line x1={m.left} x2={m.left + plotW} y1={py(targetY)} y2={py(targetY)} stroke="rgba(255,255,255,0.4)" strokeDasharray="4 4" />
          <text x={m.left + plotW} y={py(targetY) - 6} textAnchor="end" className="fill-[var(--text-2)] font-mono" fontSize={9}>
            blended target {yFormat(targetY)}
          </text>

          {points.map((p, i) => (
            <motion.g
              key={p.id}
              onPointerEnter={() => setHover(p.id)}
              onPointerLeave={() => setHover(null)}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.05, ...spring }}
              style={{ transformOrigin: `${px(p.x)}px ${py(p.y)}px` }}
            >
              <circle
                cx={px(p.x)}
                cy={py(p.y)}
                r={r(p.size)}
                fill={p.tone}
                fillOpacity={hover === null || hover === p.id ? 0.26 : 0.1}
                stroke={p.tone}
                strokeOpacity={hover === null || hover === p.id ? 0.85 : 0.35}
                strokeWidth={1.2}
              />
            </motion.g>
          ))}

          <line x1={m.left} x2={m.left + plotW} y1={m.top + plotH} y2={m.top + plotH} stroke="rgba(255,255,255,0.1)" />
          <text x={m.left + plotW} y={m.top + plotH + 30} textAnchor="end" className="fill-[var(--text-2)] font-mono" fontSize={9}>
            {xLabel} →
          </text>
          <text x={m.left - 44} y={m.top + 4} className="fill-[var(--text-2)] font-mono" fontSize={9}>
            ↑ {yLabel}
          </text>
        </svg>

        {hover && (
          <div
            className="veil pointer-events-none absolute z-20 max-w-[240px] rounded-xl px-3 py-2.5"
            style={{
              left: Math.min(Math.max(8, px(points.find((p) => p.id === hover)!.x) + 12), Math.max(8, w - 250)),
              top: Math.max(4, py(points.find((p) => p.id === hover)!.y) - 46),
            }}
          >
            <p className="mb-1 text-[12px] text-bone">{points.find((p) => p.id === hover)!.label}</p>
            <p className="numeral text-[11px] text-[var(--text-3)]">{points.find((p) => p.id === hover)!.detail}</p>
          </div>
        )}
      </div>
      {footnote && <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--text-3)]">{footnote}</p>}
    </div>
  )
}

/* ── Carousel ─────────────────────────────────────────────────── */

export interface Slide {
  id: string
  title: string
  hint?: string
  stats?: { label: string; value: string; tone?: string }[]
  render: () => ReactNode
  read?: ReactNode
}

export function ChartCarousel({ slides, storageKey }: { slides: Slide[]; storageKey?: string }) {
  const [[index, dir], setIndex] = useState<[number, number]>([0, 0])
  const wrap = useRef<HTMLDivElement>(null)

  const go = useCallback(
    (next: number) => {
      const clamped = (next + slides.length) % slides.length
      setIndex(([cur]) => [clamped, clamped > cur || (cur === slides.length - 1 && clamped === 0) ? 1 : -1])
    },
    [slides.length],
  )

  // Arrow keys drive the deck whenever it is the thing you are looking at.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)
      if (typing || !wrap.current) return
      const rect = wrap.current.getBoundingClientRect()
      const onScreen = rect.top < window.innerHeight * 0.8 && rect.bottom > 0
      if (!onScreen) return
      if (e.key === 'ArrowRight') go(index + 1)
      if (e.key === 'ArrowLeft') go(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, index])

  useEffect(() => {
    if (storageKey) setIndex([0, 0])
  }, [storageKey])

  const slide = slides[index]

  return (
    <div ref={wrap} className="card overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="text-[14px] font-medium tracking-[-0.02em] text-bone">{slide.title}</h2>
          {slide.hint && <p className="label mt-1">{slide.hint}</p>}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={() => go(index - 1)}
            aria-label="Previous chart"
            className="grid h-8 w-8 place-items-center rounded-full border border-white/[0.07] bg-white/[0.03] text-[var(--text-3)] transition hover:text-bone"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="numeral w-12 text-center text-[11px] text-[var(--text-4)]">
            {index + 1}/{slides.length}
          </span>
          <button
            onClick={() => go(index + 1)}
            aria-label="Next chart"
            className="grid h-8 w-8 place-items-center rounded-full border border-white/[0.07] bg-white/[0.03] text-[var(--text-3)] transition hover:text-bone"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Slide stats */}
      {slide.stats && slide.stats.length > 0 && (
        <div className="flex flex-wrap gap-x-8 gap-y-3 border-y border-white/[0.05] px-5 py-3.5">
          {slide.stats.map((s) => (
            <div key={s.label}>
              <p className="label mb-1">{s.label}</p>
              <p className="numeral text-[16px]" style={{ color: s.tone ?? 'var(--text)' }}>
                {s.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Track */}
      <div className="relative overflow-hidden px-5 py-5">
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={slide.id}
            custom={dir}
            initial={{ opacity: 0, x: dir >= 0 ? 40 : -40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir >= 0 ? -40 : 40 }}
            transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.14}
            onDragEnd={(_, info) => {
              if (info.offset.x < -70 || info.velocity.x < -450) go(index + 1)
              else if (info.offset.x > 70 || info.velocity.x > 450) go(index - 1)
            }}
            className="cursor-grab active:cursor-grabbing"
          >
            {slide.render()}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* The written read for this chart */}
      {slide.read && (
        <div className="border-t border-white/[0.05] px-5 py-4">
          <p className="label mb-2">What this says</p>
          <div className="max-w-3xl space-y-2 text-[12.5px] leading-relaxed text-[var(--text-2)]">{slide.read}</div>
        </div>
      )}

      {/* Dots */}
      <div className="flex items-center justify-center gap-1.5 border-t border-white/[0.05] px-5 py-3.5">
        {slides.map((s, i) => (
          <button
            key={s.id}
            onClick={() => go(i)}
            aria-label={s.title}
            title={s.title}
            className="group relative py-1.5"
          >
            <span
              className={clsx(
                'block h-[3px] rounded-full transition-all duration-300',
                i === index ? 'w-7 bg-bone' : 'w-3 bg-white/20 group-hover:bg-white/40',
              )}
            />
          </button>
        ))}
        <span className="label ml-3 hidden sm:block">← → or swipe</span>
      </div>
    </div>
  )
}
