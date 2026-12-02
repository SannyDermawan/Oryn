import { useEffect, useState } from 'react'
import { usePrefersReducedMotion } from './motion'

/** A fixed prefix, then phrases that type, hold, delete and move on. */
export function Typewriter({ prefix, words }: { prefix: string; words: string[] }) {
  const reduced = usePrefersReducedMotion()
  const [i, setI] = useState(0)
  const [n, setN] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const word = words[i % words.length]

  useEffect(() => {
    if (reduced) return
    let delay = deleting ? 28 : 60
    if (!deleting && n === word.length) delay = 1700
    if (deleting && n === 0) delay = 350
    const id = window.setTimeout(() => {
      if (!deleting && n === word.length) setDeleting(true)
      else if (deleting && n === 0) { setDeleting(false); setI((v) => v + 1) }
      else setN((v) => v + (deleting ? -1 : 1))
    }, delay)
    return () => window.clearTimeout(id)
  }, [n, deleting, word, reduced])

  return (
    <>
      <span className="sr-only">{prefix} {words.join(', ')}</span>
      <span aria-hidden="true">
        <span className="type-prefix">{prefix} </span>
        <span className="type-word">{reduced ? words[0] : word.slice(0, n)}</span>
        <span className="type-caret" />
      </span>
    </>
  )
}
