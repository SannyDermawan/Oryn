import { Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ext, links } from '../config'
import { Wordmark } from './Logo'

const items = [
  { label: 'How it works', href: links.howItWorks },
  { label: 'Proof', href: links.proof },
  { label: 'FAQ', href: links.faq },
  { label: 'GitHub', href: links.repo },
]

export function Nav() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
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
        <div className="nav-end">
          <ul className="nav-links">
            {items.map((i) => <li key={i.href}><a className="nav-link" href={i.href} {...ext(i.href)}>{i.label}</a></li>)}
          </ul>
          <Link to={links.app} className="btn btn-primary btn-sm nav-cta">Open app</Link>
          <button className="btn btn-secondary btn-sm nav-menu" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen((v) => !v)}>
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />} Menu
          </button>
        </div>
      </nav>
      <div id="mobile-menu" className={`mobile-menu ${open ? 'is-open' : ''}`} hidden={!open}>
        <ul>
          {items.map((i) => <li key={i.href}><a className="menu-link" href={i.href} {...ext(i.href)} onClick={() => setOpen(false)}>{i.label}</a></li>)}
          <li><Link to={links.app} className="btn btn-primary" onClick={() => setOpen(false)}>Open app</Link></li>
        </ul>
      </div>
    </header>
  )
}
