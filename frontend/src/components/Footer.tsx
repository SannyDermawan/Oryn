import { ArrowUpRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { links } from '../config'
import { api } from '../lib/api'
import { Wordmark } from './Logo'

/** The closing panel is both the final call to action and the footer the PRD asks for. */
export function Footer() {
  const [health, setHealth] = useState<'checking' | 'ok' | 'down'>('checking')
  useEffect(() => {
    api.health().then(() => setHealth('ok')).catch(() => setHealth('down'))
  }, [])
  const external = (href: string) => (href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})

  return (
    <footer className="footer" aria-labelledby="footer-h">
      <div className="container">
        <div className="closing">
          <div className="closing-brand">
            <Wordmark />
            <p>API behavior checks, powered by OpenMinion</p>
          </div>
          <h2 id="footer-h" className="closing-title">Check Task #42 yourself</h2>
          <p className="closing-sub">Two real responses from the demo endpoint, one sentence, one verdict. No sign-up.</p>
          <div className="closing-actions">
            <Link to={links.tryExample} className="btn btn-primary">Try live example</Link>
            <Link to={links.paste} className="btn btn-secondary">Use my responses</Link>
          </div>
        </div>

        <nav className="footer-links" aria-label="Footer">
          <a className="footer-link" href={links.howItWorks}>How it works</a>
          <a className="footer-link" href={links.faq}>FAQ</a>
          <Link className="footer-link" to={links.app}>Open app</Link>
          <a className="footer-link" href={links.repo} {...external(links.repo)}>Repository and README</a>
          <a className="footer-link" href={links.sdk} {...external(links.sdk)}>OpenMinion SDK <ArrowUpRight aria-hidden="true" /></a>
          <a className="footer-link" href={links.hackathon} {...external(links.hackathon)}>Cortensor Hackathon #5 <ArrowUpRight aria-hidden="true" /></a>
        </nav>

        <div className="footer-base">
          <span>© {new Date().getFullYear()} Oryn</span>
          <span className={`status status-${health}`} role="status">
            <i aria-hidden="true" />
            {health === 'ok' ? 'Demo endpoint online' : health === 'down' ? 'Server unreachable' : 'Checking the server'}
          </span>
        </div>
      </div>
    </footer>
  )
}
