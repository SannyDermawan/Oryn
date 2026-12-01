import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/** True once the element has entered the viewport (reference: scroll-triggered fades). */
export function useInView<T extends Element>(options: IntersectionObserverInit = { rootMargin: '0px 0px -12% 0px' }) {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (!('IntersectionObserver' in window)) { setSeen(true); return }
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setSeen(true); io.disconnect() } }, options)
    io.observe(el)
    return () => io.disconnect()
  }, [seen]) // eslint-disable-line react-hooks/exhaustive-deps
  return [ref, seen] as const
}

export function Reveal({ children, delay = 0, as: Tag = 'div', className = '' }: { children: ReactNode; delay?: number; as?: 'div' | 'section' | 'li'; className?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>()
  return (
    <Tag ref={ref as never} className={`reveal ${seen ? 'is-in' : ''} ${className}`} style={{ '--delay': `${delay}ms` } as CSSProperties}>
      {children}
    </Tag>
  )
}

/** Three meteors with the reference's staggered cycle lengths plus a static star field. */
export function Meteors() {
  const stars = [
    [8, 22], [17, 64], [24, 12], [31, 48], [38, 80], [47, 30], [52, 7], [58, 58], [66, 18], [71, 72], [79, 40], [86, 10], [92, 62], [13, 88], [63, 90],
  ]
  return (
    <div className="sky" aria-hidden="true">
      {stars.map(([x, y], i) => (
        <span key={i} className="star" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${(i * 0.7) % 5}s` }} />
      ))}
      <span className="meteor" style={{ top: '-4%', left: '22%', animationDuration: '10.85s' }} />
      <span className="meteor" style={{ top: '-6%', left: '64%', animationDuration: '12.15s', animationDelay: '2.4s' }} />
      <span className="meteor" style={{ top: '-2%', left: '92%', animationDuration: '13.55s', animationDelay: '5.1s' }} />
    </div>
  )
}

/** Card whose border and surface light up around the pointer (reference: --mouse-x/--mouse-y). */
export function Spotlight({ children, className = '', as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'article' | 'li' }) {
  const ref = useRef<HTMLDivElement>(null)
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mouse-x', `${e.clientX - r.left}px`)
    el.style.setProperty('--mouse-y', `${e.clientY - r.top}px`)
  }
  return (
    <Tag ref={ref as never} className={`spot ${className}`} onPointerMove={onMove}>
      <div className="spot-inner">{children}</div>
    </Tag>
  )
}

export function Marquee({ children, label, slow = false }: { children: ReactNode; label: string; slow?: boolean }) {
  return (
    <div className={`marquee ${slow ? 'is-slow' : ''}`} role="region" aria-label={label}>
      <ul className="marquee-track">{children}</ul>
      <ul className="marquee-track" aria-hidden="true">{children}</ul>
    </div>
  )
}
