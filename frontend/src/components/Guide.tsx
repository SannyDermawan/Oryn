import { Check, CircleAlert, CircleCheck, CircleDashed, CircleHelp, Loader2, Sparkles, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { fmt } from '../lib/api'
import type { RunResult } from '../lib/types'

export type GuideTone = 'neutral' | 'mint' | 'coral' | 'amber'

export type GuideState = {
  step: 1 | 2 | 3 | 4 // 4 = results
  tone: GuideTone
  icon: LucideIcon
  title: string
  body: ReactNode
  actions?: ReactNode
  busy?: boolean
}

const STEPS = ['Load two responses', 'Interpret your rule', 'Confirm & run'] as const

/** One sentence a judge can read in two seconds. */
export function plainSummary(run: RunResult): string {
  const { before: a, after: b, rule, verdict } = run
  const ev = b.evidence[0] ?? a.evidence[0]
  const who = ev ? (ev.id !== undefined ? `item id ${fmt(ev.id)}` : `item #${ev.index}`) : 'an item'
  const what = ev
    ? ev.actual === undefined
      ? `is missing "${rule.field}"`
      : `has ${rule.field} = ${rule.op === 'type' ? ev.actualType : fmt(ev.actual)} instead of ${rule.op === 'equals' ? fmt(ev.expected) : ev.expected}`
    : ''
  switch (verdict) {
    case 'Regression detected':
      return `The new version broke your rule while still returning 200: ${b.failed} of ${b.total} items now fail. For example, ${who} ${what}.`
    case 'Issue resolved':
      return `The new version fixed it: all ${b.total} items pass now, while ${a.failed} of ${a.total} failed before.`
    case 'Expectation preserved':
      return `Still good: every item passes in both versions (${a.passed}/${a.total} before, ${b.passed}/${b.total} after).`
    case 'Fails in both versions':
      return `Broken in both versions: ${a.failed} of ${a.total} fail before and ${b.failed} of ${b.total} fail after. For example, ${who} ${what}.`
    default:
      return 'Nothing to compare yet: at least one response is empty. Evidence from the filled side is still shown.'
  }
}

export const verdictIcon = (verdict: RunResult['verdict']): LucideIcon =>
  verdict === 'Expectation preserved' || verdict === 'Issue resolved' ? CircleCheck : verdict === 'Inconclusive' ? CircleDashed : CircleAlert

export { CircleHelp, Loader2, Sparkles }

export function Guide({ state }: { state: GuideState }) {
  const Icon = state.busy ? Loader2 : state.icon
  return (
    <section className={`guide tone-${state.tone}`} aria-labelledby="guide-title" aria-live="polite">
      <ol className="guide-steps" aria-label="Three steps">
        {STEPS.map((label, i) => {
          const n = i + 1
          const status = state.step > n ? 'done' : state.step === n ? 'current' : 'todo'
          return (
            <li key={label} className={`is-${status}`} aria-current={status === 'current' ? 'step' : undefined}>
              <span className="n tabular">{status === 'done' ? <Check aria-hidden="true" /> : n}</span>
              <span className="l">{label}</span>
            </li>
          )
        })}
      </ol>
      <div className="guide-body">
        <span className="guide-icon" aria-hidden="true"><Icon className={state.busy ? 'spin' : undefined} /></span>
        <div className="guide-text">
          <h1 id="guide-title">{state.title}</h1>
          <div className="guide-p">{state.body}</div>
        </div>
        {state.actions && <div className="guide-actions">{state.actions}</div>}
      </div>
    </section>
  )
}
