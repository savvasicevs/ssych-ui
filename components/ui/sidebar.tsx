// provenance: original
// the GitHub mark it draws belongs to its owner
"use client"

import { useEffect, useId, useState, type ComponentType } from "react"
import { motion, AnimatePresence, useReducedMotion } from "motion/react"
import { ChevronDown, PanelLeft, Menu, X } from "lucide-react"
import { cn } from "@/lib/utils"

/* Sidebar, rebuilt through the ssych-component skill (2026-09-29).
   What changed against the version before it (in git history), and why:
   · the panel's corner is 8px, not 16px, on the desktop rail and on the mobile frame
   · the icon controls (collapse, expand, close, menu, socials) are fully round, not 6 and 8px
   Only the corners. The section rows keep their 8px, the mark in the collapsed rail its 6px,
   and every size, ink and line value is the original's.
   Motion pass (2026-09-30): sections open through grid rows 0fr to 1fr in 250ms with the
   chevron turning alongside (no height animation); the active rail slides between links;
   the rail and the panel swap with a cross-fade instead of animating width; the drawer
   slides 12px with a 2px blur, 250ms in and 150ms out; icon buttons press to 0.97. */

const SMOOTH = [0.22, 1, 0.36, 1] as const
const EASE = [0.16, 1, 0.3, 1] as const
const PRESS = "transition-[color,background-color,transform,translate,scale,rotate] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100"

type IconCmp = ComponentType<{ className?: string }>

export type SidebarItem = {
  label: string
  /** when set, the item renders as a real link and "active" follows the page's
   *  activeLabel prop instead of internal state — dashboard navigation rather
   *  than demo state */
  href?: string
}
export type SidebarSection = { label: string; icon: IconCmp; items: SidebarItem[] }

// Brand marks are inlined — lucide dropped brand logos, and a registry component
// should carry its own glyphs rather than pull a second icon package.
const GithubIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M12 2C6.48 2 2 6.48 2 12c0 4.42 2.87 8.17 6.84 9.5.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 22 12c0-5.52-4.48-10-10-10Z" />
  </svg>
)
const XIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.82l4.71 6.23 5.46-6.23Zm-1.16 17.52h1.83L7.01 4.13H5.04l12.04 15.64Z" />
  </svg>
)
const LinkedinIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05a3.74 3.74 0 0 1 3.37-1.85c3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13Zm1.78 13.02H3.55V9h3.57v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0Z" />
  </svg>
)

const SOCIALS: { Icon: IconCmp; href: string; label: string }[] = [
  { Icon: GithubIcon, href: "https://github.com/savvasicevs", label: "GitHub" },
  { Icon: XIcon, href: "https://x.com/savvasicevs", label: "X" },
  { Icon: LinkedinIcon, href: "https://www.linkedin.com/in/savvasicevsdesign/", label: "LinkedIn" },
]

/** Reactive matchMedia — drives the mobile hamburger/drawer mode. */
function useIsMobile(query = "(max-width: 767px)") {
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    if (typeof window === "undefined") return
    const mq = window.matchMedia(query)
    const on = () => setMobile(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [query])
  return mobile
}

/** Accordion section: icon'd header (toggles) + indented links with an active rail. */
function NavSection({
  section,
  active,
  onSelect,
  railId,
}: {
  section: SidebarSection
  active: string
  onSelect: (label: string) => void
  /** shared layoutId, so the active rail slides from link to link */
  railId: string
}) {
  const [open, setOpen] = useState(true)
  const reduced = useReducedMotion()
  const Icon = section.icon
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="group/sec flex w-full items-center gap-2.5 rounded-[13.5px] px-2 py-2 text-left transition-[background-color,scale] duration-150 ease-out hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.03] active:scale-[0.98] motion-reduce:active:scale-100"
      >
        <Icon className="h-[18px] w-[18px] shrink-0 text-foreground/55 transition-colors duration-150 group-hover/sec:text-foreground/80 group-focus-visible/sec:text-foreground/80" />
        <span className="flex-1 text-[13px] font-medium tracking-tight text-foreground/85">{section.label}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-foreground/35 transition-transform duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            open ? "rotate-0" : "-rotate-90",
          )}
        />
      </button>
      {/* grid rows 0fr to 1fr: the body grows without measuring or animating height; the
          links stay mounted, so closed they are inert and hidden from a screen reader */}
      <div
        className="grid transition-[grid-template-rows] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
        inert={!open}
        aria-hidden={!open}
      >
        <div
          className="min-h-0 overflow-hidden transition-[opacity,filter] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-[opacity]"
          style={{ opacity: open ? 1 : 0, filter: open || reduced ? "none" : "blur(2px)" }}
        >
            <ul className="ml-[15px] mt-0.5 border-l border-foreground/[0.07] pb-1">
              {section.items.map((it) => {
                const on = it.label === active
                // the active rail: one element that slides between links in 250ms
                const rail = on ? (
                  <motion.span
                    aria-hidden
                    layoutId={reduced ? undefined : railId}
                    transition={{ duration: 0.25, ease: SMOOTH }}
                    className="absolute bottom-1.5 left-[-1px] top-1.5 w-[2px] rounded-[1px] bg-foreground"
                  />
                ) : null
                return (
                  <li key={it.label}>
                    {it.href ? (
                      <a
                        href={it.href}
                        aria-current={on ? "page" : undefined}
                        onClick={() => onSelect(it.label)}
                        className={cn(
                          "relative block w-full py-1.5 pl-5 text-left text-[13px] transition-colors duration-150",
                          on ? "text-foreground" : "text-foreground/50 hover:text-foreground/80 focus-visible:text-foreground/80"
                        )}
                      >
                        {rail}
                        {it.label}
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelect(it.label)}
                        className={cn(
                          "relative block w-full py-1.5 pl-5 text-left text-[13px] transition-colors duration-150",
                          on ? "text-foreground" : "text-foreground/50 hover:text-foreground/80 focus-visible:text-foreground/80"
                        )}
                      >
                        {rail}
                        {it.label}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
        </div>
      </div>
    </div>
  )
}

/**
 * Collapsible accordion sidebar — the chrome of the ssych ui library itself:
 * wordmark + collapse toggle, icon'd accordion sections, indented links with an
 * active rail, and socials in the footer.
 *
 * Responsive: on desktop it collapses to a slim icon rail (264 ↔ 68); on mobile
 * (< md) it becomes a hamburger button that opens the nav as a slide-in drawer.
 */
export function Sidebar({ sections, activeLabel }: { sections: SidebarSection[]; activeLabel?: string }) {
  const isMobile = useIsMobile()
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [active, setActive] = useState(activeLabel ?? sections[0]?.items[0]?.label ?? "")
  const reduced = useReducedMotion()
  const railId = `${useId().replace(/:/g, "")}-rail`
  useEffect(() => {
    if (activeLabel) setActive(activeLabel)
  }, [activeLabel])

  const select = (label: string, close: boolean) => {
    setActive(label)
    if (close) setDrawerOpen(false)
  }

  // The full expanded panel — shared by the desktop sidebar and the mobile drawer.
  const panel = (onClose?: () => void) => (
    <div className="flex h-full w-[264px] flex-col px-4 py-5">
      <div className="flex items-center justify-between gap-2">
        <img src="/assets/wordmark.svg" alt="ssych" className="h-[24px] w-auto select-none invert dark:invert-0" draggable={false} />
        <button
          type="button"
          onClick={onClose ?? (() => setCollapsed(true))}
          aria-label={onClose ? "Close navigation" : "Collapse sidebar"}
          className={cn("flex h-7 w-7 items-center justify-center rounded-full text-foreground/40 hover:bg-foreground/[0.05] hover:text-foreground/80 focus-visible:bg-foreground/[0.05] focus-visible:text-foreground/80", PRESS)}
        >
          {onClose ? <X className="h-[18px] w-[18px]" /> : <PanelLeft className="h-[18px] w-[18px]" />}
        </button>
      </div>

      <nav className="mt-6 flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden">
        {sections.map((s) => (
          <NavSection key={s.label} section={s} active={active} railId={railId} onSelect={(l) => select(l, !!onClose)} />
        ))}
      </nav>

      <div className="mt-4 flex items-center gap-1 border-t border-foreground/[0.05] pt-4">
        {SOCIALS.map(({ Icon, href, label }) => (
          <a
            key={label}
            href={href}
            target="_blank"
            rel="noreferrer"
            aria-label={label}
            className={cn("flex h-8 w-8 items-center justify-center rounded-full text-foreground/40 hover:bg-foreground/[0.05] hover:text-foreground focus-visible:bg-foreground/[0.05] focus-visible:text-foreground", PRESS)}
          >
            <Icon className="h-[18px] w-[18px]" />
          </a>
        ))}
      </div>
    </div>
  )

  // Mobile: a hamburger button that reveals the nav as a slide-in drawer.
  if (isMobile) {
    return (
      <div className="relative flex h-[560px] w-full flex-col overflow-hidden rounded-[6px] border border-foreground/[0.06] bg-[var(--surface-soft)]">
        <div className="flex items-center gap-3 border-b border-foreground/[0.05] px-3 py-3">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            className={cn("flex h-9 w-9 items-center justify-center rounded-full border border-foreground/[0.08] text-foreground/70 hover:bg-foreground/[0.05] hover:text-foreground focus-visible:bg-foreground/[0.05] focus-visible:text-foreground", PRESS)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <img src="/assets/wordmark.svg" alt="ssych" className="h-[18px] w-auto select-none invert dark:invert-0" draggable={false} />
        </div>

        <div className="flex flex-1 items-center justify-center px-6 text-center text-[13px] text-foreground/30">
          Tap the menu to open navigation
        </div>

        <AnimatePresence>
          {drawerOpen && (
            <>
              <motion.div
                key="backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.25, ease: EASE } }}
                exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE } }}
                onClick={() => setDrawerOpen(false)}
                /* blur: the page content the drawer slid over — it stays legible enough
                   to keep your place, but far enough back to read as dismissed. */
                className="absolute inset-0 z-40 bg-background/60 backdrop-blur-sm"
              />
              <motion.aside
                key="drawer"
                initial={reduced ? { opacity: 0 } : { opacity: 0, x: -12, filter: "blur(2px)" }}
                animate={{ opacity: 1, x: 0, filter: "blur(0px)", transition: { duration: 0.25, ease: EASE } }}
                exit={
                  reduced
                    ? { opacity: 0, transition: { duration: 0.15 } }
                    : { opacity: 0, x: -8, filter: "blur(2px)", transition: { duration: 0.15, ease: EASE } }
                }
                className="absolute inset-y-0 left-0 z-50 border-r border-foreground/[0.06] bg-[var(--surface-soft)]"
              >
                {panel(() => setDrawerOpen(false))}
              </motion.aside>
            </>
          )}
        </AnimatePresence>
      </div>
    )
  }

  // Desktop: collapsible accordion sidebar (264 ↔ 68).
  return (
    <aside
      style={{ width: collapsed ? 68 : 264 }}
      className="h-[560px] shrink-0 overflow-hidden rounded-[6px] border border-foreground/[0.06] bg-[var(--surface-soft)]"
    >
      {/* the width snaps and the content cross-fades in over 250ms (no width animation) */}
      <motion.div
        key={collapsed ? "rail" : "panel"}
        className="h-full"
        initial={reduced ? { opacity: 0 } : { opacity: 0, x: -8, filter: "blur(2px)" }}
        animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.25, ease: SMOOTH }}
      >
      {collapsed ? (
        <div className="flex h-full w-[68px] flex-col items-center px-3 py-5">
          <div className="h-6 w-6 rounded-[4.5px] bg-gradient-to-br from-[#ff934a] to-[#d26600]" />
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            className={cn("mt-5 flex h-8 w-8 items-center justify-center rounded-full text-foreground/50 hover:bg-foreground/[0.05] hover:text-foreground focus-visible:bg-foreground/[0.05] focus-visible:text-foreground", PRESS)}
          >
            <PanelLeft className="h-[18px] w-[18px]" />
          </button>
          <div className="mt-4 flex flex-col gap-1.5">
            {sections.map((s) => {
              const Icon = s.icon
              return (
                <span key={s.label} className="flex h-8 w-8 items-center justify-center text-foreground/50">
                  <Icon className="h-[18px] w-[18px]" />
                </span>
              )
            })}
          </div>
        </div>
      ) : (
        panel()
      )}
      </motion.div>
    </aside>
  )
}
