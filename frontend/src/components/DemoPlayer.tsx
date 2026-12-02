import { LoaderCircle, Pause, Play, RotateCcw, ShieldCheck, Wand2 } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Rule } from '../lib/types'
import { usePrefersReducedMotion, useVisible } from './motion'
import { ResultPanel, type ResultLike } from './ResultPanel'

const RULE: Rule = { op: 'equals', field: 'completed', value: true }

/** Static copy of the Task #42 run: the landing demo never calls the model or the API. */
const TASK_42: ResultLike = {
  rule: RULE,
  verdict: 'Regression detected',
  before: { total: 2, passed: 2, failed: 0, status: 'Pass', evidence: [], truncated: 0 },
  after: {
    total: 2, passed: 1, failed: 1, status: 'Fail', truncated: 0,
    evidence: [{ index: 1, path: '/1/completed', reason: 'value mismatch', expected: true, actual: false, id: 42 }],
  },
  durationMs: 0.4,
}
const TASK_42_FIXED: ResultLike = {
  rule: RULE,
  verdict: 'Expectation preserved',
  before: TASK_42.before,
  after: { total: 2, passed: 2, failed: 0, status: 'Pass', evidence: [], truncated: 0 },
  durationMs: 0.3,
}

const SENTENCE = 'Every returned task must be completed.'
const CHAPTERS = [
  { title: 'Describe', text: 'Write what must stay true, in plain English.', start: 0 },
  { title: 'Propose', text: 'An OpenMinion agent turns it into one strict rule. It sees field names and types, never values.', start: 2800 },
  { title: 'Confirm', text: 'The agent’s approval gate holds the rule until you confirm it.', start: 5600 },
  { title: 'Evidence', text: 'Both responses are checked. Each failing item comes back with its exact JSON path.', start: 8000 },
  { title: 'Fix and rerun', text: 'Fix the value and run the same rule again. The old verdict stays marked out of date until you do.', start: 12800 },
]
const END = 18600
const TICK = 50
const between = (t: number, a: number, b: number) => t >= a && t < b

type Spot = 'input' | 'confirm' | 'value'
type Pt = { x: number; y: number }

function Json({ side, hot, value, valueRef }: { side: 'before' | 'after'; hot: '' | 'is-pass' | 'is-fail'; value: 'true' | 'false' | 'struck'; valueRef?: RefObject<HTMLElement | null> }) {
  return (
    <pre className="mini-json" aria-hidden="true">
      <span className="ln">1</span>[{'\n'}
      <span className="ln">2</span>{'  { '}<i className="k">"id"</i>: <i className="n">41</i>, <i className="k">"completed"</i>: <i className="b">true</i>{' },\n'}
      <span className={`ln-row ${hot}`}>
        <span className="ln">3</span>{'  { '}<i className="k">"id"</i>: <i className="n">42</i>, <i className="k">"completed"</i>:{' '}
        <i ref={valueRef} className={`b ${value === 'true' ? (side === 'after' ? 'is-edited' : '') : 'b-f'} ${value === 'struck' ? 'is-struck' : ''}`}>
          {value === 'true' ? 'true' : 'false'}
        </i>{' }'}
      </span>{'\n'}
      <span className="ln">4</span>]
    </pre>
  )
}

export function DemoPlayer() {
  const reduced = usePrefersReducedMotion()
  const [wrapRef, visible] = useVisible<HTMLDivElement>('0px 0px -15% 0px')
  const [t, setT] = useState(reduced ? 12000 : 0)
  const [playing, setPlaying] = useState(!reduced)
  const frameRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLDivElement>(null)
  const confirmRef = useRef<HTMLSpanElement>(null)
  const valueRef = useRef<HTMLElement>(null)
  const [spots, setSpots] = useState<Record<Spot, Pt>>({ input: { x: 0, y: 0 }, confirm: { x: 0, y: 0 }, value: { x: 0, y: 0 } })

  const active = playing && !reduced
  useEffect(() => {
    if (!active || !visible) return
    const id = window.setInterval(() => setT((v) => (v + TICK) % END), TICK)
    return () => window.clearInterval(id)
  }, [active, visible])

  // Where the pointer goes: measured, so it lands on the real button at every width.
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const measure = () => {
      const f = frame.getBoundingClientRect()
      const at = (el: Element | null, fx: number, fy: number): Pt => {
        if (!el) return { x: 0, y: 0 }
        const r = el.getBoundingClientRect()
        return { x: r.left - f.left + r.width * fx, y: r.top - f.top + r.height * fy }
      }
      setSpots({ input: at(inputRef.current, 0.5, 0.6), confirm: at(confirmRef.current, 0.45, 0.6), value: at(valueRef.current, 0.5, 0.7) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(frame)
    return () => ro.disconnect()
  }, [])

  const ch = CHAPTERS.reduce((acc, c, i) => (t >= c.start ? i : acc), 0)
  const jump = useCallback((i: number) => {
    setT(reduced ? (CHAPTERS[i + 1]?.start ?? END) - 1 : CHAPTERS[i].start)
    if (!reduced) setPlaying(true)
  }, [reduced])

  const typed = SENTENCE.slice(0, Math.max(0, Math.min(SENTENCE.length, Math.floor((t - 300) / 50))))
  const thinking = between(t, 2800, 4200)
  const op = t >= 4200, field = t >= 4450, val = t >= 4700
  const held = between(t, 5000, 7200)
  const fixed = t >= 16300
  const running = between(t, 7200, 8000) || between(t, 15800, 16300)
  const pressed = between(t, 7000, 7200) || between(t, 15600, 15800)
  const down = pressed || between(t, 13500, 13700)
  const afterValue: 'true' | 'false' | 'struck' = t >= 14200 ? 'true' : t >= 13800 ? 'struck' : 'false'
  const stage = (t < 8300 ? 0 : t < 9500 ? 1 : t < 10700 ? 2 : 3) as 0 | 1 | 2 | 3
  const result = t < 8000 ? null : fixed ? TASK_42_FIXED : TASK_42
  const stale = between(t, 14200, 16300)
  const label = t >= 12800 ? 'Run again' : 'Confirm & run'

  let cursor: Spot | null = null
  if (between(t, 5600, 5900)) cursor = 'input'
  else if (between(t, 5900, 8400)) cursor = 'confirm'
  else if (between(t, 13000, 14500)) cursor = 'value'
  else if (between(t, 14500, 16700)) cursor = 'confirm'
  const pt = spots[cursor ?? 'confirm']

  return (
    <div className="demo" ref={wrapRef}>
      <div className="chapters" role="tablist" aria-label="Demo steps">
        {CHAPTERS.map((c, i) => {
          const next = CHAPTERS[i + 1]?.start ?? END
          const p = i < ch ? 1 : i > ch ? 0 : (t - c.start) / (next - c.start)
          return (
            <button key={c.title} role="tab" aria-selected={i === ch} className={`chapter ${i === ch ? 'is-active' : ''}`} onClick={() => jump(i)}>
              <span className="chapter-bar" aria-hidden="true"><i style={{ transform: `scaleX(${p})` }} /></span>
              <span className="chapter-title"><span className="mono">{i + 1}</span>{c.title}</span>
              <span className="chapter-text">{c.text}</span>
            </button>
          )
        })}
      </div>
      <p className="chapter-now" aria-live="polite">{CHAPTERS[ch].text}</p>

      <figure className="preview-frame demo-frame" ref={frameRef} aria-label="Oryn checking Task #42, animated">
        <div className="pv-top">
          <span className="pv-brand">oryn <span>/ workspace</span></span>
          <span className="pv-label">Example · Task #42</span>
          <span className="pv-controls">
            {!reduced && (
              <button className="btn-text" onClick={() => setPlaying((v) => !v)} aria-label={active ? 'Pause demo' : 'Play demo'}>
                {active ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </button>
            )}
            <button className="btn-text" onClick={() => jump(0)} aria-label="Replay demo"><RotateCcw aria-hidden="true" /></button>
          </span>
        </div>

        <div className="pv-main">
          <div className={`pv-ask ${t < 2800 ? 'is-typing' : ''}`} ref={inputRef}>
            <Wand2 aria-hidden="true" />
            <span className="pv-ask-text">{typed}<i className="caret" aria-hidden="true" /></span>
            <span className={`pv-agent ${thinking ? 'is-on' : ''}`}>
              {thinking ? <><LoaderCircle className="spin" aria-hidden="true" /> OpenMinion agent is proposing a rule</> : op ? 'Proposed by OpenMinion' : ''}
            </span>
          </div>

          <div className="pv-bar">
            <span className={`pv-op mono ${op ? 'is-in' : ''}`}>{op ? 'equals' : 'rule'}</span>
            <span className="pv-url mono">
              {field ? <span className="tok is-in">completed</span> : <span className="pv-ph">The proposed rule appears here</span>}
              {val && <b className="tok is-in">true</b>}
              {held && <span className="pv-held"><ShieldCheck aria-hidden="true" /> Held for your confirmation</span>}
            </span>
            <span ref={confirmRef} className={`pv-send ${pressed ? 'is-pressed' : ''} ${op ? '' : 'is-off'}`}>
              {running ? <><LoaderCircle className="spin" aria-hidden="true" /> Running</> : label}
            </span>
          </div>

          <div className="pv-editors">
            <div className="pv-editor">
              <div className="pv-editor-head"><span>Before</span><span className="mono">GET /api/demo/tasks/before · 200</span></div>
              <Json side="before" value="true" hot={result && !fixed && stage >= 1 ? 'is-pass' : ''} />
            </div>
            <div className="pv-editor">
              <div className="pv-editor-head"><span>After</span><span className="mono">GET /api/demo/tasks/after · 200</span></div>
              <Json side="after" value={afterValue} valueRef={valueRef} hot={fixed ? 'is-pass' : result && stage >= 2 && afterValue === 'false' ? 'is-fail' : ''} />
            </div>
          </div>

          <div className="pv-result">
            {result ? <ResultPanel result={result} stage={fixed ? 3 : stage} stale={stale} /> : <p className="pv-wait">The verdict appears here after you confirm the rule.</p>}
          </div>
        </div>

        <span
          className={`demo-cursor ${cursor ? 'is-on' : ''} ${down ? 'is-down' : ''}`}
          style={{ transform: `translate(${pt.x}px, ${pt.y}px)` }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 20 20" width="20" height="20"><path d="M3 2l13 7.2-5.8 1.4L7.6 17z" fill="#f2f6f5" stroke="#000" strokeWidth="1.2" strokeLinejoin="round" /></svg>
        </span>
      </figure>
    </div>
  )
}
