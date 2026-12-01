import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { links } from '../config'
import { api } from '../lib/api'
import { Wordmark } from './Logo'

export function Footer() {
  const [health, setHealth] = useState<'checking' | 'ok' | 'down'>('checking')
  useEffect(() => {
    api.health().then(() => setHealth('ok')).catch(() => setHealth('down'))
  }, [])

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-panel">
          <div className="footer-lead">
            <Wordmark />
            <p>API behavior checks, powered by OpenMinion.</p>
          </div>
          <div className="footer-ctas">
            <Link to={links.tryExample} className="btn btn-spin"><span>Try live example <ChevronRight className="chev" aria-hidden="true" /></span></Link>
            <Link to={links.paste} className="btn btn-glass">Use my responses</Link>
          </div>
        </div>

        <div className="footer-grid">
          <div>
            <h2 className="footer-h">Product</h2>
            <ul>
              <li><a href={links.howItWorks}>How it works</a></li>
              <li><a href={links.faq}>FAQ</a></li>
              <li><Link to={links.app}>Open app</Link></li>
              <li><Link to={links.tryOrders}>Orders example</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="footer-h">Build</h2>
            <ul>
              <li><a href={links.repo} target={links.repo.startsWith('http') ? '_blank' : undefined} rel="noreferrer">Repository &amp; README</a></li>
              <li><a href={links.sdk} target="_blank" rel="noreferrer">OpenMinion SDK <ArrowUpRight size={13} aria-hidden="true" /></a></li>
              <li><a href={links.hackathon} target="_blank" rel="noreferrer">Cortensor Hackathon #5 <ArrowUpRight size={13} aria-hidden="true" /></a></li>
            </ul>
          </div>
          <div className="footer-note">
            <h2 className="footer-h">Your data</h2>
            <p>Snapshots are processed by the server only while a run executes. Only field names and types reach the model. Drafts live in this tab and end when you close it.</p>
          </div>
        </div>

        <div className="footer-base">
          <span>© {new Date().getFullYear()} Oryn. Built for Cortensor Hackathon #5.</span>
          <span className={`status status-${health}`} role="status">
            <i aria-hidden="true" />
            {health === 'ok' ? 'All systems operational' : health === 'down' ? 'Server unreachable' : 'Checking status…'}
          </span>
        </div>
      </div>
    </footer>
  )
}
