import { ArrowUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ext, links } from '../config'
import { api } from '../lib/api'
import { Wordmark } from './Logo'

type Item = { label: string; href: string; internal?: boolean }

const COLUMNS: { title: string; items: Item[] }[] = [
  {
    title: 'Product',
    items: [
      { label: 'Live example', href: links.tryExample, internal: true },
      { label: 'Orders example', href: links.tryOrders, internal: true },
      { label: 'Use my responses', href: links.paste, internal: true },
      { label: 'How it works', href: links.howItWorks },
      { label: 'FAQ', href: links.faq },
    ],
  },
  {
    title: 'Developers',
    items: [
      { label: 'GitHub', href: links.repo },
      { label: 'README', href: links.readme },
      { label: 'API contract', href: links.apiDoc },
      { label: 'SDK findings', href: links.sdkFindings },
      { label: 'Live evidence', href: links.evidence },
      { label: 'OpenMinion SDK', href: links.sdk },
    ],
  },
  {
    title: 'On-chain',
    items: [
      { label: 'Registry contract', href: links.contract },
      { label: 'Deploy transaction', href: links.deployTx },
      { label: 'Task #42 receipt', href: links.receiptTx },
      { label: 'Deployments', href: links.deployments },
    ],
  },
]

function FooterLink({ item }: { item: Item }) {
  return item.internal
    ? <Link className="footer-link" to={item.href}>{item.label}</Link>
    : <a className="footer-link" href={item.href} {...ext(item.href)}>{item.label}</a>
}

/** Round trip to /healthz, refreshed while the page is open: a live number, not a claim. */
function useLatency() {
  const [ms, setMs] = useState<number | null | 'down'>(null)
  useEffect(() => {
    let alive = true
    const ping = async () => {
      const t0 = performance.now()
      try { await api.health(); if (alive) setMs(Math.round(performance.now() - t0)) } catch { if (alive) setMs('down') }
    }
    ping()
    const id = window.setInterval(ping, 15000)
    return () => { alive = false; window.clearInterval(id) }
  }, [])
  return ms
}

export function Footer() {
  const ms = useLatency()
  return (
    <footer className="site-footer">
      <div className="footer-grain" aria-hidden="true" />
      <div className="container">
        <div className="footer-top">
          <div className="footer-brand">
            <Link to="/" aria-label="Oryn home"><Wordmark /></Link>
            <p>We check that your API still means what it meant yesterday.</p>
          </div>
          <nav className="footer-cols" aria-label="Footer">
            {COLUMNS.map((c) => (
              <div key={c.title} className="footer-col">
                <h2>{c.title}</h2>
                <ul>{c.items.map((i) => <li key={i.label}><FooterLink item={i} /></li>)}</ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="footer-bottom">
          <div className="footer-meta">
            <span className="footer-copy">© {new Date().getFullYear()} Oryn</span>
            <span className="footer-build mono">v1.0.0</span>
            <span className="footer-build mono">openminion 0.1.24</span>
            <span className="footer-build mono">chain 421614</span>
          </div>
          <div className="footer-meta">
            <span className={`ping ${ms === 'down' ? 'is-down' : ms === null ? '' : 'is-ok'}`} role="status">
              <i aria-hidden="true" />
              {ms === 'down' ? 'API unreachable' : ms === null ? 'API' : <>API online <span className="mono tabular">{ms} ms</span></>}
            </span>
            <a className="to-top" href="#main" aria-label="Back to top"><ArrowUp aria-hidden="true" /></a>
          </div>
        </div>
      </div>
    </footer>
  )
}
