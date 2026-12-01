import { Check, ClipboardCopy, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExampleResult } from '../components/ExampleResult'
import { Footer } from '../components/Footer'
import { Nav } from '../components/Nav'
import { links } from '../config'

const REPORT = `#### Oryn · Regression detected | completed equals true

Before: 2 of 2 passed. After: 1 of 2 passed.

- After /1/completed (id 42): expected true, got false.`

/** Real shapes of regressions that still answer 200; each one is checkable with one rule. */
const HIDDEN = [
  { field: 'completed', before: 'true', after: 'false', rule: 'completed equals true' },
  { field: 'status', before: '"paid"', after: '"pending"', rule: 'status equals "paid"' },
  { field: 'price', before: '19', after: '"19"', rule: 'price type number' },
  { field: 'email', before: '"a@b.co"', after: 'missing', rule: 'email exists' },
]

function Ptr({ children }: { children: string }) {
  return <code className="ptr">{children}</code>
}

function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-h">
      <div className="container hero-copy">
        <h1 id="hero-h" className="hero-title"><span>Your API returns 200.</span> <span>Does it still work?</span></h1>
        <p className="hero-sub">
          Paste two JSON responses, confirm the rule an OpenMinion agent proposes, and copy proof of every item that broke your expectation.
        </p>
        <div className="hero-actions">
          <Link to={links.tryExample} className="btn btn-primary">Try live example</Link>
          <Link to={links.paste} className="btn btn-secondary">Use my responses</Link>
        </div>
      </div>
      <div className="container">
        <ExampleResult />
      </div>
    </section>
  )
}

function Hidden() {
  return (
    <section className="hidden-strip" aria-labelledby="hidden-h">
      <div className="container">
        <h2 id="hidden-h" className="strip-title">What a 200 can hide</h2>
        <ul className="hidden-list">
          {HIDDEN.map((h) => (
            <li key={h.field}>
              <span className="hl-change mono">
                <span className="hl-field">{h.field}</span>
                <span className="hl-before">{h.before}</span>
                <span className="hl-arrow" aria-label="became">→</span>
                <span className="hl-after">{h.after}</span>
              </span>
              <span className="hl-rule">caught by <span className="mono">{h.rule}</span></span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const STEPS = [
  {
    title: 'Load two responses',
    text: 'The example fetches the old and new build of the same endpoint. Both answer 200, so nothing looks wrong yet.',
    art: (
      <div className="art art-requests mono">
        <p><span><span className="m">GET</span> /tasks/before</span><span><span className="ok">200</span> <span className="d">2 items</span></span></p>
        <p><span><span className="m">GET</span> /tasks/after</span><span><span className="ok">200</span> <span className="d">2 items</span></span></p>
      </div>
    ),
  },
  {
    title: 'Confirm one rule',
    text: 'You write the expectation in plain English. The OpenMinion agent proposes one strict check, and its approval gate holds it until you confirm.',
    art: (
      <div className="art art-rule">
        <p className="said">“Every returned task must be completed.”</p>
        <p className="mono became"><span className="d">proposed</span> completed equals true</p>
        <p className="held"><Check aria-hidden="true" /> Held for your confirmation</p>
      </div>
    ),
  },
  {
    title: 'Fix it and run again',
    text: 'Change the failing value. The old verdict is marked out of date until you run the same rule again.',
    art: (
      <div className="art art-rerun mono">
        <p><span className="d">After</span> <code className="ptr">/1/completed</code> <s className="was">false</s> true</p>
        <p className="pass">Expectation preserved <span className="d">2/2 · 2/2</span></p>
      </div>
    ),
  },
]

function HowItWorks() {
  return (
    <section id="how-it-works" className="section" aria-labelledby="how-h">
      <div className="container">
        <header className="section-head">
          <h2 id="how-h" className="section-title">How it works</h2>
          <p className="section-sub">Task #42 is done in the old build and not done in the new one. Here is the whole check, start to finish.</p>
        </header>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="step">
              <span className="step-n mono" aria-hidden="true">{i + 1}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              {s.art}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function ReportSection() {
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  const copy = async () => {
    try { await navigator.clipboard.writeText(REPORT + '\n'); setCopied('ok') } catch { setCopied('fail') }
    window.setTimeout(() => setCopied('idle'), 2200)
  }
  return (
    <section id="report" className="section" aria-labelledby="report-h">
      <div className="container report-grid">
        <header className="report-copy">
          <h2 id="report-h" className="section-title">A report your reviewers can read in the PR</h2>
          <p className="section-sub">Copy report turns the latest run into Markdown. The verdict and counts come first, then every failing item with its exact path.</p>
          <ul className="report-facts">
            <li>Up to 20 failures per side are listed. The rest are counted, never dropped</li>
            <li>Copy is disabled while a result is out of date</li>
          </ul>
        </header>
        <figure className="pr-comment" aria-label="Example pull request comment">
          <div className="pr-head">
            <span className="pr-who">Pull request comment</span>
            <button className="btn-text" onClick={copy}>
              {copied === 'ok' ? <><Check aria-hidden="true" /> Copied</> : copied === 'fail' ? 'Select the text to copy' : <><ClipboardCopy aria-hidden="true" /> Copy Markdown</>}
            </button>
          </div>
          <div className="pr-body">
            <p className="pr-title"><span className="pr-fail">Regression detected</span> <span className="pr-sep">|</span> <code>completed equals true</code></p>
            <p>Before: 2 of 2 passed. After: 1 of 2 passed.</p>
            <ul><li>After <Ptr>/1/completed</Ptr> (id 42): expected <code>true</code>, got <code>false</code>.</li></ul>
          </div>
          <pre className="sr-only">{REPORT}</pre>
        </figure>
      </div>
    </section>
  )
}

const RULES = [
  ['exists', 'the key is present, even when its value is null', 'email exists'],
  ['type', 'the value is a string, number, boolean or null', 'price type number'],
  ['equals', 'the value equals one JSON scalar, type included', 'completed equals true'],
] as const

const FAQ = [
  {
    q: 'Why is HTTP 200 not enough?',
    a: <p>A 200 says the request succeeded; it says nothing about what came back. Schema and contract tests catch a field that changes shape. Oryn catches a value that stops meeting your expectation, by checking the same endpoint before and after a change with one rule you can read.</p>,
  },
  {
    q: 'What data is sent, and where?',
    a: <p>The agent receives only your sentence plus field names and their JSON types, never values. During a run, both snapshots go to the Oryn server, are checked in memory by plain Python and are not stored or logged. Your draft lives in the browser tab and ends when you close or refresh it. No account or API key is needed.</p>,
  },
  {
    q: 'Which rules are supported?',
    a: (
      <>
        <p>One rule per run, applied to every top-level field of a flat array. Types are never coerced: <code>false</code> is not <code>0</code> or <code>"false"</code>, and a missing key is not <code>null</code>.</p>
        <table className="rules">
          <tbody>
            {RULES.map(([op, means, eg]) => (
              <tr key={op}><th scope="row" className="mono">{op}</th><td>{means}</td><td className="mono">{eg}</td></tr>
            ))}
          </tbody>
        </table>
        <p>Nested JSON, aggregates and two conditions at once are out of scope; the agent asks you to pick one supported condition instead.</p>
      </>
    ),
  },
  {
    q: 'Can I prove a run happened later?',
    a: <p>Optionally. Anchor on-chain writes the report hash, a rule hash, the verdict and four counts to a public registry on Arbitrum Sepolia testnet. No values, field names or text leave the server. Running the same check twice gives the same hash, so the second time Oryn links the first receipt.</p>,
  },
]

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section id="faq" className="section" aria-labelledby="faq-h">
      <div className="container faq-grid">
        <h2 id="faq-h" className="section-title">Questions</h2>
        <div className="faq-list">
          {FAQ.map((f, i) => (
            <div key={f.q} className={`faq-item ${open === i ? 'is-open' : ''}`}>
              <h3>
                <button aria-expanded={open === i} aria-controls={`faq-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                  {f.q}
                  <Plus aria-hidden="true" />
                </button>
              </h3>
              <div id={`faq-${i}`} role="region" aria-labelledby={`faq-q-${i}`} className="faq-a">
                <div>{f.a}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function Landing() {
  useEffect(() => { document.title = 'Oryn · Your API returns 200. Does it still work?' }, [])
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Nav />
      <main id="main">
        <Hero />
        <Hidden />
        <HowItWorks />
        <ReportSection />
        <Faq />
      </main>
      <Footer />
    </>
  )
}

