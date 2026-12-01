import type { JsonType } from './types'

export const LIMITS = { bytes: 128 * 1024, items: 500, fields: 100 }

export type Parsed =
  | { state: 'empty' }
  | { state: 'invalid'; message: string; line?: number; column?: number }
  | { state: 'valid'; value: Record<string, unknown>[]; items: number; fields: Map<string, Set<JsonType>> }

function kind(v: unknown): JsonType | null {
  if (v === null) return 'null'
  if (typeof v === 'boolean') return 'boolean'
  if (typeof v === 'string') return 'string'
  if (typeof v === 'number' && Number.isFinite(v)) return 'number'
  return null
}

function position(text: string, offset: number) {
  const before = text.slice(0, offset)
  const line = before.split('\n').length
  return { line, column: offset - before.lastIndexOf('\n') }
}

/** JSON.parse silently keeps the last duplicate key; scan object keys first so we can refuse them. */
export function findDuplicateKey(text: string): { key: string; offset: number } | null {
  // Only called on text JSON.parse accepted, so a tiny context stack is enough.
  const stack: ({ obj: true; keys: Set<string>; expectKey: boolean } | { obj: false })[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const top = stack[stack.length - 1]
    if (c === '"') {
      let j = i + 1
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1
      if (top?.obj && top.expectKey) {
        const key = JSON.parse(text.slice(i, j + 1)) as string
        if (top.keys.has(key)) return { key, offset: i }
        top.keys.add(key)
        top.expectKey = false
      }
      i = j
    } else if (c === '{') stack.push({ obj: true, keys: new Set(), expectKey: true })
    else if (c === '[') stack.push({ obj: false })
    else if (c === '}' || c === ']') stack.pop()
    else if (c === ',' && top?.obj) top.expectKey = true
  }
  return null
}

export function parseSnapshot(text: string): Parsed {
  if (!text.trim()) return { state: 'empty' }
  if (new Blob([text]).size > LIMITS.bytes) return { state: 'invalid', message: 'Snapshot exceeds 128 KiB.' }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (err) {
    const msg = (err as Error).message
    const m = /position (\d+)/.exec(msg) ?? /column (\d+)/.exec(msg)
    const lc = /line (\d+) column (\d+)/.exec(msg)
    if (lc) return { state: 'invalid', message: 'Invalid JSON.', line: +lc[1], column: +lc[2] }
    if (m) return { state: 'invalid', message: 'Invalid JSON.', ...position(text, +m[1]) }
    return { state: 'invalid', message: 'Invalid JSON.' }
  }
  const dup = findDuplicateKey(text)
  if (dup) return { state: 'invalid', message: `Duplicate key "${dup.key.slice(0, 40)}".`, ...position(text, dup.offset) }
  if (!Array.isArray(value)) return { state: 'invalid', message: 'Expected a top-level JSON array of flat objects.' }
  if (value.length > LIMITS.items) return { state: 'invalid', message: `At most ${LIMITS.items} items per side (got ${value.length}).` }
  const fields = new Map<string, Set<JsonType>>()
  for (let i = 0; i < value.length; i++) {
    const item = value[i]
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return { state: 'invalid', message: `Item ${i} must be a flat object.` }
    for (const [k, v] of Object.entries(item)) {
      const t = kind(v)
      if (!t) return { state: 'invalid', message: `Item ${i}, field "${k.slice(0, 40)}": nested objects and arrays are not supported.` }
      if (!fields.has(k)) fields.set(k, new Set())
      fields.get(k)!.add(t)
    }
  }
  return { state: 'valid', value: value as Record<string, unknown>[], items: value.length, fields }
}

export function unionFields(a: Parsed, b: Parsed): { name: string; types: JsonType[] }[] {
  const out = new Map<string, Set<JsonType>>()
  for (const p of [a, b]) {
    if (p.state !== 'valid') continue
    for (const [k, types] of p.fields) {
      if (!out.has(k)) out.set(k, new Set())
      types.forEach((t) => out.get(k)!.add(t))
    }
  }
  return [...out].map(([name, types]) => ({ name, types: [...types].sort() }))
}

export function pretty(text: string): string {
  try { return JSON.stringify(JSON.parse(text), null, 2) } catch { return text }
}
