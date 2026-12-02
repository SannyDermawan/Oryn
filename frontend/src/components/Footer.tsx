import { Link } from 'react-router-dom'
import { ext, links } from '../config'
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
  {
    title: 'Hackathon',
    items: [
      { label: 'Cortensor Hackathon #5', href: links.hackathon },
      { label: 'DoraHacks', href: links.dorahacks },
      { label: 'OpenMinion SDK', href: links.sdk },
    ],
  },
]

function FooterLink({ item }: { item: Item }) {
  return item.internal
    ? <Link className="footer-link" to={item.href}>{item.label}</Link>
    : <a className="footer-link" href={item.href} {...ext(item.href)}>{item.label}</a>
}

export function Footer() {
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
          <span className="footer-copy">© {new Date().getFullYear()} Oryn</span>
        </div>
      </div>
    </footer>
  )
}
