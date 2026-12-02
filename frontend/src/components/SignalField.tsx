import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from './motion'

const PATHS = ['/42/completed', '/7/status', '/3/price', '/9/email', '/12/active', '/5/total', '/18/role', '/2/currency']
const SWEEP = 7200 // ms for the beam to cross the field once

type Flag = { x: number; y: number; label: string; hit: number }

/** Background for the hero and the closing call to action: a dot matrix of "items" that a scan
 *  beam sweeps like a test run. Most dots pass; a few turn coral and show the JSON Pointer that
 *  broke. Dots near the pointer brighten. Pauses off screen; static under reduced motion. */
export function SignalField({ gap = 24, strength = 1, labels = true }: { gap?: number; strength?: number; labels?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduced = usePrefersReducedMotion()

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let w = 0, h = 0, cols = 0, rows = 0, raf = 0, visible = true, sweep = -1
    let seeds = new Float32Array(0)
    let flags: Flag[] = []
    const mouse = { x: -1e4, y: -1e4 }

    const resize = () => {
      const r = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = r.width; h = r.height
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cols = Math.ceil(w / gap) + 1; rows = Math.ceil(h / gap) + 1
      seeds = Float32Array.from({ length: cols * rows }, () => Math.random())
      sweep = -1
    }

    // Each sweep plants a few regressions away from the centred copy.
    const plant = (now: number) => {
      const n = w < 700 ? 2 : 5
      const names = [...PATHS].sort(() => Math.random() - 0.5)
      const keepOut = (x: number, y: number) => (w < 700 || Math.abs(x - w / 2) < Math.min(600, w * 0.34)) && y > h * 0.1 && y < h * 0.9
      const fresh: Flag[] = []
      for (let i = 0, tries = 0; fresh.length < n && tries < 80; tries++) {
        const x = Math.round((gap / 2 + Math.random() * (w - 160)) / gap) * gap + gap / 2
        const y = Math.round((h * (0.1 + Math.random() * 0.78)) / gap) * gap
        if (keepOut(x, y) || fresh.some((f) => Math.abs(f.y - y) < gap * 3 && Math.abs(f.x - x) < 200)) continue
        fresh.push({ x, y, label: names[i++ % names.length], hit: -1 })
      }
      // Labels from the previous sweep finish fading instead of vanishing.
      flags = flags.filter((f) => f.hit >= 0 && now - f.hit < 3500).concat(fresh)
    }

    const frame = (now: number) => {
      ctx.clearRect(0, 0, w, h)
      const cycle = Math.floor(now / SWEEP)
      if (cycle !== sweep) { sweep = cycle; plant(now) }
      const beamY = reduced ? -1e4 : ((now % SWEEP) / SWEEP) * (h + 240) - 120
      const cx = w / 2, cy = h * 0.46

      for (let r = 0; r < rows; r++) {
        const y = r * gap
        const dy = y - beamY
        // Bright leading edge, long soft tail above it (the rows already checked).
        const beam = dy > 0 ? Math.exp(-(dy * dy) / 700) : Math.exp(dy / 90) * 0.55
        const fadeBottom = Math.min(1, (h - y) / 140)
        for (let c = 0; c < cols; c++) {
          const x = c * gap + gap / 2
          const s = seeds[r * cols + c]
          const nx = (x - cx) / (w * 0.5), ny = (y - cy) / (h * 0.55)
          const mask = Math.min(1, 0.18 + (nx * nx + ny * ny) * 0.9) * fadeBottom
          if (mask <= 0) continue
          const dx = x - mouse.x, dm = y - mouse.y
          const spot = Math.exp(-(dx * dx + dm * dm) / 22000)
          const twinkle = reduced ? 0 : Math.sin(now * 0.0011 * (0.4 + s) + s * 40) * 0.05
          const base = (0.15 + s * 0.1 + twinkle + spot * 0.5) * mask
          ctx.globalAlpha = Math.max(0, base)
          ctx.fillStyle = '#f2f6f5'
          ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6)
          const lit = beam * strength * mask
          if (lit > 0.03) {
            ctx.globalAlpha = Math.min(1, lit * 0.9)
            ctx.fillStyle = '#76e8c0'
            const size = 1.5 + lit * 1.3
            ctx.fillRect(x - size / 2, y - size / 2, size, size)
          }
        }
      }

      // The beam itself: a hairline with a soft wash over the rows it has just checked.
      if (!reduced && beamY > -40 && beamY < h + 40) {
        const line = ctx.createLinearGradient(0, 0, w, 0)
        line.addColorStop(0, 'rgba(118,232,192,0)')
        line.addColorStop(0.22, `rgba(118,232,192,${0.5 * strength})`)
        line.addColorStop(0.5, `rgba(118,232,192,${0.1 * strength})`)
        line.addColorStop(0.78, `rgba(118,232,192,${0.5 * strength})`)
        line.addColorStop(1, 'rgba(118,232,192,0)')
        ctx.globalAlpha = 1
        ctx.fillStyle = line
        ctx.fillRect(0, beamY, w, 1)
        const wash = ctx.createLinearGradient(0, beamY - 120, 0, beamY)
        wash.addColorStop(0, 'rgba(118,232,192,0)')
        wash.addColorStop(1, `rgba(118,232,192,${0.05 * strength})`)
        ctx.fillStyle = wash
        ctx.fillRect(0, beamY - 120, w, 120)
      }

      for (const f of flags) {
        if (f.hit < 0 && beamY >= f.y) f.hit = now
        const age = reduced ? 600 : f.hit < 0 ? -1 : now - f.hit
        if (age < 0) continue
        const life = Math.max(0, 1 - Math.max(0, age - 2600) / 900)
        if (life <= 0) continue
        const pop = Math.min(1, age / 260)
        ctx.globalAlpha = life * 0.95
        ctx.fillStyle = '#ff9b97'
        ctx.fillRect(f.x - 2, f.y - 2, 4, 4)
        ctx.strokeStyle = '#ff9b97'
        ctx.lineWidth = 1
        ctx.globalAlpha = life * (1 - pop) * 0.9
        ctx.beginPath(); ctx.arc(f.x, f.y, 4 + pop * 14, 0, Math.PI * 2); ctx.stroke()
        if (labels && w >= 700) {
          ctx.globalAlpha = life * Math.min(1, age / 400) * 0.9
          ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace'
          ctx.fillStyle = '#ff9b97'
          ctx.fillText(f.label, f.x + 10, f.y + 4)
        }
      }
      ctx.globalAlpha = 1
      if (!reduced && visible) raf = requestAnimationFrame(frame)
    }

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top
      if (reduced) frame(SWEEP * 0.6)
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      cancelAnimationFrame(raf)
      if (visible) raf = requestAnimationFrame(frame)
    })
    const ro = new ResizeObserver(() => { resize(); if (reduced) frame(SWEEP * 0.6) })

    resize()
    ro.observe(canvas)
    io.observe(canvas)
    window.addEventListener('pointermove', onMove, { passive: true })
    if (reduced) frame(SWEEP * 0.6)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect(); ro.disconnect()
      window.removeEventListener('pointermove', onMove)
    }
  }, [gap, strength, labels, reduced])

  return <canvas ref={ref} className="signal-field" aria-hidden="true" />
}
