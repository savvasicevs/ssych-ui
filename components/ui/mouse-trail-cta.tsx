// provenance: original
"use client"

import { useEffect, useRef } from "react"
import { useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"
import { BUTTON_PRIMARY } from "@/components/ui/control-classes"

/* 2026-10-02 audit: the button was an outlined 60px-corner pill that wiped a fill up on hover
   and glowed blue (a border colour, an accent box-shadow glow and an inset accent ring at
   once). It is now the library's one primary, the accent (BUTTON_PRIMARY at h-12 px-6, 14px
   medium, fully round) with one elevation: the charge the particles bring only brightens a
   1px top highlight in the accent, so the ring and the glow are gone. The particles are ink
   (the foreground, read from the stage) instead of blue and white, so the accent stays a
   small part of the field.
   2026-10-02 round 2: the default label is "Open an account", the step a broker or exchange
   asks for, instead of a generic SaaS free trial. */

type Particle = { x: number; y: number; vx: number; vy: number; born: number; size: number }

const LIFE_MS = 600
const GRAVITY_R = 140
const SPAWN_GAP_MS = 28

/**
 * A CTA stage where the cursor leaves a restrained particle trail (1–2px
 * ink dots with a soft halo, 0.6s decay). Near the button the dots gravitate
 * toward it and brighten its top highlight — signal language, no glitter.
 * Honors reduced motion by rendering a static pill.
 */
export function MouseTrailCta({
  label = "Open an account",
  href = "#",
  className,
  onClick,
}: {
  label?: string
  href?: string
  className?: string
  onClick?: () => void
}) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pillRef = useRef<HTMLAnchorElement | null>(null)
  const reduced = useReducedMotion() ?? false

  useEffect(() => {
    if (reduced) return
    const root = rootRef.current
    const canvas = canvasRef.current
    const pill = pillRef.current
    if (!root || !canvas || !pill) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let raf = 0
    let running = false
    let onScreen = true
    let lastSpawn = 0
    let charge = 0 // 0..1 — particles arriving at the pill feed this
    let last = 0
    const particles: Particle[] = []
    /* the ink: the stage's own text colour (text-foreground), read when a run starts so a
       theme change between runs is picked up; canvas takes any CSS colour, alpha goes on globalAlpha */
    let ink = getComputedStyle(root).color

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      const r = root.getBoundingClientRect()
      const w = Math.max(1, Math.round(r.width * dpr))
      const h = Math.max(1, Math.round(r.height * dpr))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
    }
    resize()
    /* 2026-11-14: visitors' sessions logged a burst of "ResizeObserver loop completed with
       undelivered notifications" here, because the canvas was resized inside the observer
       callback itself. The resize now waits for the next frame, outside the observer's pass. */
    let resizeRaf = 0
    const ro = new ResizeObserver(() => {
      if (resizeRaf) return
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0
        resize()
      })
    })
    ro.observe(root)

    const pillCenter = () => {
      const rr = root.getBoundingClientRect()
      const pr = pill.getBoundingClientRect()
      return { x: pr.left - rr.left + pr.width / 2, y: pr.top - rr.top + pr.height / 2, rx: pr.width / 2 }
    }

    /* the charge brightens the button's 1px top highlight, in the accent, up to 70% */
    const applyCharge = () => {
      const t = charge
      pill.style.boxShadow =
        t > 0.02 ? `inset 0 1px 0 0 color-mix(in srgb, var(--chart-1, #fe821e) ${Math.round(70 * t)}%, transparent)` : ""
    }

    const tick = (now: number) => {
      raf = 0
      /* the physics is tuned per 60Hz frame; k scales each step to the real frame time so a
         120Hz screen runs the trail at the same pace, not twice as fast */
      const k = last ? Math.min(3, (now - last) / (1000 / 60)) : 1
      last = now
      const w = canvas.width / dpr
      const h = canvas.height / dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = ink

      const c = pillCenter()
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        const age = (now - p.born) / LIFE_MS
        if (age >= 1) {
          particles.splice(i, 1)
          continue
        }
        const dx = c.x - p.x
        const dy = c.y - p.y
        const d = Math.hypot(dx, dy)
        if (d < GRAVITY_R && d > 1) {
          const pull = (1 - d / GRAVITY_R) * 0.9 * k
          p.vx += (dx / d) * pull
          p.vy += (dy / d) * pull
        }
        if (d < c.rx + 10) {
          charge = Math.min(1, charge + 0.08)
          particles.splice(i, 1)
          continue
        }
        const drag = 0.92 ** k
        p.vx *= drag
        p.vy *= drag
        p.x += p.vx * k
        p.y += p.vy * k
        const fade = 1 - age
        // a soft halo + a crisp core, both ink
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2)
        ctx.globalAlpha = 0.12 * fade
        ctx.fill()
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * 0.75, 0, Math.PI * 2)
        ctx.globalAlpha = 0.85 * fade
        ctx.fill()
      }
      ctx.globalAlpha = 1

      charge = Math.max(0, charge - 0.012 * k)
      applyCharge()

      if (onScreen && (particles.length > 0 || charge > 0.01)) raf = requestAnimationFrame(tick)
      else running = false
    }

    const ensureLoop = () => {
      if (!running && onScreen) {
        running = true
        last = 0
        ink = getComputedStyle(root).color
        raf = requestAnimationFrame(tick)
      }
    }

    const onMove = (e: PointerEvent) => {
      const now = performance.now()
      if (now - lastSpawn < SPAWN_GAP_MS) return
      lastSpawn = now
      const r = root.getBoundingClientRect()
      particles.push({
        x: e.clientX - r.left + (Math.random() - 0.5) * 6,
        y: e.clientY - r.top + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        born: now,
        size: Math.random() < 0.5 ? 1 : 2,
      })
      if (particles.length > 80) particles.shift()
      ensureLoop()
    }

    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      if (!onScreen && raf) {
        cancelAnimationFrame(raf)
        raf = 0
        running = false
      } else if (onScreen) ensureLoop()
    })
    io.observe(root)
    root.addEventListener("pointermove", onMove)

    return () => {
      root.removeEventListener("pointermove", onMove)
      io.disconnect()
      ro.disconnect()
      if (resizeRaf) cancelAnimationFrame(resizeRaf)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [reduced])

  return (
    <div
      ref={rootRef}
      className={cn("relative flex items-center justify-center overflow-hidden text-foreground", className)}
    >
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
      <a ref={pillRef} href={href} onClick={onClick} className={cn(BUTTON_PRIMARY, "relative z-10 w-auto px-6")}>
        {label}
      </a>
    </div>
  )
}
