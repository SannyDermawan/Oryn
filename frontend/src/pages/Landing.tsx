import { Braces, Check, ChevronRight, ClipboardCopy, Clock3, Copy, FileJson, GitPullRequest, Hash, KeyRound, ListChecks, Plus, Route, ShieldCheck, Sparkles, Type } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExampleResult } from '../components/ExampleResult'
import { Footer } from '../components/Footer'
import { Marquee, Meteors, Reveal, Spotlight, useInView } from '../components/motion'
import { Nav } from '../components/Nav'
import { links } from '../config'

const REPORT = `#### Oryn · Regression detected | completed equals true

Before: 2 of 2 passed. After: 1 of 2 passed.

- After /1/completed (id 42): expected true, got false.`

const CAUGHT = [
  ['completed', 'true', 'false'],
  ['status', '"paid"', '"pending"'],
  ['price', '19', '"19"'],
  ['email', '"a@b.co"', 'missing'],
  ['deleted_at', 'null', '"2026-11-30"'],
  ['is_admin', 'false', '0'],
  ['currency', '"EUR"', '"eur"'],
  ['retries', '3', 'null'],
]

function Heading({ children, as: Tag = 'h2', className = '' }: { children: string; as?: 'h1' | 'h2' | 'h3'; className?: string }) {
  return <Tag className={`display ${className}`}>{children}</Tag>
}

const STEPS = [
  {
    icon: FileJson,
    title: 'Paste two responses',
    text: 'Before is your baseline, After is the candidate. Both answered 200. Oryn counts items and lists every field it sees.',
    visual: (
      <div className="step-vis step-vis-1">
        <div className="sv-file"><span>Before</span><b className="mono">200 · 2 items</b></div>
        <div className="sv-file"><span>After</span><b className="mono">200 · 2 items</b></div>
        <div className="sv-fields mono"><span>id · number</span><span>completed · boolean</span></div>
      </div>
    ),
  },
  {
    icon: Sparkles,
    title: 'Confirm one rule',
    text: 'Write the expectation in plain English. The OpenMinion agent proposes one strict rule; you correct it before anything runs.',
    visual: (
      <div className="step-vis step-vis-2">
        <p className="sv-quote">“Every returned task must be completed.”</p>
        <div className="sv-rule mono"><span>completed</span><span className="op">equals</span><span className="lit">true</span></div>
        <span className="sv-confirm"><Check aria-hidden="true" /> Confirm &amp; run</span>
      </div>
    ),
  },
  {
    icon: GitPullRequest,
    title: 'Copy the evidence',
    text: 'Get the verdict and counts first, then the exact JSON Pointer of every failing item, ready to paste into the pull request.',
    visual: (
      <div className="step-vis step-vis-3">
        <div className="sv-verdict"><span className="dot" />Regression detected</div>
        <div className="sv-ev mono"><span>/1/completed</span><span>id 42</span><span className="exp">true</span><span className="act">false</span></div>
        <span className="sv-copy"><Copy aria-hidden="true" /> Copy report</span>
      </div>
    ),
  },
]

function HowItWorks() {
  const [step, setStep] = useState(0)
  const Icon = STEPS[step].icon
  return (
    <section id="how-it-works" className="section how" aria-labelledby="how-h">
      <div className="container how-grid">
        <div className="how-copy">
          <Reveal>
            <h2 id="how-h" className="display display-md">Three steps, one Task #42</h2>
            <p className="lede">The demo API marks task 42 as done in the old build and not done in the new one. Both builds still answer 200.</p>
          </Reveal>
          <div className="how-tabs" role="tablist" aria-label="How Oryn works" aria-orientation="vertical">
            {STEPS.map((s, i) => (
              <button
                key={s.title}
                role="tab"
                aria-selected={step === i}
                aria-controls="how-panel"
                id={`how-tab-${i}`}
                className={step === i ? 'is-active' : ''}
                onClick={() => setStep(i)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    const n = (i + (e.key === 'ArrowDown' ? 1 : 2)) % 3
                    setStep(n)
                    document.getElementById(`how-tab-${n}`)?.focus()
                  }
                }}
              >
                <s.icon aria-hidden="true" /> <span className="tabular">{i + 1}.</span> {s.title}
              </button>
            ))}
          </div>
          <div className="how-text" id="how-panel" role="tabpanel" aria-labelledby={`how-tab-${step}`}>
            {STEPS.map((s, i) => (
              <p key={s.title} className={step === i ? 'is-active' : ''} aria-hidden={step !== i}>{s.text}</p>
            ))}
          </div>
        </div>
        <div className="how-stage" aria-hidden="true">
          <div className="grid-bg" />
          <div className="how-halo" />
          <div className="how-icon"><span className="orb-spark" /><Icon /></div>
          {STEPS.map((s, i) => (
            <div key={s.title} className={`how-visual ${step === i ? 'is-active' : ''}`}>{s.visual}</div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Statement() {
  const [ref, seen] = useInView<HTMLDivElement>({ rootMargin: '0px 0px -30% 0px' })
  return (
    <section className="section statement" aria-label="Why status codes are not enough">
      <div ref={ref} className={`container statement-inner ${seen ? 'is-in' : ''}`}>
        <span className="statement-bg display" aria-hidden="true">200</span>
        <p className="statement-text">
          A 200 tells you the server <b>answered</b>.<br />
          It doesn’t tell you the answer is <b>still right</b>.
        </p>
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
    <section id="report" className="section center" aria-labelledby="report-h">
      <div className="container">
        <Reveal>
          <h2 id="report-h" className="display display-lg">Paste it straight into the PR</h2>
          <p className="lede">Copy report turns the latest run into Markdown your reviewers can read without opening Oryn.</p>
        </Reveal>
        <Reveal delay={120}>
          <Spotlight className="report-card">
            <div className="report-head">
              <span className="report-title"><GitPullRequest aria-hidden="true" /> Comment on <b>#318 Ship task sync v2</b></span>
              <button className="btn btn-quiet" onClick={copy} aria-live="polite">
                {copied === 'ok' ? <><Check aria-hidden="true" /> Copied</> : copied === 'fail' ? 'Select the text below' : <><ClipboardCopy aria-hidden="true" /> Copy report</>}
              </button>
            </div>
            <pre className="report-md" tabIndex={0} aria-label="Example Markdown report">{REPORT}</pre>
            <div className="report-render">
              <p className="rr-title"><span className="dot" />Oryn · Regression detected | <code>completed equals true</code></p>
              <p>Before: 2 of 2 passed. After: 1 of 2 passed.</p>
              <ul><li>After <code>/1/completed</code> (id 42): expected <code>true</code>, got <code>false</code>.</li></ul>
            </div>
          </Spotlight>
        </Reveal>
      </div>
    </section>
  )
}

function Checks() {
  return (
    <section id="checks" className="section center" aria-labelledby="checks-h">
      <div className="container">
        <Reveal>
          <h2 id="checks-h" className="display display-lg">Three checks, strictly typed</h2>
          <p className="lede">One rule per run, applied to every item on both sides. JSON types are never coerced.</p>
        </Reveal>
        <div className="bento">
          <Reveal delay={0}>
            <Spotlight className="bento-card">
              <div className="bento-vis">
                <div className="chip-col mono">
                  <span className="ok">"email": "a@b.co"</span>
                  <span className="ok">"email": null</span>
                  <span className="bad">— email missing</span>
                </div>
              </div>
              <h3><Hash aria-hidden="true" /> exists</h3>
              <p>The key must be present. <code>null</code> counts as present; a missing key does not.</p>
            </Spotlight>
          </Reveal>
          <Reveal delay={80}>
            <Spotlight className="bento-card">
              <div className="bento-vis">
                <div className="type-orbit mono" aria-hidden="true">
                  <span>string</span><span>number</span><span className="on">boolean</span><span>null</span>
                </div>
              </div>
              <h3><Type aria-hidden="true" /> type</h3>
              <p>string, number, boolean or null. A boolean is never mistaken for a number.</p>
            </Spotlight>
          </Reveal>
          <Reveal delay={160}>
            <Spotlight className="bento-card">
              <div className="bento-vis">
                <div className="eq-grid mono">
                  <span>false</span><span className="neq">≠</span><span>0</span>
                  <span>false</span><span className="neq">≠</span><span>"false"</span>
                  <span>1</span><span className="eq">=</span><span>1.0</span>
                </div>
              </div>
              <h3><Braces aria-hidden="true" /> equals</h3>
              <p>Scalar equality by JSON type: <code>false</code> differs from <code>0</code> and <code>"false"</code>.</p>
            </Spotlight>
          </Reveal>
        </div>
        <ul className="mini-features">
          {[
            [Route, 'JSON Pointer evidence', 'Every failure keeps its original index, path, id, expected and actual value.'],
            [ListChecks, 'Counts every item', 'Up to 500 items a side. The first 20 failures are shown, the rest are counted.'],
            [Clock3, 'Stale results flagged', 'Edit a snapshot and the old verdict is marked Out of date until you run again.'],
            [ShieldCheck, 'Strict input', 'Duplicate keys, nested values and invalid JSON are refused with a line and column.'],
            [KeyRound, 'No login, no API key', 'The example runs as-is. Model credentials stay on the server.'],
            [Sparkles, 'Model proposes, you decide', 'The agent may ask one question. Nothing runs until you press Confirm & run.'],
          ].map(([Icon, title, text], i) => {
            const I = Icon as typeof Route
            return (
              <Reveal as="li" key={title as string} delay={i * 50}>
                <h3><I aria-hidden="true" /> {title as string}</h3>
                <p>{text as string}</p>
              </Reveal>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

function Powered() {
  return (
    <section className="section center" aria-labelledby="powered-h">
      <div className="container">
        <Reveal>
          <h2 id="powered-h" className="display display-lg">Built on OpenMinion</h2>
          <p className="lede">A real model turns your sentence into one rule. Plain Python checks it, so the result never depends on the model.</p>
        </Reveal>
        <Reveal delay={100}>
          <Spotlight className="powered-card">
            <a href={links.sdk} target="_blank" rel="noreferrer" className="powered-link">
              <div className="powered-head">
                <Sparkles aria-hidden="true" />
                <h3>OpenMinion 0.1 Python SDK</h3>
                <p>Four tools: propose_exists, propose_type, propose_equals and ask_clarification.</p>
              </div>
              <div className="powered-marquee">
                <div className="grid-bg" aria-hidden="true" />
                <Marquee label="OpenMinion" slow>
                  {['Read the SDK', 'Read the SDK', 'Read the SDK'].map((t, i) => <li key={i} className="display">{t}</li>)}
                </Marquee>
              </div>
            </a>
          </Spotlight>
        </Reveal>
      </div>
    </section>
  )
}

const FAQ = [
  {
    q: 'What does HTTP 200 mean here?',
    a: 'Only that the server answered without an error. The body can still break what your clients rely on: a flag flips, a status changes, a field goes missing. Oryn checks the body against one expectation on both versions, so you see a regression that the status code hides.',
  },
  {
    q: 'What data is sent, and to whom?',
    a: 'To interpret your sentence, the server sends the model only your expectation plus field names and their JSON types — never values. When you run a check, both snapshots go to the Oryn server, are evaluated in memory by plain Python and are not stored or logged. Your draft lives in this browser tab and ends when you close or refresh it.',
  },
  {
    q: 'Which rules are supported?',
    a: 'One rule per run on top-level fields of a flat array: exists, type (string, number, boolean, null) and equals a scalar. Nested JSON, aggregates such as “at least three”, and two conditions at once are out of scope; the agent will ask you to pick one supported condition instead.',
  },
  {
    q: 'Do I need an account or an API key?',
    a: 'No. Try live example loads two real responses from the Oryn demo endpoint and runs as-is. Model credentials are configured on the server and quotas protect them.',
  },
  {
    q: 'Can I prove a run happened later?',
    a: 'Optionally. When the server has it enabled, Anchor receipt writes the report hash, a rule hash, the verdict and four counts to a public registry contract on Arbitrum Sepolia testnet. No values, field names or text go on-chain.',
  },
]

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section id="faq" className="section" aria-labelledby="faq-h">
      <div className="container faq-grid">
        <Reveal>
          <h2 id="faq-h" className="display display-lg">Questions, answered</h2>
          <p className="lede">Still unsure? Run the example. It takes under a minute.</p>
          <Link to={links.tryExample} className="btn btn-glass faq-cta">Try live example <ChevronRight aria-hidden="true" /></Link>
        </Reveal>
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
                <div><p>{f.a}</p></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function FinalCta() {
  return (
    <section className="section" aria-labelledby="cta-h">
      <div className="container">
        <Reveal>
          <div className="final-cta">
            <div className="rings" aria-hidden="true">
              <div className="rings-spin">
                {[1, 2, 3, 4, 5, 6].map((r) => <span key={r} style={{ '--r': r } as React.CSSProperties} />)}
              </div>
              <div className="rings-drop"><span className="line" /><span className="line" style={{ animationDelay: '3s', left: '62%' }} /></div>
            </div>
            <h2 id="cta-h" className="display display-xl">Check Task #42 yourself</h2>
            <p className="lede">Two real responses, one sentence, one verdict. No sign-up.</p>
            <div className="hero-ctas">
              <Link to={links.tryExample} className="btn btn-spin"><span>Try live example <ChevronRight className="chev" aria-hidden="true" /></span></Link>
              <Link to={links.paste} className="btn btn-glass">Use my responses</Link>
            </div>
          </div>
        </Reveal>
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
        <section className="hero" aria-labelledby="hero-h">
          <Meteors />
          <div className="container hero-inner">
            <a className="announce" href={links.sdk} target="_blank" rel="noreferrer">
              <Sparkles aria-hidden="true" /> Rule interpretation runs on OpenMinion 0.1 <ChevronRight aria-hidden="true" />
            </a>
            <Heading as="h1" className="display-hero">Your API returns 200. Does it still work?</Heading>
            <p className="hero-sub">Paste two JSON responses, confirm the rule the agent proposes, and copy proof of every item that broke your expectation.</p>
            <div className="hero-ctas">
              <Link to={links.tryExample} className="btn btn-spin"><span>Try live example <ChevronRight className="chev" aria-hidden="true" /></span></Link>
              <Link to={links.paste} className="btn btn-glass">Use my responses</Link>
            </div>
          </div>
          <div className="container"><ExampleResult /></div>
        </section>

        <section className="caught" aria-labelledby="caught-h">
          <p id="caught-h" className="caught-h">Changes a status code never shows you</p>
          <Marquee label="Examples of regressions that still return 200">
            {CAUGHT.map(([f, a, b]) => (
              <li key={f} className="caught-chip mono">
                <span className="f">{f}</span><span className="a">{a}</span><span className="arr">→</span><span className="b">{b}</span>
              </li>
            ))}
          </Marquee>
        </section>

        <HowItWorks />
        <Statement />
        <ReportSection />
        <Checks />
        <Powered />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  )
}
