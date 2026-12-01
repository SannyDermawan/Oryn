import type { AnchorReceipt, ApiError, Interpretation, Rule, RunResult, Scalar, ServerConfig } from './types'

async function call<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw { status: 0, code: 'network', message: 'Could not reach the Oryn server. Check your connection and retry.' } satisfies ApiError
  }
  const text = await res.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { /* non-JSON error page */ }
  if (!res.ok) {
    const e = (data ?? {}) as Partial<ApiError>
    throw { status: res.status, code: e.code ?? 'http_' + res.status, message: e.message ?? `Request failed (${res.status}).`, ...e } as ApiError
  }
  return data as T
}

export type DemoFetch = { name: string; side: 'before' | 'after'; status: number; text: string }

/** Fetch a demo snapshot exactly as served, keeping the real HTTP status for the label. */
export async function fetchDemo(name: string, side: 'before' | 'after', signal?: AbortSignal): Promise<DemoFetch> {
  const res = await fetch(`/api/demo/${name}/${side}`, { signal, cache: 'no-store' })
  const text = await res.text()
  if (!res.ok) throw { status: res.status, code: 'demo_failed', message: `The ${side} example endpoint answered ${res.status}.` } satisfies ApiError
  return { name, side, status: res.status, text }
}

export const api = {
  config: () => call<ServerConfig>('/api/config'),
  health: () => call<{ status: string }>('/healthz'),
  interpret: (body: { expectation: string; fields: { name: string; types: string[] }[]; revision: number; confirmedField?: string; sessionId?: string; answer?: string }, signal?: AbortSignal) =>
    call<Interpretation>('/api/interpret', body, signal),
  run: (body: { before: unknown; after: unknown; rule: Rule; revision: number }, signal?: AbortSignal) =>
    call<RunResult>('/api/run', body, signal),
  anchor: (reportHash: string) => call<AnchorReceipt>('/api/anchor', { reportHash }),
}

export const fmt = (v: Scalar | undefined) => (v === undefined ? 'missing' : JSON.stringify(v))

export function ruleExact(rule: Rule): string {
  if (rule.op === 'exists') return `${rule.field} exists`
  if (rule.op === 'type') return `${rule.field} type ${rule.type}`
  return `${rule.field} equals ${JSON.stringify(rule.value)}`
}

export function ruleHuman(rule: Rule): string {
  const f = JSON.stringify(rule.field)
  if (rule.op === 'exists') return `Every item must have ${f} present.`
  if (rule.op === 'type') return `Every item must have ${f} of type ${rule.type}.`
  return `Every item must have ${f} equal to ${JSON.stringify(rule.value)}.`
}
