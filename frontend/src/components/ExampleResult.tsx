import { ArrowUpRight, ChevronDown, FileJson, ListChecks, RotateCcw, Search, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { links } from '../config'
import type { Rule } from '../lib/types'
import { useInView, usePrefersReducedMotion } from './motion'
import { ResultPanel, type ResultLike } from './ResultPanel'

const RULE: Rule = { op: 'equals', field: 'completed', value: true }

/** Static copy of the Task #42 run: the landing preview never calls the model or the API. */
export const TASK_42: ResultLike = {
  rule: RULE,
  verdict: 'Regression detected',
  before: { total: 2, passed: 2, failed: 0, status: 'Pass', evidence: [], truncated: 0 },
  after: {
    total: 2, passed: 1, failed: 1, status: 'Fail', truncated: 0,
    evidence: [{ index: 1, path: '/1/completed', reason: 'value mismatch', expected: true, actual: false, id: 42 }],
  },
  durationMs: 0.4,
}

function Json({ side, hot }: { side: 'before' | 'after'; hot: boolean }) {
  const last = side === 'after' ? 'false' : 'true'
  return (
    <pre className="mini-json" aria-hidden="true">
      <span className="ln">1</span>[{'\n'}
      <span className="ln">2</span>{'  '}{'{ '}<i className="k">"id"</i>: <i className="n">41</i>, <i className="k">"completed"</i>: <i className="b">true</i>{' },\n'}
      <span className={`ln-row ${hot ? (side === 'after' ? 'is-fail' : 'is-pass') : ''}`}>
        <span className="ln">3</span>{'  '}{'{ '}<i className="k">"id"</i>: <i className="n">42</i>, <i className="k">"completed"</i>: <i className={side === 'after' ? 'b b-f' : 'b'}>{last}</i>{' }'}
      </span>{'\n'}
      <span className="ln">4</span>]
    </pre>
  )
}

export function ExampleResult() {
  const reduced = usePrefersReducedMotion()
  const [ref, seen] = useInView<HTMLDivElement>({ rootMargin: '0px 0px -20% 0px' })
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(reduced ? 3 : 0)
  const timers = useRef<number[]>([])

  const play = useCallback(() => {
    timers.current.forEach(clearTimeout)
    if (reduced) { setStage(3); return }
    setStage(0)
    timers.current = [
      window.setTimeout(() => setStage(1), 650),
      window.setTimeout(() => setStage(2), 1850),
      window.setTimeout(() => setStage(3), 3050),
    ]
  }, [reduced])

  useEffect(() => { if (seen) play() }, [seen, play])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const caption = ['Reading both snapshots…', 'Expected: completed is true', 'Actual on item 42: false', 'Evidence: After /1/completed'][stage]

  return (
    <div className="preview" ref={ref}>
      <div className="preview-glow" aria-hidden="true" />
      <figure className="preview-frame" aria-labelledby="example-caption">
        <div className="pv-top">
          <span className="pv-brand">ORYN</span>
          <span className="pv-search"><Search aria-hidden="true" /><span>Every returned task must be completed.</span></span>
          <span className="pv-label"><span className="dot" aria-hidden="true" />Example result</span>
        </div>
        <div className="pv-body">
          <div className="pv-rail" aria-hidden="true">
            <FileJson /><Sparkles /><ListChecks />
          </div>
          <div className="pv-main">
            <div className="pv-bar">
              <span className="pv-op mono">equals</span>
              <span className="pv-url mono">completed <b>true</b></span>
              <span className="pv-send">Confirm &amp; run <ChevronDown aria-hidden="true" /></span>
            </div>
            <div className="pv-editors">
              <div className="pv-editor">
                <div className="pv-editor-head"><span>Before</span><span className="mono">GET /api/demo/tasks/before · 200 · 2 items</span></div>
                <Json side="before" hot={stage >= 1} />
              </div>
              <div className="pv-editor">
                <div className="pv-editor-head"><span>After</span><span className="mono">GET /api/demo/tasks/after · 200 · 2 items</span></div>
                <Json side="after" hot={stage >= 2} />
              </div>
            </div>
            <ResultPanel result={TASK_42} stage={stage} />
          </div>
        </div>
        <figcaption id="example-caption" className="pv-caption">
          <span aria-live="polite">{caption}</span>
          <button className="btn btn-quiet" onClick={play}><RotateCcw aria-hidden="true" /> Replay</button>
        </figcaption>
      </figure>
      <Link to={links.tryExample} className="preview-orb" aria-label="Open this example in the app">
        <span className="orb-spark" aria-hidden="true" />
        <span className="orb-core"><ArrowUpRight aria-hidden="true" /></span>
      </Link>
    </div>
  )
}
