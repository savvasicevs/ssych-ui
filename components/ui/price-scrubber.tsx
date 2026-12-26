// provenance: original
"use client"

import { useId, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"
import { MEASURE_REST, MeasureAnchor, MeasureBand, useMeasure } from "@/components/ui/chart-measure"
import { AxisTag } from "@/components/ui/chart-overlay"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { useWidth } from "@/components/ui/use-width"

/* Price Scrubber: the wide price chart (560px, the Price chart family's width).
   A magnet crosshair snaps to the real datum, the pointed price is tagged on the axis,
   and scrubbing reads the point into the header in place, recolouring the chart off the
   window's first price. A soft wash rides the cursor.
   2026-10-02 audit: brought into the one chart language. The header has the three tiers
   (spec 14.1): the name at /45 with the symbol at /90 on the right, the price at 26px with
   its cents at /35, then the move in its hue and the window ("past year", or the pointed
   time) at /45; a new `name` prop carries the company, and the sample is Broadcom (AVGO)
   so the two ends of the label row do not read the same. The pointed value is the shared
   AxisTag (it drew its own square badges) and the time badge on the foot is gone since the
   header reads the time. Gridlines are solid at 5%, the axis prints dollars at 9px /45,
   and the timeframe pills are the shared SegmentedControl in the header, not a hand made
   row under the plot.
   2026-11-10: a new `measure` prop (off by default) turns on drag to measure
   (chart-measure.tsx, shared with Candlestick). Press on the chart and drag sideways: the
   stretch between the press and the pointer lights up, the rest of the line rests at 0.45,
   and the header reads the stretch in place: the price at its later end, the move and the
   percent across it, and its two times. Letting go keeps it until the next press or
   Escape. From the keyboard the arrows point and Shift with an arrow measures.
   2026-12-26: in a box narrower than its 560px the chart is drawn again at the width it
   gets (use-width.ts), so nothing is cut and the axis keeps its 9px; under 420px the
   timeframe switch goes below the price, where the two no longer fit side by side.
   Formulas:
   · move = the pointed price (or the last) − the window's first price
   · percent = move ÷ the window's first price × 100
   · measured move = the stretch's later price − its earlier price
   · measured percent = measured move ÷ the stretch's earlier price × 100 */

const EASE = [0.16, 1, 0.3, 1] as const
const GREEN = "var(--chart-up)"
const RED = "var(--chart-down)"

const TF = ["1D", "1W", "1M", "1Y", "All"] as const
export type ScrubTimeframe = (typeof TF)[number]

const N: Record<ScrubTimeframe, number> = { "1D": 78, "1W": 84, "1M": 90, "1Y": 120, All: 150 }

/** Deterministic walk per timeframe (LCG); 1M trends down so red earns its keep. */
function makeSeries(tf: ScrubTimeframe): number[] {
  let s = 1000 + TF.indexOf(tf) * 733
  const n = N[tf]
  const drift = tf === "1M" ? -0.22 : 0.28
  let v = 178
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    v += (s / 0x7fffffff - 0.5) * 2.2 + drift * 0.08
    out.push(v)
  }
  return out
}

function timeLabel(tf: ScrubTimeframe, f: number): string {
  const clamp = (x: number, top: number) => Math.max(0, Math.min(top, x))
  switch (tf) {
    case "1D": {
      const m = 570 + Math.round(f * 390)
      return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
    }
    case "1W":
      return ["Mon", "Tue", "Wed", "Thu", "Fri"][clamp(Math.floor(f * 5), 4)]
    case "1M":
      return `Day ${1 + Math.round(f * 29)}`
    case "1Y":
      return ["Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul"][clamp(Math.floor(f * 12), 11)]
    case "All":
      return `’${22 + clamp(Math.floor(f * 4), 4)}`
  }
}

const AXES: Record<ScrubTimeframe, string[]> = {
  "1D": ["09:30", "11:30", "13:30", "15:30"],
  "1W": ["Mon", "Wed", "Fri"],
  "1M": ["Wk 1", "Wk 2", "Wk 3", "Wk 4"],
  "1Y": ["Aug", "Nov", "Feb", "May"],
  All: ["’22", "’23", "’24", "’25", "’26"],
}

/** what the move is measured over, at rest */
const WINDOW: Record<ScrubTimeframe, string> = { "1D": "today", "1W": "past week", "1M": "past month", "1Y": "past year", All: "all time" }

const axisUsd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`
const fmtPrice = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** the width it is made for; a narrower box draws it again to fit */
const FULL_W = 560
/** under this the price and the timeframe switch take a line each */
const STACK_W = 420
const H = 220
const PAD = { l: 10, r: 66, t: 18, b: 26 }
const PLOT_H = H - PAD.t - PAD.b

/* the hover wash: half-width of the falloff in svg units and how far the rest of
   the series drops back while it is lit; the ramp plateaus around the cursor
   and tails off steeply, peaking under 1 so it reads as brightness, not bloom */
const SPOT = 215
const SPOT_DIM = 0.2
const SPOT_STOPS: [number, number][] = [
  [0, 0],
  [0.1, 0],
  [0.22, 0.05],
  [0.32, 0.2],
  [0.4, 0.5],
  [0.5, 0.78],
  [0.6, 0.5],
  [0.68, 0.2],
  [0.78, 0.05],
  [0.9, 0],
  [1, 0],
]

/**
 * The scrub chart: a magnet crosshair snaps to the real datum with the price
 * tagged on the axis, and scrubbing updates the header, which recolours the
 * whole chart off the reference price. A soft wash rides the
 * cursor, so the line reads lighter under the pointer and settles back on the
 * far sides. Timeframe pills morph the chart in place. With `measure` on, a press dragged
 * sideways lights the stretch under it and the header reads the move across that stretch.
 */
export function PriceScrubber({
  name = "Broadcom",
  symbol = "AVGO",
  timeframe = "1Y",
  measure = false,
  className,
}: {
  /** the company or market's name, on the label row's left */
  name?: string
  symbol?: string
  /** the timeframe the chart opens on */
  timeframe?: ScrubTimeframe
  /** press and drag sideways to measure the move across a stretch; it stays until the next press or Escape */
  measure?: boolean
  className?: string
}) {
  const reduced = useReducedMotion()
  const uid = useId().replace(/:/g, "")
  const [boxRef, W] = useWidth<HTMLDivElement>(FULL_W)
  const PLOT_W = W - PAD.l - PAD.r
  const svgRef = useRef<SVGSVGElement>(null)
  const [tf, setTf] = useState<ScrubTimeframe>(timeframe)

  const data = useMemo(() => makeSeries(tf), [tf])
  const n = data.length
  const { min, max } = useMemo(() => {
    const lo = Math.min(...data)
    const top = Math.max(...data)
    const pad = (top - lo) * 0.08
    return { min: lo - pad, max: top + pad }
  }, [data])

  const x = (i: number) => PAD.l + (i / (n - 1)) * PLOT_W
  const y = (v: number) => PAD.t + (1 - (v - min) / (max - min || 1)) * PLOT_H

  /* pointing reads one datum; with `measure` on, a press dragged sideways measures a stretch (chart-measure.tsx) */
  const { hi, span, point, bind, reset } = useMeasure({
    ref: svgRef,
    width: W,
    at: (px) => Math.round(((px - PAD.l) / PLOT_W) * (n - 1)),
    count: n,
    enabled: measure,
  })

  /* the header reads a window: the measured stretch, else the window's start to the pointed price (or the last) */
  const fromIdx = span ? span.from : 0
  const activeIdx = span ? span.to : (hi ?? n - 1)
  const reference = data[fromIdx]
  const activeVal = data[activeIdx]
  const delta = activeVal - reference
  const deltaPct = (delta / reference) * 100
  const up = delta >= 0
  const hue = up ? GREEN : RED

  const line = data.map((v, idx) => `${idx === 0 ? "M" : "L"}${x(idx).toFixed(1)},${y(v).toFixed(1)}`).join(" ")
  const area = `${line} L${x(n - 1).toFixed(1)},${H - PAD.b} L${x(0).toFixed(1)},${H - PAD.b} Z`
  /* the crosshair stands on the pointed datum, or on a measure's moving end */
  const crossIdx = point ?? n - 1
  const crossVal = data[crossIdx]
  const badgeY = y(crossVal)
  const crossX = x(crossIdx)
  const fromLabel = timeLabel(tf, fromIdx / (n - 1))
  const toLabel = timeLabel(tf, activeIdx / (n - 1))
  const tagY = Math.max(PAD.t + 8, Math.min(H - PAD.b - 8, badgeY))
  const [whole, cents] = fmtPrice(activeVal).split(".")

  return (
    <div ref={boxRef} className={cn("w-[560px] max-w-full", className)}>
      {/* the header, three tiers (spec 14.1); scrubbing reads the point in place, the timeframe switch sits on its right */}
      <div className="mb-3 flex items-baseline justify-between text-[12px]">
        <span className="truncate text-foreground/45">{name}</span>
        <span className="shrink-0 pl-3 font-medium text-foreground/90">{symbol}</span>
      </div>
      <div className={cn("mb-2 flex tabular-nums", W < STACK_W ? "flex-col items-start gap-3" : "items-end justify-between gap-4")} role="status">
        <div>
          <p className="m-0 text-[26px] font-semibold leading-none tracking-[-0.02em] text-foreground/90">
            {whole}
            <span className="text-foreground/35">.{cents}</span>
          </p>
          <p className="mb-0 mt-2 flex items-baseline gap-[7px] text-[12px] font-medium" style={{ color: hue }}>
            <span>
              {up ? "+" : "−"}
              {fmtPrice(Math.abs(delta))} · {up ? "+" : "−"}
              {Math.abs(deltaPct).toFixed(2)}%
            </span>
            <span className="font-normal text-foreground/45">
              {span ? (fromLabel === toLabel ? toLabel : `${fromLabel} to ${toLabel}`) : hi === null ? WINDOW[tf] : toLabel}
            </span>
          </p>
        </div>
        <SegmentedControl
          options={[...TF]}
          value={tf}
          onChange={(v) => {
            setTf(v as ScrubTimeframe)
            reset()
          }}
          label="Timeframe"
          className="shrink-0"
        />
      </div>

      <svg
        ref={svgRef}
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        className={cn("block cursor-crosshair touch-none", measure && "select-none outline-none")}
        role="img"
        aria-label={`${name} (${symbol}) price over the ${WINDOW[tf]}, ${fmtPrice(data[n - 1])}`}
        {...bind}
      >
        <defs>
          <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hue} stopOpacity="0.16" />
            <stop offset="100%" stopColor={hue} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${uid}-hot`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hue} stopOpacity="0.24" />
            <stop offset="100%" stopColor={hue} stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((f) => {
          const gy = PAD.t + f * PLOT_H
          /* a figure steps aside while the pointed tag sits on it */
          const under = point !== null && Math.abs(gy - tagY) < 12
          return (
            <g key={f}>
              <line x1={PAD.l} y1={gy} x2={W - PAD.r} y2={gy} stroke="var(--foreground)" strokeOpacity={0.05} />
              <text
                x={W - PAD.r + 8}
                y={gy + 3}
                fontSize={9}
                fill="var(--foreground)"
                fillOpacity={0.45}
                className="tabular-nums"
                style={{ opacity: under ? 0 : 1, transition: reduced ? "none" : "opacity 150ms" }}
              >
                {axisUsd(max - f * (max - min))}
              </text>
            </g>
          )
        })}

        {AXES[tf].map((t, idx, arr) => (
          <text key={t} x={PAD.l + (idx / (arr.length - 1)) * PLOT_W} y={H - 8} textAnchor={idx === 0 ? "start" : idx === arr.length - 1 ? "end" : "middle"} fontSize={9} fill="var(--foreground)" fillOpacity={0.45}>
            {t}
          </text>
        ))}

        {/* area and line, re-keyed on the timeframe so they redraw; they sit back while scrubbing, and rest at 0.45 around a measured stretch */}
        <g opacity={span ? MEASURE_REST : hi === null ? 1 : SPOT_DIM} style={{ transition: reduced ? "none" : "opacity 0.22s" }}>
          <motion.path key={`a-${tf}`} d={area} fill={`url(#${uid}-fill)`} initial={{ opacity: reduced ? 1 : 0 }} animate={{ opacity: 1 }} transition={reduced ? { duration: 0 } : { duration: 0.4, ease: EASE, delay: 0.35 }} />
          <motion.path key={`l-${tf}`} d={line} fill="none" stroke={hue} strokeWidth={1.8} strokeLinejoin="round" initial={{ pathLength: reduced ? 1 : 0 }} animate={{ pathLength: 1 }} transition={reduced ? { duration: 0 } : { duration: 0.85, ease: EASE }} />
        </g>

        {/* the wash: a full-strength copy revealed through a mask that rides the cursor */}
        <AnimatePresence>
          {hi !== null && !span && (
            <motion.g key="spot" pointerEvents="none" initial={{ opacity: reduced ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.16 } }} transition={reduced ? { duration: 0 } : { duration: 0.2, ease: EASE }}>
              <defs>
                <linearGradient id={`${uid}-ramp`} gradientUnits="userSpaceOnUse" x1={crossX - SPOT} y1="0" x2={crossX + SPOT} y2="0">
                  {SPOT_STOPS.map(([offset, o]) => (
                    // oxlint-disable-next-line shadcn/no-raw-colors -- mask stop: a mask reads luminance, so it stays white in both themes
                    <stop key={offset} offset={`${offset * 100}%`} stopColor="white" stopOpacity={o} />
                  ))}
                </linearGradient>
                <mask id={`${uid}-mask`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
                  <rect x={0} y={0} width={W} height={H} fill={`url(#${uid}-ramp)`} />
                </mask>
              </defs>
              <g mask={`url(#${uid}-mask)`}>
                <path d={area} fill={`url(#${uid}-hot)`} />
                <path d={line} fill="none" stroke={hue} strokeWidth={1.8} strokeLinejoin="round" />
              </g>
            </motion.g>
          )}
        </AnimatePresence>

        {/* the measured stretch: a band in the move's hue and the series at full strength inside it (chart-measure.tsx) */}
        <MeasureBand span={span} x={x} top={PAD.t} bottom={H - PAD.b} color={hue}>
          <path d={area} fill={`url(#${uid}-hot)`} />
          <path d={line} fill="none" stroke={hue} strokeWidth={1.8} strokeLinejoin="round" />
        </MeasureBand>

        {/* magnet crosshair: rule, snapped dot and the pointed price tagged on the axis (chart-overlay.tsx); a measure adds the rule where its press landed */}
        {point !== null && (
          <g pointerEvents="none">
            <MeasureAnchor span={span} x={x} top={PAD.t} bottom={H - PAD.b} />
            <line x1={crossX} y1={PAD.t} x2={crossX} y2={H - PAD.b} stroke="var(--foreground)" strokeOpacity={0.2} strokeWidth={1} />
            <line x1={PAD.l} y1={badgeY} x2={W - PAD.r} y2={badgeY} stroke="var(--foreground)" strokeOpacity={0.14} strokeDasharray="3 3" strokeWidth={1} />
            <circle cx={crossX} cy={badgeY} r={3.5} fill={hue} stroke="var(--background)" strokeWidth={1.75} />
            <AxisTag x={W - PAD.r + 4} y={tagY} width={58} color={hue}>
              {fmtPrice(crossVal)}
            </AxisTag>
          </g>
        )}
      </svg>
    </div>
  )
}
