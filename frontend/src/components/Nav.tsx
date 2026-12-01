import { ArrowUpRight, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { links } from '../config'
import { Wordmark } from './Logo'

const items = [
  { label: 'How it works', href: links.howItWorks, id: 'how-it-works' },
  { label: 'Report', href: '/#report', id: 'report' },
  { label: 'Checks', href: '/#checks', id: 'checks' },
  { label: 'FAQ', href: links.faq, id: 'faq' },
]

export function Nav() {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    const sections = items.map((i) => document.getElementById(i.id)).filter(Boolean) as HTMLElement[]
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-45% 0px -50% 0px' },
    )
    sections.forEach((s) => io.observe(s))
    return () => { window.removeEventListener('scroll', onScroll); io.disconnect() }
  }, [])

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <nav className="container nav" aria-label="Main">
        <Link to="/" className="nav-brand" aria-label="Oryn home"><Wordmark /></Link>
        <ul className="nav-pill">
          {items.map((i) => (
            <li key={i.id}>
              <a href={i.href} className={active === i.id ? 'is-active' : ''} aria-current={active === i.id ? 'true' : undefined}>{i.label}</a>
            </li>
          ))}
        </ul>
        <div className="nav-end">
          <a className="nav-link-quiet" href={links.sdk} target="_blank" rel="noreferrer">
            OpenMinion <ArrowUpRight size={14} aria-hidden="true" />
          </a>
          <Link to={links.app} className="btn btn-ghost nav-cta">Open app</Link>
          <button className="nav-menu btn btn-ghost" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen((v) => !v)}>
            Menu {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </nav>
      <div id="mobile-menu" className={`mobile-menu ${open ? 'is-open' : ''}`} hidden={!open}>
        <ul>
          {items.map((i, n) => (
            <li key={i.id} style={{ transitionDelay: `${60 + n * 40}ms` }}>
              <a href={i.href} onClick={() => setOpen(false)}>{i.label}</a>
            </li>
          ))}
          <li style={{ transitionDelay: '220ms' }}>
            <Link to={links.app} className="btn btn-mint" onClick={() => setOpen(false)}>Open app</Link>
          </li>
        </ul>
      </div>
    </header>
  )
}
