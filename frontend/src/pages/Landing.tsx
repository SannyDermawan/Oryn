import { ArrowRight, ArrowUpRight, Check, CircleX, ClipboardCopy, LoaderCircle, Plus, X } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { DemoPlayer } from '../components/DemoPlayer'
import { Footer } from '../components/Footer'
import { Reveal, useInView, usePrefersReducedMotion, useVisible } from '../components/motion'
import { Nav } from '../components/Nav'
import { SignalField } from '../components/SignalField'
import { ext, links } from '../config'

const REPORT = `#### Oryn · Regression detected | completed equals true

Before: 2 of 2 passed. After: 1 of 2 passed.

- After /1/completed (id 42): expected true, got false.`

const REPORT_HASH = '0xbbdf97bc03057891c7caffa84f8f2cd96388e912fe0c724dcb0bcb9f401c69dd'

function Words({ text, from = 0 }: { text: string; from?: number }) {
  return (
    <span className="line">
      {text.split(' ').map((w, i) => (
        <span key={i}><span className="word" style={{ '--i': from + i } as CSSProperties}>{w}</span>{' '}</span>
      ))}
    </span>
  )
}

function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-h">
      <SignalField />
      <div className="container hero-copy">
        <a className="hero-pill" href={links.hackathon} {...ext(links.hackathon)}>
          <span className="hero-pill-tag">Cortensor Hackathon #5</span>
          <span className="hero-pill-text">Built on OpenMinion</span>
          <ArrowRight aria-hidden="true" />
        </a>
        <h1 id="hero-h" className="hero-title">
          <Words text="Your API returns 200." />
          <Words text="Does it still work?" from={4} />
        </h1>
        <p className="hero-sub">
          Oryn compares two JSON responses from the same endpoint against one rule you can read, and shows every item that broke it.
        </p>
        <div className="hero-actions">
          <Link to={links.tryExample} className="btn btn-primary btn-lg">Try the live example <ArrowRight aria-hidden="true" /></Link>
          <a href={links.howItWorks} className="btn btn-secondary btn-lg">Watch it work</a>
        </div>
        <p className="hero-note">No sign-up. The example calls a real endpoint and a real model.</p>
      </div>
      <a className="scroll-cue" href="#hidden" aria-label="Scroll to the next section"><i aria-hidden="true" /></a>
    </section>
  )
}

/** Real shapes of regressions that still answer 200; each one is checkable with one rule. */
const HIDDEN = [
  { req: 'GET /tasks/42', field: 'completed', before: 'true', after: 'false', rule: 'completed equals true' },
  { req: 'GET /orders/7', field: 'status', before: '"paid"', after: '"pending"', rule: 'status equals "paid"' },
  { req: 'GET /products/3', field: 'price', before: '19', after: '"19"', rule: 'price type number' },
  { req: 'GET /users/9', field: 'email', before: '"ana@acme.io"', after: 'missing', rule: 'email exists' },
]
const CYCLE = 4200

function Hidden() {
  const reduced = usePrefersReducedMotion()
  const [ref, visible] = useVisible<HTMLElement>()
  const [t, setT] = useState(0)
  useEffect(() => {
    if (reduced || !visible) return
    const id = window.setInterval(() => setT((v) => v + 100), 100)
    return () => window.clearInterval(id)
  }, [reduced, visible])

  return (
    <section id="hidden" className="section hidden-sec" ref={ref} aria-labelledby="hidden-h">
      <div className="container">
        <Reveal as="header" className="section-head">
          <h2 id="hidden-h" className="section-title">Status 200. Wrong data.</h2>
          <p className="section-sub">Each of these shipped behind a green status code. Each one is caught by a single Oryn rule.</p>
        </Reveal>
        <ul className="hide-grid">
          {HIDDEN.map((h, i) => {
            const after = reduced || (t + CYCLE - i * 450) % CYCLE > 1500
            return (
              <Reveal as="li" key={h.field} delay={i * 80} className={`hide-card ${after ? 'is-after' : ''}`}>
                <div className="hc-head mono">
                  <span>{h.req}</span>
                  <span className="hc-200"><i aria-hidden="true" />200 OK</span>
                </div>
                <div className="hc-body mono">
                  <span className="hc-key">"{h.field}":</span>
                  <span className="hc-val" aria-label={`${h.before} became ${h.after}`}>
                    <span className="v-before">{h.before}</span>
                    <span className={`v-after ${h.after === 'missing' ? 'is-missing' : ''}`}>{h.after}</span>
                  </span>
                </div>
                <div className="hc-foot">
                  <span className="hc-build">{after ? 'New build' : 'Old build'}</span>
                  <span className="hc-rule"><X aria-hidden="true" /><code>{h.rule}</code></span>
                </div>
              </Reveal>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section id="how-it-works" className="section" aria-labelledby="how-h">
      <div className="container">
        <Reveal as="header" className="section-head">
          <h2 id="how-h" className="section-title">One check, start to finish</h2>
          <p className="section-sub">The Task #42 example: done in the old build, not done in the new one. It plays on its own; click any step to jump.</p>
        </Reveal>
        <Reveal delay={80}><DemoPlayer /></Reveal>
      </div>
    </section>
  )
}

/** Hex characters settle left to right, like a hash being computed. */
function Scramble({ text, run }: { text: string; run: boolean }) {
  const reduced = usePrefersReducedMotion()
  const [n, setN] = useState(reduced ? text.length : 0)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!run || reduced) { if (reduced) setN(text.length); return }
    let i = 0
    const id = window.setInterval(() => {
      i += 1
      setN(Math.min(text.length, Math.floor(i * 1.6)))
      tick(i)
      if (i * 1.6 >= text.length) window.clearInterval(id)
    }, 30)
    return () => window.clearInterval(id)
  }, [run, reduced, text])
  const hex = '0123456789abcdef'
  const shown = text.split('').map((c, i) => (i < n || i < 2 ? c : hex[(Math.random() * 16) | 0])).join('')
  return <span className={`scramble ${n >= text.length ? 'is-done' : ''}`}>{shown}</span>
}

function Proof() {
  const [ref, seen] = useInView<HTMLDivElement>({ rootMargin: '0px 0px -20% 0px' })
  const reduced = usePrefersReducedMotion()
  const [checked, setChecked] = useState(reduced)
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  useEffect(() => {
    if (!seen || reduced) return
    const id = window.setTimeout(() => setChecked(true), 1400)
    return () => window.clearTimeout(id)
  }, [seen, reduced])
  const copy = async () => {
    try { await navigator.clipboard.writeText(REPORT + '\n'); setCopied('ok') } catch { setCopied('fail') }
    window.setTimeout(() => setCopied('idle'), 2200)
  }

  return (
    <section id="proof" className="section" aria-labelledby="proof-h">
      <div className="container">
        <Reveal as="header" className="section-head">
          <h2 id="proof-h" className="section-title">Proof a reviewer can check</h2>
          <p className="section-sub">Paste the verdict into the pull request. If you want more than a screenshot, anchor its hash on a public testnet.</p>
        </Reveal>

        <div className={`proof-grid ${seen ? 'is-seen' : ''} ${checked ? 'is-checked' : ''}`} ref={ref}>
          <figure className="pr-card">
            <div className="pr-check">
              <span className="ck">{checked ? <CircleX aria-hidden="true" /> : <LoaderCircle className="spin" aria-hidden="true" />}</span>
              <span className="ck-name">Oryn / API behavior</span>
              <span className="ck-state">{checked ? 'Regression detected' : 'Checking 2 responses'}</span>
              <span className="ck-time mono">{checked ? '0.4 ms' : ''}</span>
            </div>
            <div className="pr-head">
              <span className="pr-who"><span className="pr-avatar" aria-hidden="true">O</span> oryn commented</span>
              <button className="btn-text" onClick={copy}>
                {copied === 'ok' ? <><Check aria-hidden="true" /> Copied</> : copied === 'fail' ? 'Select the text to copy' : <><ClipboardCopy aria-hidden="true" /> Copy Markdown</>}
              </button>
            </div>
            <div className="pr-body">
              <p className="pr-title pr-line" style={{ '--i': 0 } as CSSProperties}><span className="pr-fail">Regression detected</span> <span className="pr-sep">|</span> <code>completed equals true</code></p>
              <p className="pr-line" style={{ '--i': 1 } as CSSProperties}>Before: 2 of 2 passed. After: 1 of 2 passed.</p>
              <ul className="pr-line" style={{ '--i': 2 } as CSSProperties}><li>After <code className="ptr">/1/completed</code> (id 42): expected <code>true</code>, got <code>false</code>.</li></ul>
            </div>
            <pre className="sr-only">{REPORT}</pre>
            <figcaption className="card-note">Up to 20 failures per side are listed and the rest are counted. Copy is off while a result is out of date.</figcaption>
          </figure>

          <figure className="receipt">
            <div className="rc-head">
              <span>On-chain receipt</span>
              <span className="rc-net"><i aria-hidden="true" /> Arbitrum Sepolia</span>
            </div>
            <dl>
              <div><dt>Report hash</dt><dd className="mono"><Scramble text={REPORT_HASH} run={seen} /></dd></div>
              <div><dt>Verdict</dt><dd className="rc-fail">Regression detected</dd></div>
              <div><dt>Before · After</dt><dd className="mono tabular">2/2 · 1/2 passed</dd></div>
              <div>
                <dt>Transaction</dt>
                <dd><a className="rc-link mono" href={links.receiptTx} {...ext(links.receiptTx)}>0x15e7bd24…cced0da53 <ArrowUpRight aria-hidden="true" /></a></dd>
              </div>
            </dl>
            <figcaption className="card-note">Only hashes, the verdict and four counts are written. No values, field names or text. Run the same check twice and Oryn links the first receipt.</figcaption>
          </figure>
        </div>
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
    q: 'How is this different from schema or contract tests?',
    a: <p>Schema and contract tests catch a field that changes shape. Oryn catches a value that stops meeting your expectation while the shape stays valid, by checking the same endpoint before and after a change with one rule you can read.</p>,
  },
  {
    q: 'What data is sent, and where?',
    a: <p>The agent receives only your sentence plus field names and their JSON types, never values. During a run, both responses go to the Oryn server, are checked in memory by plain Python and are not stored or logged. Your draft lives in the browser tab and ends when you close or refresh it. No account or API key is needed.</p>,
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
    q: 'What does the OpenMinion agent actually do?',
    a: <p>It reads your sentence and the field list, then calls exactly one tool: propose a rule, or ask one clarifying question. Proposals go through the SDK’s approval gate, so nothing runs until you confirm. A clarifying answer continues the same agent session.</p>,
  },
]

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section id="faq" className="section" aria-labelledby="faq-h">
      <div className="container faq-grid">
        <Reveal as="header">
          <h2 id="faq-h" className="section-title">Questions</h2>
          <p className="section-sub">Anything else is in the <a href={links.readme} {...ext(links.readme)}>README</a>.</p>
        </Reveal>
        <div className="faq-list">
          {FAQ.map((f, i) => (
            <Reveal key={f.q} delay={i * 60} className={`faq-item ${open === i ? 'is-open' : ''}`}>
              <h3>
                <button aria-expanded={open === i} aria-controls={`faq-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                  {f.q}
                  <Plus aria-hidden="true" />
                </button>
              </h3>
              <div id={`faq-${i}`} role="region" aria-labelledby={`faq-q-${i}`} className="faq-a">
                <div>{f.a}</div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function Closing() {
  return (
    <section className="closing" aria-labelledby="closing-h">
      <SignalField gap={22} strength={0.7} />
      <div className="container closing-copy">
        <h2 id="closing-h" className="closing-title">Check Task #42 yourself</h2>
        <p className="closing-sub">Two real responses, one sentence, one verdict. About ten seconds.</p>
        <div className="hero-actions">
          <Link to={links.tryExample} className="btn btn-primary btn-lg">Try the live example <ArrowRight aria-hidden="true" /></Link>
          <Link to={links.paste} className="btn btn-secondary btn-lg">Use my own responses</Link>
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
        <Proof />
        <Faq />
        <Closing />
      </main>
      <Footer />
    </>
  )
}
