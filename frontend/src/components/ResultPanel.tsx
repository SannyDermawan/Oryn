import { CircleAlert, CircleCheck, CircleDashed, CircleX } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { fmt, ruleExact } from '../lib/api'
import type { Evidence, Rule, Side, Verdict } from '../lib/types'

export type ResultLike = { rule: Rule; verdict: Verdict; before: Side; after: Side; durationMs?: number }

const tone: Record<Verdict, 'fail' | 'pass' | 'warn'> = {
  'Regression detected': 'fail',
  'Fails in both versions': 'fail',
  'Issue resolved': 'pass',
  'Expectation preserved': 'pass',
  Inconclusive: 'warn',
}

export function VerdictIcon({ verdict }: { verdict: Verdict }) {
  const t = tone[verdict]
  if (t === 'pass') return <CircleCheck aria-hidden="true" />
  if (t === 'warn') return <CircleDashed aria-hidden="true" />
  return verdict === 'Regression detected' ? <CircleAlert aria-hidden="true" /> : <CircleX aria-hidden="true" />
}

function SideCount({ label, side }: { label: string; side: Side }) {
  const t = side.status === 'Fail' ? 'fail' : side.status === 'Pass' ? 'pass' : 'warn'
  return (
    <span className={`count count-${t}`}>
      <span className="count-label">{label}</span>
      <span className="tabular mono">{side.total ? `${side.passed}/${side.total}` : '—'}</span>
      <span className="count-sub">{side.status === 'No data' ? 'no data' : 'passed'}</span>
    </span>
  )
}

/** Shared by the landing preview and the workspace. `stage` drives the hero walk-through:
 *  1 highlights expected, 2 moves to actual, 3 reveals the JSON Pointer path. */
export function ResultPanel({ result, stale = false, stage = 3, actions, live = false }: {
  result: ResultLike
  stale?: boolean
  stage?: 0 | 1 | 2 | 3
  actions?: ReactNode
  live?: boolean
}) {
  const failing: 'after' | 'before' = result.after.failed ? 'after' : result.before.failed ? 'before' : 'after'
  const [open, setOpen] = useState<'before' | 'after'>(failing)
  useEffect(() => setOpen(failing), [failing, result])
  const id = useId()
  const t = tone[result.verdict]
  const side = result[open]

  return (
    <section className={`result tone-${t} ${stale ? 'is-stale' : ''}`} aria-label="Run result" aria-live={live ? 'polite' : undefined}>
      <header className="result-status">
        <span className={`verdict verdict-${t}`}>
          <VerdictIcon verdict={result.verdict} />
          {result.verdict}
        </span>
        <span className="rule-chip mono">{ruleExact(result.rule)}</span>
        <span className="result-counts">
          <SideCount label="Before" side={result.before} />
          <SideCount label="After" side={result.after} />
        </span>
        {stale && <span className="stale-badge" role="status">Out of date</span>}
        {result.durationMs !== undefined && <span className="result-time mono tabular">{result.durationMs.toFixed(1)} ms</span>}
      </header>

      <div className="result-tabs" role="tablist" aria-label="Snapshot evidence">
        {(['after', 'before'] as const).map((s) => (
          <button
            key={s}
            role="tab"
            id={`${id}-${s}`}
            aria-selected={open === s}
            aria-controls={`${id}-panel`}
            className={open === s ? 'is-active' : ''}
            onClick={() => setOpen(s)}
          >
            {s === 'after' ? 'After' : 'Before'}
            <span className={`tab-count ${result[s].failed ? 'is-fail' : ''}`}>{result[s].failed} failing</span>
          </button>
        ))}
        {actions && <div className="result-actions">{actions}</div>}
      </div>

      <div className="evidence" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${open}`}>
        {side.evidence.length === 0 ? (
          <p className="evidence-empty">
            {side.status === 'No data' ? 'This snapshot is empty, so there is nothing to check on this side.' : `All ${side.total} items on this side meet the rule.`}
          </p>
        ) : (
          <table>
            <thead>
              <tr><th scope="col">Item</th><th scope="col">Path</th><th scope="col">Expected</th><th scope="col">Actual</th></tr>
            </thead>
            <tbody>
              {side.evidence.map((ev, i) => <Row key={ev.path} ev={ev} rule={result.rule} stage={i === 0 ? stage : 3} />)}
            </tbody>
          </table>
        )}
        {side.truncated > 0 && <p className="evidence-more">{side.truncated} more failing item{side.truncated === 1 ? '' : 's'} not shown. All items were counted.</p>}
      </div>
    </section>
  )
}

function Row({ ev, rule, stage }: { ev: Evidence; rule: Rule; stage: number }) {
  const expected = rule.op === 'equals' ? fmt(ev.expected) : String(ev.expected)
  const actual = ev.actual === undefined ? 'missing' : rule.op === 'type' ? (ev.actualType ?? typeof ev.actual) : fmt(ev.actual)
  return (
    <tr>
      <td data-label="Item" className="mono tabular"><span>{ev.id !== undefined ? <>id <b>{fmt(ev.id)}</b></> : <>#{ev.index}</>}</span></td>
      <td data-label="Path" className="mono">
        <span className={`path ${stage >= 3 ? 'is-shown' : ''}`}>{ev.path}</span>
      </td>
      <td data-label="Expected" className="mono"><span className={`val val-exp ${stage === 1 ? 'is-lit' : ''}`}>{expected}</span></td>
      <td data-label="Actual" className="mono">
        <span>
          <span className={`val val-act ${stage === 2 ? 'is-lit' : ''} ${stage >= 2 ? 'is-hot' : ''}`}>{actual}</span>
          <span className="reason">{ev.reason}</span>
        </span>
      </td>
    </tr>
  )
}
