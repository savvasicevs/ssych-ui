// provenance: original
"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { ChevronDown } from "lucide-react"

import { cn } from "@/lib/utils"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { useWidth } from "@/components/ui/use-width"

/* Trade Journal Table, rebuilt through the ssych-component skill (2026-09-29).
   What changed against the version before it (in git history), and why:
   · no card, outline or drop shadow: rows sit on the page and part by one hairline
   · the title is plain 13px text, not a heading tag; the page owns the headings
   · the side and the outcome lost their pills, and the check and cross icons with their
     3px strokes are gone. Long and short are coloured words, and so is the outcome: a
     win is green and a loss red (2026-09-30, the pass and fail colour came back)
   · the net P&L formula moved out of a browser tooltip into the line under the table,
     where pointing at a row, or tabbing to it, writes it out; at rest that line sums the
     net of the trades on screen
   · pointing at a row dims the others
   · the range switcher is the quiet pill: 28px tall, one sliding fill at 8% ink
   2026-10-02 audit: the line under the table no longer sums the trades at rest; it reads
   only the pointed row's formula, wraps to a second line inside a fixed two line height so
   a long formula is never cut, and keeps its height empty at rest (the net total and the
   count stay in the aria-label). The count beside the title is gone. The range switch is
   the shared SegmentedControl. Heads are 10.5px /45 and sort on a click, the sorted one /90
   with a chevron, date (newest first) by default. An open trade shows an en dash under
   Net P&L, since it has no net yet; its entry fee is in its pointed formula.
   2026-12-26: seven columns need 572px, so in a narrower box (a phone, a side panel) the
   table folds to four of two lines, heads and rows alike: the day over its time, the asset
   over its side, the size over its entry, the net over its outcome. Every figure and every
   sort is still there.
   Formulas:
   · fees  0.05% × notional per side: 2 sides on a closed trade, 1 on an open one
   · net   gross P&L − fees (closed trades)
   · range the trades opened within 7 or 30 days of the newest one */

const EASE = [0.16, 1, 0.3, 1] as const
const GREEN = "var(--chart-up)"
const RED = "var(--chart-down)"

export type TradeSide = "Long" | "Short"
export type TradeOutcome = "Open" | "Win" | "Loss"

export interface JournalRow {
  id: string
  /** ISO date; shown as "Aug 23, 15:09" */
  at: string
  asset: string
  side: TradeSide
  /** position size in units and its notional in $ */
  qty: number
  notional: number
  entry: number
  exit: number | null
  /** gross P&L in $; null while open */
  pnl: number | null
  /** slippage in % of notional */
  slippage: number
  /** hold time in minutes; null while open */
  holdMin: number | null
  status: TradeOutcome
}

/* fees are one flat rule so net is always derivable: net = gross − 0.05% of
   notional per side (two sides on a closed trade, one on an open one) */
const FEE_RATE = 0.0005
const fees = (r: JournalRow) => r.notional * FEE_RATE * (r.status === "Open" ? 1 : 2)
const net = (r: JournalRow) => (r.pnl ?? 0) - fees(r)

/* 2026-11-27: demo data moved from crypto to stocks and FX (Savva: traditional finance names everywhere).
   NVDA shares: gross P&L = (exit − entry) × qty for a long, (entry − exit) × qty for a short;
   notional = entry × qty */
const DEFAULT_ROWS: JournalRow[] = [
  { id: "t-1041877-6", at: "2026-08-23T15:09:00", asset: "NVDA", side: "Long", qty: 90, notional: 12046.5, entry: 133.85, exit: null, pnl: null, slippage: 0, holdMin: null, status: "Open" },
  { id: "t-1041877-5", at: "2026-07-30T11:22:00", asset: "NVDA", side: "Long", qty: 40, notional: 4649.6, entry: 116.24, exit: 131.44, pnl: 608, slippage: 0, holdMin: 1445, status: "Win" },
  { id: "t-1041877-4", at: "2026-07-27T16:11:00", asset: "NVDA", side: "Short", qty: 25, notional: 3240.5, entry: 129.62, exit: 129.01, pnl: 15.25, slippage: 0.02, holdMin: 16, status: "Win" },
  { id: "t-1041877-3", at: "2026-07-20T17:27:00", asset: "NVDA", side: "Short", qty: 10, notional: 1287.5, entry: 128.75, exit: 130.89, pnl: -21.4, slippage: 0, holdMin: 966, status: "Loss" },
  { id: "t-1041877-2", at: "2026-07-20T16:18:00", asset: "NVDA", side: "Long", qty: 30, notional: 3852.9, entry: 128.43, exit: 128.96, pnl: 15.9, slippage: 0, holdMin: 887, status: "Win" },
]

/** a range keeps the trades opened within that many days of the newest one */
const RANGES = [
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "All", days: Infinity },
] as const
type Range = (typeof RANGES)[number]["label"]

const COLS = "96px minmax(0,1fr) 52px 64px 84px 84px 56px"
/** what the seven columns and their gaps need; under it they pair up on two lines */
const FOLD_W = 572
const FOLD_COLS = "40px minmax(0,1.2fr) minmax(44px,1fr) minmax(70px,1.2fr)"
/** two lines filled a column at a time: date, then asset and side, size and entry, net and status */
const FOLD_GRID = "grid grid-flow-col grid-rows-2 gap-x-3 gap-y-0.5"
const DAY_MS = 86_400_000

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
function dayAndTime(iso: string) {
  const [d, t] = iso.split("T")
  const [, m, day] = d.split("-").map(Number)
  return [`${MONTHS[m - 1]} ${day}`, t.slice(0, 5)]
}
const fmtDate = (iso: string) => dayAndTime(iso).join(", ")
const money = (n: number, dp = 2) =>
  `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`
const signed = (n: number) => `${n < 0 ? "−" : "+"}${money(n)}`

/** the formula behind one row's net, written out with its inputs */
const formula = (r: JournalRow) =>
  r.status === "Open"
    ? `fees so far ${money(fees(r))} = 0.05% × ${money(r.notional, 0)} × 1 side, net when it closes`
    : `gross ${signed(r.pnl ?? 0)} − fees ${money(fees(r))} (0.05% × ${money(r.notional, 0)} × 2 sides)`

type SortKey = "date" | "asset" | "side" | "size" | "entry" | "net" | "status"
const SORT_VALUE: Record<SortKey, (r: JournalRow) => number | string> = {
  date: (r) => Date.parse(r.at),
  asset: (r) => r.asset,
  side: (r) => r.side,
  size: (r) => r.qty,
  entry: (r) => r.entry,
  /* an open trade has no net yet: it sorts below every closed one */
  net: (r) => (r.status === "Open" ? -Infinity : net(r)),
  status: (r) => r.status,
}

/**
 * Trade journal in the Ink register: a title and a range switcher, one sortable column
 * head, and rows that read date, asset, side, size, entry, net P&L and outcome. The
 * range keeps the trades opened within 7 or 30 days of the newest one. Pointing at a
 * row dims the rest and writes its net P&L formula under the table: gross minus 0.05%
 * of notional per side.
 */
export function TradeJournalTable({
  rows = DEFAULT_ROWS,
  title = "Trade journal",
  renderIcon,
  className,
}: {
  rows?: JournalRow[]
  title?: string
  /** draws an asset's mark (a company logo) before its name (2026-10-06); none left out */
  renderIcon?: (symbol: string, size: number) => ReactNode
  className?: string
}) {
  const reduced = useReducedMotion()
  const [root, W] = useWidth<HTMLDivElement>(640)
  const fold = W < FOLD_W
  const [range, setRange] = useState<Range>("All")
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 })
  const [hot, setHot] = useState<string | null>(null)
  /* rows rise in once on mount, 40ms apart and capped at eight; after that a row that a
     range brings in rises alone and the hover dim is quick */
  const [landed, setLanded] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLanded(true), reduced ? 0 : 8 * 40 + 320)
    return () => clearTimeout(t)
  }, [reduced])

  const newest = Math.max(...rows.map((r) => Date.parse(r.at)))
  const days = RANGES.find((r) => r.label === range)!.days
  const by = SORT_VALUE[sort.key]
  const shown = [...rows]
    .filter((r) => newest - Date.parse(r.at) <= days * DAY_MS)
    .sort((a, b) => {
      const x = by(a)
      const y = by(b)
      const c = typeof x === "string" ? x.localeCompare(String(y)) : x === y ? 0 : x < (y as number) ? -1 : 1
      /* ties fall back to the newest first */
      return c * sort.dir || Date.parse(b.at) - Date.parse(a.at)
    })
  /* the net of every trade on screen, each one gross minus its own fees */
  const total = shown.reduce((s, r) => s + net(r), 0)
  const count = `${shown.length} ${shown.length === 1 ? "trade" : "trades"}`
  const pointed = shown.find((r) => r.id === hot)
  /* the formula line keeps the last pointed row while it fades out, so it never blinks away */
  const lastPointed = useRef(pointed)
  if (pointed) lastPointed.current = pointed
  const said = pointed ?? lastPointed.current

  const head = (key: SortKey, label: string, right = false) => {
    const on = sort.key === key
    return (
      <span role="columnheader" aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={cn("flex", fold && key === "date" && "row-span-2 items-start")}>
        <button
          type="button"
          onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : -1 }))}
          aria-label={`Sort by ${label.toLowerCase()}`}
          className={cn(
            "flex w-full items-center gap-0.5 whitespace-nowrap rounded-[6px] text-[10.5px] outline-none transition-colors duration-200",
            right && "justify-end",
            on ? "text-foreground/90" : "text-foreground/45 hover:text-foreground/90 focus-visible:text-foreground/90",
          )}
        >
          {label}
          {on && <ChevronDown size={10} strokeWidth={1.8} aria-hidden className={cn("shrink-0 transition-transform duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", sort.dir !== -1 && "rotate-180")} />}
        </button>
      </span>
    )
  }

  return (
    <div ref={root} className={cn("w-full max-w-[640px] tabular-nums", className)}>
      <div className="flex items-center justify-between px-3 pb-3">
        <span className="text-[13px] font-medium text-foreground/90">{title}</span>
        <SegmentedControl options={RANGES.map((r) => r.label)} value={range} onChange={(v) => setRange(v as Range)} />
      </div>

      <div role="table" aria-label={`${title}, ${count}, net ${signed(total)} after fees`}>
        <div role="row" className={cn("border-b border-foreground/[0.04] px-3 pb-2", fold ? FOLD_GRID : "grid gap-3")} style={{ gridTemplateColumns: fold ? FOLD_COLS : COLS }}>
          {head("date", "Date")}
          {head("asset", "Asset")}
          {head("side", "Side")}
          {head("size", "Size", true)}
          {head("entry", "Entry", true)}
          {head("net", "Net P&L", true)}
          {head("status", "Status", true)}
        </div>

        <div role="rowgroup" className="relative" onPointerLeave={() => setHot(null)}>
          {/* a sort glides the rows to their new places; a row the range drops fades out */}
          <AnimatePresence initial={false} mode="popLayout">
          {shown.map((r, i) => {
            const open = r.status === "Open"
            const n = net(r)
            const dim = hot !== null && hot !== r.id
            return (
              <motion.div
                layout={reduced ? false : "position"}
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: dim ? 0.45 : 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.15, ease: EASE } }}
                transition={
                  reduced
                    ? { duration: 0.2 }
                    : landed
                      ? { duration: 0.2, ease: EASE, layout: { type: "spring", stiffness: 400, damping: 32 } }
                      : { duration: 0.3, ease: EASE, delay: Math.min(i, 7) * 0.04 }
                }
                role="row"
                tabIndex={0}
                onPointerEnter={() => setHot(r.id)}
                onFocus={() => setHot(r.id)}
                onBlur={() => setHot(null)}
                className={cn(
                  "items-center border-b border-foreground/[0.04] px-3 py-2.5 outline-none transition-[background-color] duration-200 hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.06]",
                  fold ? FOLD_GRID : "grid gap-3",
                )}
                key={r.id}
                style={{ gridTemplateColumns: fold ? FOLD_COLS : COLS }}
              >
                {fold ? (
                  <span role="cell" className="row-span-2 grid grid-rows-subgrid items-center whitespace-nowrap text-[11px] text-foreground/60">
                    <span>{dayAndTime(r.at)[0]}</span>
                    <span className="text-foreground/45">{dayAndTime(r.at)[1]}</span>
                  </span>
                ) : (
                  <span role="cell" className="whitespace-nowrap text-[11px] text-foreground/60">
                    {fmtDate(r.at)}
                  </span>
                )}
                <span role="cell" className="flex min-w-0 items-center gap-2 text-[12.5px] font-semibold text-foreground/90">
                  {renderIcon && <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center">{renderIcon(r.asset, 20)}</span>}
                  <span className="truncate">{r.asset}</span>
                </span>
                <span role="cell" className={cn("text-[11px] font-medium", fold && renderIcon && "pl-7")} style={{ color: r.side === "Long" ? GREEN : RED }}>
                  {r.side}
                </span>
                <span role="cell" className="text-right text-[12px] text-foreground/90">
                  {/* whole shares read as whole numbers; a fractional size keeps four places */}
                  {Number.isInteger(r.qty) ? r.qty.toLocaleString("en-US") : r.qty.toFixed(4)}
                </span>
                <span role="cell" className="text-right text-[12px] text-foreground/90">
                  {r.entry.toLocaleString("en-US")}
                </span>
                {/* net = gross − fees; fees = 0.05% of notional per side */}
                <span
                  role="cell"
                  className={cn("text-right text-[12px] font-medium", open && "text-foreground/45")}
                  style={{ color: open ? undefined : n < 0 ? RED : GREEN }}
                >
                  {open ? "–" : signed(n)}
                </span>
                {/* the outcome is a pass or a fail: win in green, loss in red, open stays muted */}
                <span
                  role="cell"
                  className={cn("text-right text-[11px]", open && "text-foreground/45")}
                  style={{ color: open ? undefined : r.status === "Win" ? GREEN : RED }}
                >
                  {r.status}
                </span>
              </motion.div>
            )
          })}
          </AnimatePresence>
        </div>
      </div>

      {/* the pointed row's formula only; two lines tall so a long one wraps and is never
          cut, and empty at rest (2026-10-02 audit). It swaps in place when the row changes */}
      <div role="status" className="h-[38px] px-3 pt-2 text-[10.5px] leading-[15px] text-foreground/60">
        {said ? (
          <motion.div aria-hidden={!pointed || undefined} initial={false} animate={{ opacity: pointed ? 1 : 0 }} transition={{ duration: pointed ? 0.15 : 0.12, ease: EASE }}>
            <motion.span
              key={said.id}
              className="block"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4, filter: "blur(2px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.15, ease: EASE }}
            >
              {said.status === "Open" ? (
                <>
                  <span className="font-medium text-foreground/90">open</span> {formula(said)}
                </>
              ) : (
                <>
                  <span className="font-medium text-foreground/90">net {signed(net(said))}</span> = {formula(said)}
                </>
              )}
            </motion.span>
          </motion.div>
        ) : (
          <span aria-hidden>&nbsp;</span>
        )}
      </div>
    </div>
  )
}
