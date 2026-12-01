import {
  ArrowLeft, Check, ChevronDown, CircleHelp, ClipboardCopy, Eraser, FileJson, Link2, ListChecks, Loader2, RotateCcw,
  ShieldCheck, Sparkles, TriangleAlert, Wand2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Guide, plainSummary, verdictIcon, type GuideState } from '../components/Guide'
import { JsonEditor } from '../components/JsonEditor'
import { Mark } from '../components/Logo'
import { ResultPanel } from '../components/ResultPanel'
import { api, fetchDemo, ruleExact, ruleHuman } from '../lib/api'
import { parseSnapshot, pretty, unionFields, type Parsed } from '../lib/snapshot'
import type { AgentRun, AnchorReceipt, ApiError, Interpretation, JsonType, Rule, RunResult, Scalar, ServerConfig } from '../lib/types'

type SideKey = 'before' | 'after'
type Source = 'empty' | 'demo' | 'pasted' | 'edited'
type Snapshot = { text: string; source: Source; status?: number; endpoint?: string }

const EMPTY: Snapshot = { text: '', source: 'empty' }
const EXAMPLES: Record<string, { expectation: string; title: string }> = {
  tasks: { expectation: 'Every returned task must be completed.', title: 'Task #42' },
  orders: { expectation: 'Every order must have status equal to "paid".', title: 'Orders' },
}

type InterpState =
  | { state: 'idle' }
  | { state: 'loading'; revision: number }
  | { state: 'done'; data: Interpretation; revision: number }
  | { state: 'error'; error: ApiError; revision: number }

type RuleSource = { rule: Rule; origin: 'model' | 'manual'; revision: number; meta?: { tool?: string; durationMs?: number; requestId?: string; model?: string | null; agent?: AgentRun } }

function sourceLabel(s: Snapshot, parsed: Parsed) {
  const n = parsed.state === 'valid' ? `${parsed.items} item${parsed.items === 1 ? '' : 's'}` : null
  const parts: string[] = []
  if (s.source === 'demo') parts.push('Demo endpoint')
  if (s.source === 'pasted') parts.push('Pasted response')
  if (s.source === 'edited') parts.push('Edited sample')
  if (s.source === 'demo' && s.status) parts.push(`HTTP ${s.status}`)
  if (n) parts.push(n)
  return parts.join(' · ') || 'Empty'
}

function parseLiteral(text: string): { ok: true; value: Scalar } | { ok: false } {
  const t = text.trim()
  if (!t) return { ok: false }
  try {
    const v = JSON.parse(t)
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return { ok: true, value: v as Scalar }
    return { ok: false }
  } catch { return { ok: true, value: t } } // bare words are strings
}

export default function Workspace() {
  const [params, setParams] = useSearchParams()
  const [snap, setSnap] = useState<Record<SideKey, Snapshot>>({ before: EMPTY, after: EMPTY })
  const [expectation, setExpectation] = useState('')
  const [revision, setRevision] = useState(0)
  const revRef = useRef(0)
  const [interp, setInterp] = useState<InterpState>({ state: 'idle' })
  const [draft, setDraft] = useState<RuleSource | null>(null)
  const [run, setRun] = useState<{ state: 'idle' } | { state: 'loading' } | { state: 'done'; data: RunResult; rule: Rule } | { state: 'error'; error: ApiError }>({ state: 'idle' })
  const [loading, setLoading] = useState<{ name: string; error?: string } | null>(null)
  const [pending, setPending] = useState<{ kind: 'example'; name: string } | { kind: 'reset' } | null>(null)
  const [cfg, setCfg] = useState<ServerConfig | null>(null)
  const [manual, setManual] = useState(false)
  const [copy, setCopy] = useState<'idle' | 'ok' | 'fallback'>('idle')
  const [anchor, setAnchor] = useState<{ state: 'idle' | 'loading' } | { state: 'done'; data: AnchorReceipt } | { state: 'error'; message: string }>({ state: 'idle' })
  const [announce, setAnnounce] = useState('')
  const [retryIn, setRetryIn] = useState(0)
  const resultsRef = useRef<HTMLHeadingElement>(null)
  const expectationRef = useRef<HTMLInputElement>(null)
  const interpAbort = useRef<AbortController | null>(null)

  const parsed = useMemo(() => ({ before: parseSnapshot(snap.before.text), after: parseSnapshot(snap.after.text) }), [snap])
  const fields = useMemo(() => unionFields(parsed.before, parsed.after), [parsed])
  const inputsValid = parsed.before.state === 'valid' && parsed.after.state === 'valid'
  const tooManyFields = fields.length > 100
  const canInterpret = inputsValid && !tooManyFields && expectation.trim().length > 0 && expectation.length <= 500

  const bump = useCallback(() => {
    revRef.current += 1
    setRevision(revRef.current)
    setCopy('idle')
    setAnchor({ state: 'idle' })
  }, [])

  // ------------------------------------------------------------------ config + query
  useEffect(() => { api.config().then(setCfg).catch(() => setCfg(null)) }, [])
  useEffect(() => { document.title = 'Oryn · Workspace' }, [])

  const loadExample = useCallback(async (name: string) => {
    const ex = EXAMPLES[name] ?? EXAMPLES.tasks
    setLoading({ name })
    setPending(null)
    try {
      const [b, a] = await Promise.all([fetchDemo(name, 'before'), fetchDemo(name, 'after')])
      setSnap({
        before: { text: pretty(b.text.trim()), source: 'demo', status: b.status, endpoint: `/api/demo/${name}/before` },
        after: { text: pretty(a.text.trim()), source: 'demo', status: a.status, endpoint: `/api/demo/${name}/after` },
      })
      setExpectation(ex.expectation)
      setInterp({ state: 'idle' }); setDraft(null); setRun({ state: 'idle' }); setManual(false)
      bump()
      setLoading(null)
      setAnnounce(`${ex.title} example loaded from the demo endpoint. Both responses answered HTTP ${b.status}.`)
    } catch (e) {
      setLoading({ name, error: (e as ApiError).message ?? 'The example endpoint did not answer.' })
    }
  }, [bump])

  const example = params.get('example')
  const mode = params.get('mode')
  useEffect(() => {
    if (example && EXAMPLES[example]) loadExample(example)
    else if (mode === 'paste') document.getElementById('editor-before')?.focus()
    // run once per query change
  }, [example, mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ editing
  const draftDirty = snap.before.text.trim() !== '' || snap.after.text.trim() !== '' || expectation.trim() !== ''

  const editSide = (side: SideKey, text: string) => {
    setSnap((s) => {
      const prev = s[side]
      const source: Source = !text.trim() ? 'empty' : prev.source === 'demo' || prev.source === 'edited' ? 'edited' : 'pasted'
      return { ...s, [side]: { text, source, status: source === 'edited' ? undefined : prev.status } }
    })
    bump()
  }
  const editExpectation = (v: string) => { setExpectation(v); bump() }

  const requestExample = (name: string) => {
    if (draftDirty) setPending({ kind: 'example', name })
    else loadExample(name)
  }
  const reset = () => {
    setSnap({ before: EMPTY, after: EMPTY }); setExpectation(''); setInterp({ state: 'idle' }); setDraft(null)
    setRun({ state: 'idle' }); setManual(false); setPending(null); setLoading(null); bump()
    setParams({ mode: 'paste' }, { replace: true })
    setAnnounce('Workspace cleared.')
    document.getElementById('editor-before')?.focus()
  }

  // ------------------------------------------------------------------ interpret
  /** `answer` replies to the agent's clarifying question inside the same OpenMinion session. */
  const interpret = async (answer?: string) => {
    if (!canInterpret) return
    interpAbort.current?.abort()
    const ctl = new AbortController()
    interpAbort.current = ctl
    const rev = revRef.current
    setInterp({ state: 'loading', revision: rev })
    setManual(false)
    setAnnounce('Interpreting your expectation with OpenMinion…')
    const sessionId = answer && interp.state === 'done' && interp.data.kind === 'clarify' ? interp.data.sessionId : undefined
    try {
      const data = await api.interpret({ expectation: expectation.trim().slice(0, 500), fields, revision: rev, ...(answer ? { answer, confirmedField: answer } : {}), ...(sessionId ? { sessionId } : {}) }, ctl.signal)
      if (data.revision !== revRef.current) return // a newer draft exists; drop the late answer
      setInterp({ state: 'done', data, revision: rev })
      if (data.kind === 'rule') {
        setDraft({ rule: data.rule, origin: 'model', revision: rev, meta: { tool: data.tool, durationMs: data.durationMs, requestId: data.requestId, model: data.model, agent: data.agent } })
        setAnnounce(`Proposed rule: ${data.summary} Review it, then Confirm and run.`)
      } else {
        setDraft(null)
        setAnnounce(`The agent needs one answer: ${data.question}`)
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      const err = e as ApiError
      if (rev !== revRef.current) return
      setInterp({ state: 'error', error: err, revision: rev })
      if (err.retryAfter) setRetryIn(err.retryAfter)
      setAnnounce(`Interpretation failed. ${err.message}`)
    }
  }

  useEffect(() => {
    if (retryIn <= 0) return
    const t = window.setTimeout(() => setRetryIn((n) => n - 1), 1000)
    return () => clearTimeout(t)
  }, [retryIn])

  // ------------------------------------------------------------------ run
  const ruleFresh = draft !== null && draft.revision === revision
  const runFresh = run.state === 'done' && run.data.revision === revision && draft !== null && JSON.stringify(run.rule) === JSON.stringify(draft.rule)
  const stale = run.state === 'done' && !runFresh

  const confirmAndRun = () => {
    if (!draft || !ruleFresh) return
    void execute(draft.rule)
  }

  /** The user explicitly confirms the same rule again for the edited data (no model call). */
  const rerunSameRule = () => {
    if (!draft || !inputsValid) return
    setDraft({ ...draft, revision: revRef.current })
    void execute(draft.rule)
  }

  /** Demo helper: set each failing After item to the expected value, so the verdict can flip. */
  const fixableCount = run.state === 'done' && run.rule.op === 'equals' ? run.data.after.evidence.length : 0
  const fixAfter = () => {
    if (run.state !== 'done' || run.rule.op !== 'equals' || parsed.after.state !== 'valid') return
    const rule = run.rule
    const items = parsed.after.value.map((item) => ({ ...item }))
    for (const ev of run.data.after.evidence) if (items[ev.index]) items[ev.index][rule.field] = rule.value
    editSide('after', JSON.stringify(items, null, 2))
    setAnnounce(`Changed ${run.data.after.evidence.length} item(s) in After so "${rule.field}" equals ${JSON.stringify(rule.value)}. The old result is now out of date.`)
  }

  const execute = async (rule: Rule) => {
    if (!inputsValid || parsed.before.state !== 'valid' || parsed.after.state !== 'valid') return
    const rev = revRef.current
    setRun({ state: 'loading' })
    setAnnounce('Running the confirmed rule on both snapshots…')
    try {
      const data = await api.run({ before: parsed.before.value, after: parsed.after.value, rule, revision: rev })
      if (data.revision !== revRef.current) return
      setRun({ state: 'done', data, rule })
      setCopy('idle'); setAnchor({ state: 'idle' })
      setAnnounce(`${data.verdict}. Before ${data.before.passed} of ${data.before.total} passed. After ${data.after.passed} of ${data.after.total} passed.`)
      requestAnimationFrame(() => {
        resultsRef.current?.focus({ preventScroll: true })
        resultsRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
      })
    } catch (e) {
      setRun({ state: 'error', error: e as ApiError })
      setAnnounce(`Run failed. ${(e as ApiError).message}`)
    }
  }

  const copyReport = async () => {
    if (!runFresh || run.state !== 'done') return
    try {
      await navigator.clipboard.writeText(run.data.report)
      setCopy('ok')
      setAnnounce('Report copied as Markdown.')
      window.setTimeout(() => setCopy((c) => (c === 'ok' ? 'idle' : c)), 2400)
    } catch {
      setCopy('fallback')
      setAnnounce('Clipboard access was blocked. The report is shown below; select it and copy.')
    }
  }

  const anchorReceipt = async () => {
    if (run.state !== 'done' || !runFresh) return
    setAnchor({ state: 'loading' })
    try {
      const data = await api.anchor(run.data.reportHash)
      setAnchor({ state: 'done', data })
      setAnnounce(data.alreadyAnchored ? 'This result is already recorded on-chain.' : 'Receipt anchored on Arbitrum Sepolia.')
    } catch (e) {
      setAnchor({ state: 'error', message: (e as ApiError).message })
    }
  }

  // ------------------------------------------------------------------ primary action
  type Step = 'responses' | 'rule' | 'results'
  const step: Step = runFresh ? 'results' : ruleFresh ? 'rule' : 'responses'
  const primary = (() => {
    if (step === 'results') return { label: copy === 'ok' ? 'Copied' : 'Copy report', icon: copy === 'ok' ? Check : ClipboardCopy, onClick: copyReport, disabled: false, busy: false }
    if (step === 'rule') return { label: 'Confirm & run', icon: ListChecks, onClick: confirmAndRun, disabled: run.state === 'loading', busy: run.state === 'loading' }
    return { label: 'Interpret rule', icon: Sparkles, onClick: () => interpret(), disabled: !canInterpret || interp.state === 'loading' || retryIn > 0, busy: interp.state === 'loading' }
  })()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (!primary.disabled) primary.onClick() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const disabledReason = !inputsValid
    ? parsed.before.state === 'empty' || parsed.after.state === 'empty' ? 'Add both responses to continue.' : 'Fix the highlighted response to continue.'
    : tooManyFields ? 'Use at most 100 distinct fields across both responses.'
    : !expectation.trim() ? 'Write one expectation to continue.' : expectation.length > 500 ? 'Keep the expectation under 500 characters.' : ''

  // ------------------------------------------------------------------ guide (what is happening + one next action)
  const isExample = snap.before.source === 'demo' || snap.before.source === 'edited' || snap.after.source === 'edited'
  const guide: GuideState = (() => {
    if (run.state === 'loading') return { step: 3, tone: 'mint', icon: ListChecks, busy: true, title: 'Checking every item on both sides…', body: 'Plain Python applies your confirmed rule to the Before and After responses. No AI is involved in this step.' }
    if (run.state === 'done' && runFresh) {
      const v = run.data.verdict
      const bad = v === 'Regression detected' || v === 'Fails in both versions'
      return {
        step: 4, tone: bad ? 'coral' : v === 'Inconclusive' ? 'amber' : 'mint', icon: verdictIcon(v), title: v,
        body: <>{plainSummary(run.data)}{fixableCount > 0 && isExample && <> <b>Try the fix:</b> correct the failing item{fixableCount > 1 ? 's' : ''} and watch the verdict change.</>}</>,
        actions: <>
          {fixableCount > 0 && <button className="btn btn-mint" onClick={fixAfter}><Wand2 aria-hidden="true" /> Fix {fixableCount === 1 ? 'the failing item' : `${fixableCount} failing items`}</button>}
          <button className={`btn ${fixableCount > 0 ? 'btn-ghost' : 'btn-mint'}`} onClick={copyReport}>{copy === 'ok' ? <Check aria-hidden="true" /> : <ClipboardCopy aria-hidden="true" />} {copy === 'ok' ? 'Copied' : 'Copy PR report'}</button>
        </>,
      }
    }
    if (stale && draft) return {
      step: 3, tone: 'amber', icon: TriangleAlert, title: 'You changed the data, so the old verdict is out of date',
      body: <>Oryn never shows a result for data it did not check. Run the same rule again (<span className="mono">{ruleExact(draft.rule)}</span>), or ask the agent to interpret your sentence again.</>,
      actions: <>
        <button className="btn btn-mint" onClick={rerunSameRule} disabled={!inputsValid}><RotateCcw aria-hidden="true" /> Re-run same rule</button>
        <button className="btn btn-ghost" onClick={() => interpret()} disabled={!canInterpret || retryIn > 0 || interp.state === 'loading'}><Sparkles aria-hidden="true" /> Interpret again</button>
      </>,
    }
    if (interp.state === 'loading') return { step: 2, tone: 'mint', icon: Sparkles, busy: true, title: 'The OpenMinion agent is reading your sentence…', body: <>It sees only your expectation and the {fields.length} field names with their types — never the values. Usually 5–15 seconds.</> }
    if (interp.state === 'error' && interp.revision === revision) {
      const quota = interp.error.status === 429
      return {
        step: 2, tone: 'amber', icon: TriangleAlert,
        title: quota ? 'The AI quota is cooling down' : interp.error.status === 504 ? 'The model took too long' : 'The model could not answer this time',
        body: quota
          ? <>The free model tier allows about one interpretation per minute.{retryIn > 0 ? <> Retry in <b className="tabular">{retryIn}s</b>, or</> : ' Retry now, or'} pick the rule yourself — the check itself never needs AI.</>
          : <>{interp.error.message} Your draft is safe. Retry, or pick the rule yourself.</>,
        actions: <>
          <button className="btn btn-mint" onClick={() => interpret()} disabled={retryIn > 0}><RotateCcw aria-hidden="true" /> {retryIn > 0 ? `Retry in ${retryIn}s` : 'Retry'}</button>
          <button className="btn btn-ghost" onClick={() => setManual(true)}><Wand2 aria-hidden="true" /> Choose rule myself</button>
        </>,
      }
    }
    if (interp.state === 'done' && interp.data.kind === 'clarify' && interp.revision === revision) return {
      step: 2, tone: 'amber', icon: CircleHelp, title: 'The agent needs one answer',
      body: <>“{interp.data.question}” Pick a field in the panel on the right, or rewrite your sentence.</>,
    }
    if (draft && ruleFresh) return {
      step: 3, tone: 'mint', icon: ListChecks, title: 'Check the rule, then run it',
      body: <>{draft.origin === 'model' ? (draft.meta?.agent?.approvalGate === 'held' ? "OpenMinion's approval gate is holding the agent's proposal" : 'The agent proposed') : 'You chose'}: <b>{ruleHuman(draft.rule)}</b> Nothing runs until you confirm. You can change the field, check or value on the right first.</>,
      actions: <button className="btn btn-mint" onClick={confirmAndRun}><ListChecks aria-hidden="true" /> Confirm &amp; run</button>,
    }
    if (inputsValid && !expectation.trim()) return {
      step: 2, tone: 'neutral', icon: Sparkles, title: 'Write what should always be true',
      body: <>One sentence in plain English, e.g. <i>“Every returned task must be completed.”</i></>,
      actions: <button className="btn btn-mint" onClick={() => expectationRef.current?.focus()}>Write expectation</button>,
    }
    if (inputsValid) return {
      step: 2, tone: 'neutral', icon: Sparkles,
      title: isExample ? 'Both responses returned HTTP 200 — but are they still right?' : 'Turn your sentence into a strict rule',
      body: <>Your expectation: <b>“{expectation.trim()}”</b> Press <b>Interpret rule</b>: the OpenMinion agent proposes one exact check, and you confirm it before anything runs.</>,
      actions: <button className="btn btn-mint" onClick={() => interpret()} disabled={!canInterpret}><Sparkles aria-hidden="true" /> Interpret rule</button>,
    }
    return {
      step: 1, tone: 'neutral', icon: FileJson, title: 'Does your API still behave after a change?',
      body: <>Oryn compares two JSON responses from the same endpoint — <b>Before</b> and <b>After</b> a change — against one rule written in plain English. Both can return HTTP 200 and still break. Start with the ready-made example, or paste your own arrays below.</>,
      actions: <>
        <button className="btn btn-mint" onClick={() => requestExample('tasks')} disabled={loading !== null && !loading.error}><FileJson aria-hidden="true" /> Load Task #42 example</button>
        <button className="btn btn-ghost" onClick={() => document.getElementById('editor-before')?.focus()}>Paste my own</button>
      </>,
    }
  })()

  // ------------------------------------------------------------------ render
  return (
    <div className="ws">
      <a className="skip" href="#ws-main">Skip to workspace</a>
      <header className="ws-top">
        <Link to="/" className="ws-brand" aria-label="Back to the Oryn landing page"><Mark size={18} /> ORYN</Link>
        <div className="ws-src" aria-live="off">
          <FileJson aria-hidden="true" />
          <span>{snap.before.source === 'demo' || snap.before.source === 'edited' ? `Example: ${EXAMPLES[example ?? 'tasks']?.title ?? 'Task #42'}` : 'Your responses'}</span>
          <span className="ws-src-hint">Draft lives in this tab only</span>
        </div>
        <div className="ws-top-end">
          <span className={`model-pill ${cfg?.model.configured ? 'is-on' : 'is-off'}`} title={cfg?.model.sdk}>
            <i aria-hidden="true" />
            {cfg === null ? 'Checking model…' : cfg.model.configured ? `${cfg.model.name ?? 'Model'} · OpenMinion` : 'Model offline'}
          </span>
          <div className="menu-wrap">
            <details className="menu">
              <summary className="btn btn-ghost">Load example <ChevronDown aria-hidden="true" /></summary>
              <div className="menu-list" role="menu">
                <button role="menuitem" onClick={(e) => { (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; requestExample('tasks') }}>Task #42 · completed flag</button>
                <button role="menuitem" onClick={(e) => { (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; requestExample('orders') }}>Orders · paid vs pending</button>
              </div>
            </details>
          </div>
          <button className="btn btn-ghost" onClick={() => (draftDirty ? setPending({ kind: 'reset' }) : reset())}><RotateCcw aria-hidden="true" /> <span className="hide-sm">Reset</span></button>
        </div>
      </header>

      <div className="ws-shell">
        <nav className="ws-rail" aria-label="Workspace stages">
          {([['responses', FileJson, 'Responses', '#ws-responses'], ['rule', Wand2, 'Confirm rule', '#ws-rule'], ['results', ListChecks, 'Results', '#ws-results']] as const).map(([k, Icon, label, href]) => (
            <a key={k} href={href} className={step === k ? 'is-active' : ''} aria-current={step === k ? 'step' : undefined} title={label}>
              <Icon aria-hidden="true" /><span className="sr-only">{label}</span>
            </a>
          ))}
          <Link to="/" className="ws-rail-back" title="Back to landing"><ArrowLeft aria-hidden="true" /><span className="sr-only">Back to landing</span></Link>
        </nav>

        <main id="ws-main" className="ws-main">
          <div className="sr-only" role="status" aria-live="polite">{announce}</div>

          {pending && (
            <div className="confirm-bar" role="alertdialog" aria-labelledby="confirm-text">
              <TriangleAlert aria-hidden="true" />
              <p id="confirm-text">{pending.kind === 'reset' ? 'Clear both responses, the expectation and any results?' : `Replace your current draft with the ${EXAMPLES[pending.name].title} example?`}</p>
              <button className="btn btn-mint" onClick={() => (pending.kind === 'reset' ? reset() : loadExample(pending.name))} autoFocus>{pending.kind === 'reset' ? 'Clear draft' : 'Replace draft'}</button>
              <button className="btn btn-quiet" onClick={() => setPending(null)}>Keep my draft</button>
            </div>
          )}

          <Guide state={guide} />

          {/* ---------------------------------------------------------- request bar */}
          <form className="ws-bar" onSubmit={(e) => { e.preventDefault(); if (!primary.disabled) primary.onClick() }}>
            <label htmlFor="expectation" className="ws-bar-label mono">EXPECT</label>
            <input
              id="expectation"
              ref={expectationRef}
              className="ws-bar-input"
              value={expectation}
              onChange={(e) => editExpectation(e.target.value)}
              placeholder="Every returned task must be completed."
              maxLength={600}
              autoComplete="off"
              aria-describedby="bar-hint"
              aria-invalid={expectation.length > 500 || undefined}
            />
            <button type="submit" className={`btn btn-mint ws-primary step-${step}`} disabled={primary.disabled} aria-describedby="bar-hint">
              {primary.busy ? <Loader2 className="spin" aria-hidden="true" /> : <primary.icon aria-hidden="true" />}
              {primary.busy ? (step === 'rule' ? 'Running…' : 'Interpreting…') : primary.label}
              <kbd className="hide-sm">Ctrl ↵</kbd>
            </button>
          </form>
          <p id="bar-hint" className="ws-hint">
            {disabledReason || (step === 'responses' ? 'Describe one condition every item should meet. Closing or refreshing this tab ends the draft.' : step === 'rule' ? 'Check the proposed rule on the right, correct it if needed, then confirm.' : 'Results are current. Edit anything to start a new check.')}
            <span className="ws-hint-count tabular">{expectation.length}/500</span>
          </p>
          {(interp.state === 'loading' || run.state === 'loading') && <div className="ws-progress" aria-hidden="true"><span /></div>}


          {loading && (
            <div className={`load-bar ${loading.error ? 'is-error' : ''}`} role={loading.error ? 'alert' : 'status'}>
              {loading.error ? <TriangleAlert aria-hidden="true" /> : <Loader2 className="spin" aria-hidden="true" />}
              <span>{loading.error ?? `Fetching both responses from /api/demo/${loading.name}…`}</span>
              {loading.error && <button className="btn btn-ghost" onClick={() => loadExample(loading.name)}><RotateCcw aria-hidden="true" /> Retry load</button>}
            </div>
          )}

          <div className="ws-grid">
            {/* -------------------------------------------------------- editors */}
            <section id="ws-responses" className="ws-editors" aria-label="Responses">
              {(['before', 'after'] as const).map((side) => {
                const p = parsed[side]
                const s = snap[side]
                return (
                  <div key={side} className={`pane ${p.state === 'invalid' ? 'is-invalid' : ''}`}>
                    <div className="pane-head">
                      <div className="pane-title">
                        <h2>{side === 'before' ? 'Before' : 'After'}</h2>
                        <span className="pane-role">{side === 'before' ? 'old version' : 'new version'}</span>
                      </div>
                      <span className={`pane-src src-${s.source}`}>{sourceLabel(s, p)}</span>
                      <div className="pane-tools">
                        <button className="icon-btn" onClick={() => { try { editSide(side, JSON.stringify(JSON.parse(s.text), null, 2)) } catch { /* invalid: leave as is */ } }} disabled={p.state !== 'valid'} title="Format JSON"><Wand2 aria-hidden="true" /><span className="sr-only">Format {side}</span></button>
                        <button className="icon-btn" onClick={() => editSide(side, '')} disabled={!s.text} title="Clear"><Eraser aria-hidden="true" /><span className="sr-only">Clear {side}</span></button>
                      </div>
                    </div>
                    {s.endpoint && s.source === 'demo' && <div className="pane-endpoint mono"><Link2 aria-hidden="true" />GET {s.endpoint}</div>}
                    <JsonEditor
                      id={`editor-${side}`}
                      label={`${side === 'before' ? 'Before' : 'After'} response JSON`}
                      value={s.text}
                      onChange={(v) => editSide(side, v)}
                      placeholder={side === 'before' ? 'Paste the baseline response: a JSON array of flat objects.\n\n[{"id": 41, "completed": true}]' : 'Paste the candidate response to compare.\n\n[{"id": 41, "completed": false}]'}
                      invalid={p.state === 'invalid'}
                      invalidLine={p.state === 'invalid' ? p.line : undefined}
                      describedBy={`${side}-msg`}
                    />
                    <p id={`${side}-msg`} className={`pane-msg ${p.state === 'invalid' ? 'is-error' : ''}`} role={p.state === 'invalid' ? 'alert' : undefined}>
                      {p.state === 'invalid' ? <>{p.message}{p.line ? ` Line ${p.line}, column ${p.column}.` : ''}</> : p.state === 'empty' ? 'Up to 500 flat objects, 128 KiB.' : `${p.fields.size} field${p.fields.size === 1 ? '' : 's'}: ${[...p.fields.keys()].slice(0, 6).join(', ')}${p.fields.size > 6 ? '…' : ''}`}
                    </p>
                  </div>
                )
              })}
            </section>

            {/* -------------------------------------------------------- rule panel */}
            <aside id="ws-rule" className="ws-rule" aria-labelledby="rule-h">
              <div className="rule-head">
                <h2 id="rule-h">Confirm rule</h2>
                {!manual && <button className="btn btn-quiet" onClick={() => setManual(true)} disabled={!inputsValid}>Choose manually</button>}
              </div>

              {manual ? (
                <ManualRule fields={fields} initial={draft?.rule} onCancel={() => setManual(false)} onUse={(rule) => { setDraft({ rule, origin: 'manual', revision: revRef.current }); setInterp({ state: 'idle' }); setManual(false); setAnnounce(`Rule set manually: ${ruleHuman(rule)}`) }} />
              ) : interp.state === 'loading' ? (
                <div className="rule-loading" aria-hidden="true">
                  <p><Sparkles /> OpenMinion is reading your sentence and the {fields.length} field names…</p>
                  <span className="sk" /><span className="sk sk-2" /><span className="sk sk-3" />
                </div>
              ) : interp.state === 'error' && interp.revision === revision ? (
                <div className="rule-error" role="alert">
                  <TriangleAlert aria-hidden="true" />
                  <div>
                    <p className="rule-error-t">{interp.error.status === 429 ? 'Quota reached' : interp.error.status === 504 ? 'The model timed out' : interp.error.status === 503 ? 'Model unavailable' : interp.error.status === 0 ? 'Server unreachable' : 'Could not interpret'}</p>
                    <p>{interp.error.message}</p>
                    {interp.error.requestId && <p className="req mono">request {interp.error.requestId}</p>}
                    <div className="row">
                      <button className="btn btn-ghost" onClick={() => interpret()} disabled={retryIn > 0}><RotateCcw aria-hidden="true" /> {retryIn > 0 ? `Retry in ${retryIn}s` : 'Retry'}</button>
                      <button className="btn btn-quiet" onClick={() => setManual(true)}>Choose rule manually</button>
                    </div>
                  </div>
                </div>
              ) : interp.state === 'done' && interp.data.kind === 'clarify' && interp.revision === revision ? (
                <div className="rule-clarify" role="group" aria-labelledby="clarify-q">
                  <p className="clarify-tag"><CircleHelp aria-hidden="true" /> One question</p>
                  <p id="clarify-q" className="clarify-q">{interp.data.question}</p>
                  <div className="clarify-opts">
                    {interp.data.options.map((o) => (
                      <button key={o} className="opt mono" onClick={() => interpret(o)}>{o}</button>
                    ))}
                  </div>
                  <button className="btn btn-quiet" onClick={() => expectationRef.current?.focus()}>Edit expectation instead</button>
                </div>
              ) : draft ? (
                <ProposedRule
                  draft={draft}
                  fresh={ruleFresh}
                  fields={fields}
                  onChange={(rule) => setDraft({ ...draft, rule })}
                  onConfirm={confirmAndRun}
                  running={run.state === 'loading'}
                  onReinterpret={() => interpret()}
                  ran={runFresh}
                  canInterpret={canInterpret}
                />
              ) : (
                <div className="rule-empty">
                  <ol>
                    <li className={inputsValid ? 'ok' : ''}><span>{inputsValid ? <Check aria-hidden="true" /> : '1'}</span>Add Before and After responses</li>
                    <li className={expectation.trim() ? 'ok' : ''}><span>{expectation.trim() ? <Check aria-hidden="true" /> : '2'}</span>Write one expectation above</li>
                    <li><span>3</span>Press Interpret rule <kbd>Ctrl ↵</kbd></li>
                  </ol>
                  <p className="privacy"><ShieldCheck aria-hidden="true" /> Only your expectation and field names with their types are sent to the model. Values stay out of the prompt.</p>
                </div>
              )}
            </aside>

            {/* -------------------------------------------------------- results */}
            <section id="ws-results" className="ws-results" aria-labelledby="results-h">
              <h2 id="results-h" ref={resultsRef} tabIndex={-1}>Results</h2>
              {run.state === 'done' ? (
                <>
                  <ResultPanel
                    result={run.data}
                    stale={stale}
                    live
                    actions={
                      <>
                        <button className="btn btn-quiet" onClick={copyReport} disabled={!runFresh}>
                          {copy === 'ok' ? <Check aria-hidden="true" /> : <ClipboardCopy aria-hidden="true" />} {copy === 'ok' ? 'Copied' : 'Copy report'}
                        </button>
                        {cfg?.anchor.enabled && (
                          <button className="btn btn-quiet" onClick={anchorReceipt} disabled={!runFresh || anchor.state === 'loading' || anchor.state === 'done'}>
                            {anchor.state === 'loading' ? <Loader2 className="spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />} Anchor on-chain
                          </button>
                        )}
                      </>
                    }
                  />
                  {stale && <p className="stale-note" role="status"><TriangleAlert aria-hidden="true" /> These results belong to an earlier draft. Interpret and confirm again to refresh them; Copy report is off until then.</p>}
                  {copy === 'fallback' && (
                    <div className="copy-fallback">
                      <label htmlFor="report-text">Clipboard was blocked. Select the report and copy it:</label>
                      <textarea id="report-text" className="mono" readOnly value={run.data.report} rows={6} onFocus={(e) => e.currentTarget.select()} autoFocus />
                    </div>
                  )}
                  {anchor.state === 'done' && (
                    <p className="anchor-ok"><ShieldCheck aria-hidden="true" /> {anchor.data.alreadyAnchored ? <>This exact result (same report hash) is already recorded on {cfg?.anchor.network}. No new transaction was needed.</> : <>Receipt anchored on {cfg?.anchor.network}.</>} <a href={anchor.data.explorerUrl} target="_blank" rel="noreferrer">{anchor.data.txHash ? "View transaction" : "View contract"}</a></p>
                  )}
                  {anchor.state === 'error' && <p className="anchor-err" role="alert">{anchor.message}</p>}
                  <p className="run-meta mono">request {run.data.requestId} · {run.data.durationMs.toFixed(2)} ms · rule {ruleExact(run.data.rule)}</p>
                </>
              ) : run.state === 'error' ? (
                <div className="rule-error" role="alert">
                  <TriangleAlert aria-hidden="true" />
                  <div>
                    <p className="rule-error-t">The run did not complete</p>
                    <p>{run.error.message}</p>
                    <div className="row"><button className="btn btn-ghost" onClick={confirmAndRun} disabled={!ruleFresh}><RotateCcw aria-hidden="true" /> Retry run</button></div>
                  </div>
                </div>
              ) : (
                <div className="results-empty">
                  <dl>
                    <div><dt>Interpret rule</dt><dd><kbd>Ctrl</kbd><kbd>↵</kbd></dd></div>
                    <div><dt>Indent in editor</dt><dd><kbd>Tab</kbd></dd></div>
                    <div><dt>Leave editor</dt><dd><kbd>Esc</kbd><kbd>Tab</kbd></dd></div>
                  </dl>
                  <p>No verdict yet. Results appear here only after a confirmed run.</p>
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  )
}

function RuleFields({ rule, fields, onChange, idPrefix }: { rule: Rule; fields: { name: string; types: JsonType[] }[]; onChange: (r: Rule) => void; idPrefix: string }) {
  const [literal, setLiteral] = useState(rule.op === 'equals' ? JSON.stringify(rule.value) : 'true')
  useEffect(() => {
    // Sync only when the rule changed from outside (new proposal), not while the user types.
    if (rule.op !== 'equals') return
    setLiteral((cur) => { const l = parseLiteral(cur); return l.ok && l.value === rule.value ? cur : JSON.stringify(rule.value) })
  }, [rule])
  const names = fields.map((f) => f.name)
  const allNames = names.includes(rule.field) ? names : [rule.field, ...names]
  const setOp = (op: Rule['op']) => {
    if (op === 'exists') onChange({ op, field: rule.field })
    else if (op === 'type') onChange({ op, field: rule.field, type: (fields.find((f) => f.name === rule.field)?.types[0] ?? 'string') })
    else { const lit = parseLiteral(literal); onChange({ op, field: rule.field, value: lit.ok ? lit.value : true }) }
  }
  const lit = parseLiteral(literal)
  return (
    <div className="rule-fields">
      <label htmlFor={`${idPrefix}-field`}>Field</label>
      <select id={`${idPrefix}-field`} className="mono" value={rule.field} onChange={(e) => onChange({ ...rule, field: e.target.value } as Rule)}>
        {allNames.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <label htmlFor={`${idPrefix}-op`}>Check</label>
      <select id={`${idPrefix}-op`} className="mono" value={rule.op} onChange={(e) => setOp(e.target.value as Rule['op'])}>
        <option value="exists">exists</option>
        <option value="type">type</option>
        <option value="equals">equals</option>
      </select>
      {rule.op === 'type' && (
        <>
          <label htmlFor={`${idPrefix}-type`}>Type</label>
          <select id={`${idPrefix}-type`} className="mono" value={rule.type} onChange={(e) => onChange({ ...rule, type: e.target.value as JsonType })}>
            {['string', 'number', 'boolean', 'null'].map((t) => <option key={t}>{t}</option>)}
          </select>
        </>
      )}
      {rule.op === 'equals' && (
        <>
          <label htmlFor={`${idPrefix}-value`}>Value <span className="muted">JSON scalar</span></label>
          <input
            id={`${idPrefix}-value`}
            className="mono"
            value={literal}
            onChange={(e) => { setLiteral(e.target.value); const l = parseLiteral(e.target.value); if (l.ok) onChange({ ...rule, value: l.value }) }}
            aria-invalid={!lit.ok || undefined}
            aria-describedby={`${idPrefix}-value-hint`}
          />
          <span id={`${idPrefix}-value-hint`} className="field-hint">{lit.ok ? `${lit.value === null ? 'null' : typeof lit.value}: ${JSON.stringify(lit.value)}` : 'Enter true, false, null, a number or text.'}</span>
        </>
      )}
    </div>
  )
}

function ProposedRule({ draft, fresh, fields, onChange, onConfirm, running, onReinterpret, canInterpret, ran = false }: {
  ran?: boolean
  draft: RuleSource; fresh: boolean; fields: { name: string; types: JsonType[] }[]; onChange: (r: Rule) => void; onConfirm: () => void; running: boolean; onReinterpret: () => void; canInterpret: boolean
}) {
  return (
    <div className={`rule-card ${fresh ? '' : 'is-stale'}`}>
      <p className="rule-origin">
        {draft.origin === 'model'
          ? <><Sparkles aria-hidden="true" /> Proposed by OpenMinion{draft.meta?.tool ? <> · <span className="mono">{draft.meta.tool}</span></> : null}{draft.meta?.durationMs ? <> · {(draft.meta.durationMs / 1000).toFixed(1)} s</> : null}</>
          : <><Wand2 aria-hidden="true" /> Chosen manually · no model call</>}
      </p>
      <p className="rule-human">{ruleHuman(draft.rule)}</p>
      <p className="rule-exact mono" aria-label="Exact rule">{JSON.stringify(draft.rule)}</p>
      <RuleFields rule={draft.rule} fields={fields} onChange={onChange} idPrefix="proposal" />
      {fresh && ran ? (
        <p className="rule-ran" role="status"><Check aria-hidden="true" /> Confirmed and checked on both responses. Change the rule above to try another check.</p>
      ) : fresh ? (
        <button className="btn btn-mint rule-confirm" onClick={onConfirm} disabled={running}>
          {running ? <Loader2 className="spin" aria-hidden="true" /> : <ListChecks aria-hidden="true" />} {running ? 'Running…' : 'Confirm & run'}
        </button>
      ) : (
        <div className="rule-stale" role="status">
          <p><TriangleAlert aria-hidden="true" /> Your responses or expectation changed. Interpret again before running.</p>
          <button className="btn btn-ghost" onClick={onReinterpret} disabled={!canInterpret}><Sparkles aria-hidden="true" /> Interpret again</button>
        </div>
      )}
      {draft.meta?.agent && <AgentRunFacts run={draft.meta.agent} />}
      {draft.meta?.requestId && <p className="req mono">request {draft.meta.requestId}{draft.meta.model ? ` · ${draft.meta.model}` : ''}</p>}
    </div>
  )
}

/** What the OpenMinion SDK did for this proposal, in plain words (diagnostics building block). */
function AgentRunFacts({ run }: { run: AgentRun }) {
  const s = run.stats
  return (
    <details className="agent-facts">
      <summary>How OpenMinion produced this</summary>
      <ul>
        <li>
          <b>Approval gate:</b>{' '}
          {run.approvalGate === 'held'
            ? <>the agent's proposal was paused by OpenMinion's action policy (<span className="mono">{run.approvalId}</span>) and waits for you. Nothing runs until you confirm.</>
            : 'not needed for this answer.'}
        </li>
        <li><b>Session:</b> {run.session === 'continued' ? 'continued the session in which the agent asked its question, so it remembered the question.' : 'a fresh, isolated session for this sentence.'}</li>
        <li><b>Permissions:</b> asking you a question is read-only; proposing a rule is an action that needs approval.</li>
        {s && (s.llm_calls !== undefined || s.input_tokens !== undefined) && (
          <li><b>Run:</b> {s.llm_calls ?? '?'} model call{s.llm_calls === 1 ? '' : 's'}, {s.input_tokens ? `${(s.input_tokens / 1000).toFixed(1)}K` : '?'} input tokens, {s.tool_calls ?? 0} tool executed.</li>
        )}
        {run.runState && <li><b>Run state:</b> <span className="mono">{run.runState}</span></li>}
      </ul>
    </details>
  )
}

function ManualRule({ fields, initial, onUse, onCancel }: { fields: { name: string; types: JsonType[] }[]; initial?: Rule; onUse: (r: Rule) => void; onCancel: () => void }) {
  const first = fields.find((f) => f.types.includes('boolean')) ?? fields[0]
  const [rule, setRule] = useState<Rule>(initial ?? (first ? { op: 'equals', field: first.name, value: first.types.includes('boolean') ? true : null } : { op: 'exists', field: '' }))
  if (!fields.length) return <p className="rule-empty-msg">Add valid responses first so Oryn can list the fields.</p>
  return (
    <div className="rule-card">
      <p className="rule-origin"><Wand2 aria-hidden="true" /> Choose the rule yourself. No model call.</p>
      <p className="rule-human">{ruleHuman(rule)}</p>
      <RuleFields rule={rule} fields={fields} onChange={setRule} idPrefix="manual" />
      <div className="row">
        <button className="btn btn-mint" onClick={() => onUse(rule)} disabled={!rule.field}><Check aria-hidden="true" /> Use this rule</button>
        <button className="btn btn-quiet" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
