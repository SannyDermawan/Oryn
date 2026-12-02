import { ArrowRight, Menu, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { ext, links } from '../config'
import { Wordmark } from './Logo'

const items = [
  { label: 'How it works', href: links.howItWorks },
  { label: 'Proof', href: links.proof },
  { label: 'FAQ', href: links.faq },
  { label: 'GitHub', href: links.repo },
]
const SECTIONS = ['how-it-works', 'proof', 'faq']
const OFFSET = 112 // where a section title lands below the floating bar

/** Viewport y of a section's title: its top plus its top padding. Measured on the section,
 *  so a title still mid-reveal (shifted by its entrance) does not throw the jump off. */
const titleTop = (id: string) => {
  const el = document.getElementById(id)
  if (!el) return null
  return el.getBoundingClientRect().top + parseFloat(getComputedStyle(el).paddingTop)
}

export function Nav() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  const [active, setActive] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null)

  useEffect(() => {
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        setScrolled(window.scrollY > 8)
        // The section whose title has passed a line just under the bar is the one being read.
        const line = OFFSET + window.innerHeight * 0.25
        let current: string | null = null
        for (const id of SECTIONS) {
          const y = titleTop(id)
          if (y !== null && y <= line) current = id
        }
        const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
        setActive(end ? 'faq' : current)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [])

  // Slide one pill under the active link instead of restyling links one by one.
  useLayoutEffect(() => {
    const list = listRef.current
    const link = active ? list?.querySelector<HTMLElement>(`a[href$="#${active}"]`) : null
    if (!list || !link) { setPill(null); return }
    setPill({ x: link.offsetLeft, w: link.offsetWidth })
  }, [active, scrolled])

  const jump = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    const id = href.split('#')[1]
    const top = id && SECTIONS.includes(id) ? titleTop(id) : null
    if (top === null || window.location.pathname !== '/') return
    e.preventDefault()
    setOpen(false)
    const y = top + window.scrollY - OFFSET
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'auto' })
    history.replaceState(null, '', `#${id}`)
  }

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <nav className="nav" aria-label="Main">
        <Link to="/" className="nav-brand" aria-label="Oryn home"><Wordmark /></Link>
        <ul className="nav-links" ref={listRef}>
          <li className={`nav-pill ${pill ? 'is-on' : ''}`} aria-hidden="true" style={pill ? { transform: `translateX(${pill.x}px)`, width: pill.w } : undefined} />
          {items.map((i) => {
            const on = active !== null && i.href.endsWith(`#${active}`)
            return (
              <li key={i.href}>
                <a className={`nav-link ${on ? 'is-active' : ''}`} href={i.href} aria-current={on ? 'location' : undefined} onClick={(e) => jump(e, i.href)} {...ext(i.href)}>{i.label}</a>
              </li>
            )
          })}
        </ul>
        <div className="nav-end">
          <Link to={links.app} className="nav-cta">
            Open app
            <span className="nav-cta-ico" aria-hidden="true"><ArrowRight /></span>
          </Link>
          <button className="btn btn-secondary btn-sm nav-menu" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen((v) => !v)}>
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />} Menu
          </button>
        </div>
      </nav>
      <div id="mobile-menu" className={`mobile-menu ${open ? 'is-open' : ''}`} hidden={!open}>
        <ul>
          {items.map((i) => <li key={i.href}><a className="menu-link" href={i.href} {...ext(i.href)} onClick={(e) => { setOpen(false); jump(e, i.href) }}>{i.label}</a></li>)}
          <li><Link to={links.app} className="btn btn-primary" onClick={() => setOpen(false)}>Open app</Link></li>
        </ul>
      </div>
    </header>
  )
}
