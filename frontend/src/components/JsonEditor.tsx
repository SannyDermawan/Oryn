import { useMemo, useRef, type ReactNode } from 'react'

function highlight(text: string): ReactNode[] {
  // Tokenise once per render; strings, keys, numbers, literals and punctuation.
  const out: ReactNode[] = []
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1]) {
      out.push(<span key={k++} className={m[2] ? 'tk-key' : 'tk-str'}>{m[1]}</span>)
      if (m[2]) out.push(m[2])
    } else if (m[3]) out.push(<span key={k++} className="tk-num">{m[3]}</span>)
    else if (m[4]) out.push(<span key={k++} className={`tk-lit tk-${m[4]}`}>{m[4]}</span>)
    last = re.lastIndex
  }
  out.push(text.slice(last) + '\n')
  return out
}

export function JsonEditor({ id, value, onChange, placeholder, invalidLine, invalid = false, describedBy, label }: {
  invalid?: boolean
  id: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  invalidLine?: number
  describedBy?: string
  label: string
}) {
  const pre = useRef<HTMLPreElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const lines = Math.max(1, value.split('\n').length)
  const tokens = useMemo(() => (value.length > 160_000 ? [value + '\n'] : highlight(value)), [value])

  const sync = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const t = e.currentTarget
    if (pre.current) { pre.current.scrollTop = t.scrollTop; pre.current.scrollLeft = t.scrollLeft }
    if (gutter.current) gutter.current.scrollTop = t.scrollTop
  }

  return (
    <div className={`editor ${invalid ? "has-error" : ""}`}>
      <div className="editor-gutter mono" ref={gutter} aria-hidden="true">
        {Array.from({ length: Math.min(lines, 5000) }, (_, i) => (
          <span key={i} className={invalidLine === i + 1 ? 'is-error' : ''}>{i + 1}</span>
        ))}
      </div>
      <div className="editor-body">
        <pre className="editor-hl mono" ref={pre} aria-hidden="true">{tokens}</pre>
        <textarea
          id={id}
          className="editor-input mono"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={sync}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
              // Indent inside the editor; Esc then Tab leaves it (documented in the hint).
              if ((e.currentTarget.dataset.escaped ?? '') === '1') { e.currentTarget.dataset.escaped = ''; return }
              e.preventDefault()
              const t = e.currentTarget
              const { selectionStart: s, selectionEnd: end } = t
              const next = value.slice(0, s) + '  ' + value.slice(end)
              onChange(next)
              requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 2 })
            } else if (e.key === 'Escape') e.currentTarget.dataset.escaped = '1'
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          wrap="off"
        />
      </div>
    </div>
  )
}
