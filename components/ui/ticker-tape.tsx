// provenance: original
"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"
import { usePointed } from "@/components/ui/use-pointed"

/* Ticker Tape, rebuilt through the ssych-component skill (2026-09-29).
   What changed against the version before it (in git history), and why:
   · no card: the 12px corner, the outline, the inner highlight and the card ground are
     gone, the tape runs on the page
   · the ends fade through a mask, not through two strips painted in the card colour, so
     it sits on any ground
   · tabular numerals are set once on the root
   2026-10-02 audit: his call that anything streaming runs only while pointed at, so the
   tape stands still at rest and drifts while the pointer is on it (usePointed; in view on
   touch). A finger resting on a symbol (pressing it) or keyboard focus on it holds the tape,
   keeps that symbol full and dims the rest; each symbol is a real button now, so the
   keyboard can reach and hold it. Each symbol carries its mark through a renderIcon slot
   (the preview passes the real company marks). The preview stage is 160px.
   2026-11-09 motion pass: the drift eases up to speed and coasts to a stop (RAMP). The loop
   itself is a Web Animation on the compositor; only its playback rate is stepped per frame,
   and only for the ramp.
   Formulas: none; every figure is the caller's (price, and the signed move on the day in percent). */

const GREEN = "var(--chart-up)"
const RED = "var(--chart-down)"

/** one full loop of the tape, seconds */
const LOOP = 30
/** the tape eases up to speed and coasts to a stop on this time constant, seconds (settles
    in about 0.35s), so pointing at it or pressing a symbol never jolts it */
const RAMP = 0.12
/** both ends fade out over 40px */
const FADE = "linear-gradient(90deg, transparent, black 40px, black calc(100% - 40px), transparent)"

export interface TickerRow {
  symbol: string
  price: number
  /** signed move on the day, percent */
  change: number
}

/* 2026-11-27: demo data moved from crypto to stocks and FX (Savva: traditional finance names everywhere) */
const DEFAULT_ROWS: TickerRow[] = [
  { symbol: "GOOGL", price: 176.42, change: 1.84 },
  { symbol: "META", price: 585.3, change: -0.62 },
  { symbol: "NVDA", price: 138.27, change: 2.41 },
  { symbol: "AAPL", price: 229.86, change: 0.34 },
  { symbol: "SPY", price: 601.12, change: -0.18 },
  { symbol: "TSLA", price: 250.08, change: 4.07 },
  { symbol: "JPM", price: 212.47, change: -1.29 },
  { symbol: "AMZN", price: 227.48, change: 0.91 },
  { symbol: "MSFT", price: 452.3, change: -0.44 },
  { symbol: "VIX", price: 14.82, change: -3.15 },
]

const fmtPrice = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/* one pass of the symbols, rendered twice so −50% lands exactly on the seam */
function Pass({
  rows,
  hot,
  onHot,
  hidden,
  renderIcon,
}: {
  rows: TickerRow[]
  hot: string | null
  onHot: (symbol: string | null) => void
  hidden?: boolean
  renderIcon?: (symbol: string, size: number) => ReactNode
}) {
  return (
    <div className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {rows.map((r) => {
        const up = r.change >= 0
        return (
          <button
            key={r.symbol}
            type="button"
            tabIndex={hidden ? -1 : 0}
            aria-label={`${r.symbol} ${fmtPrice(r.price)}, ${up ? "up" : "down"} ${Math.abs(r.change).toFixed(2)}%`}
            onPointerDown={() => onHot(r.symbol)}
            onPointerUp={() => onHot(null)}
            onPointerLeave={() => onHot(null)}
            onFocus={() => onHot(r.symbol)}
            onBlur={() => onHot(null)}
            className={cn(
              "flex items-center gap-2 rounded-[10px] px-5 py-1 outline-none transition-opacity duration-200 focus-visible:bg-foreground/[0.06]",
              hot !== null && hot !== r.symbol && "opacity-45",
            )}
          >
            {renderIcon && <span className="grid shrink-0 place-items-center">{renderIcon(r.symbol, 14)}</span>}
            <span className="text-[12px] font-semibold text-foreground/90">{r.symbol}</span>
            <span className="text-[12px] text-foreground/70">{fmtPrice(r.price)}</span>
            <span className="text-[11px]" style={{ color: up ? GREEN : RED }}>
              {up ? "+" : "−"}
              {Math.abs(r.change).toFixed(2)}%
            </span>
          </button>
        )
      })}
    </div>
  )
}

export interface TickerTapeProps {
  rows?: TickerRow[]
  /** a symbol's mark (a company logo) at `size` px; letters are never drawn for it */
  renderIcon?: (symbol: string, size: number) => ReactNode
  className?: string
}

/**
 * A finance tape, the kind that runs under a market header. At rest it stands still; while
 * it is pointed at, the symbols drift left on a seamless loop. Pressing a symbol, or focusing
 * it, holds the tape and steps the others back. Signed moves read green up, red down.
 * Reduced motion shows the tape standing still.
 */
export function TickerTape({ rows = DEFAULT_ROWS, renderIcon, className }: TickerTapeProps) {
  const reduced = useReducedMotion()
  const pointed = usePointed()
  const [hot, setHot] = useState<string | null>(null)
  const running = pointed.live && hot === null
  const track = useRef<HTMLDivElement>(null)
  /* the loop, and its speed 0..1 of full; both outlive a re-render */
  const loop = useRef<Animation | null>(null)
  const speed = useRef(0)

  useEffect(() => {
    const el = track.current
    if (reduced || !el) return
    const a = el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-50%)" }], {
      duration: LOOP * 1000,
      iterations: Infinity,
    })
    a.pause()
    a.playbackRate = 0
    speed.current = 0
    loop.current = a
    return () => {
      a.cancel()
      loop.current = null
    }
  }, [reduced])

  /* ramp the playback rate toward full (or zero), then leave the loop to the compositor */
  useEffect(() => {
    const a = loop.current
    if (reduced || !a) return
    const target = running ? 1 : 0
    if (running && a.playState !== "running") a.play()
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      speed.current += (target - speed.current) * (1 - Math.exp(-dt / RAMP))
      if (Math.abs(target - speed.current) < 0.002) speed.current = target
      a.playbackRate = speed.current
      if (speed.current !== target) raf = requestAnimationFrame(tick)
      else if (target === 0) a.pause()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, reduced])

  return (
    <div
      ref={pointed.ref}
      {...pointed.bind}
      className={cn("w-full max-w-[560px] overflow-hidden py-2 tabular-nums", className)}
      style={{ maskImage: FADE, WebkitMaskImage: FADE }}
      role="marquee"
      aria-label={`Market ticker tape, ${rows.length} symbols`}
      /* focus can scroll a clipped box to show a symbol; the tape keeps its own place */
      onScroll={(e) => {
        e.currentTarget.scrollLeft = 0
      }}
    >
      {reduced ? (
        <Pass rows={rows} hot={hot} onHot={setHot} renderIcon={renderIcon} />
      ) : (
        <div ref={track} className="flex w-max">
          <Pass rows={rows} hot={hot} onHot={setHot} renderIcon={renderIcon} />
          <Pass rows={rows} hot={hot} onHot={setHot} renderIcon={renderIcon} hidden />
        </div>
      )}
    </div>
  )
}
