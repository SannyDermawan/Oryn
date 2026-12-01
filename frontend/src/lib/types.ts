export type Scalar = string | number | boolean | null
export type JsonType = 'string' | 'number' | 'boolean' | 'null'

export type Rule =
  | { op: 'exists'; field: string }
  | { op: 'type'; field: string; type: JsonType }
  | { op: 'equals'; field: string; value: Scalar }

export type Evidence = {
  index: number
  path: string
  reason: 'missing' | 'wrong type' | 'value mismatch'
  expected: Scalar
  actual?: Scalar
  actualType?: JsonType
  id?: Scalar
}

export type Side = {
  total: number
  passed: number
  failed: number
  status: 'Pass' | 'Fail' | 'No data'
  evidence: Evidence[]
  truncated: number
}

export type Verdict =
  | 'Regression detected'
  | 'Issue resolved'
  | 'Expectation preserved'
  | 'Fails in both versions'
  | 'Inconclusive'

export type RunResult = {
  rule: Rule
  verdict: Verdict
  before: Side
  after: Side
  revision: number
  requestId: string
  report: string
  reportHash: string
  durationMs: number
}

export type AgentRun = {
  session: 'new' | 'continued'
  approvalGate: 'held' | 'not_used'
  approvalId?: string
  runState?: string
  runId?: string | null
  stats?: { llm_calls?: number; tool_calls?: number; input_tokens?: number; output_tokens?: number; duration_ms?: number }
}

type InterpretMeta = { revision: number; requestId: string; tool?: string; durationMs?: number; model?: string | null; agent?: AgentRun }

export type Interpretation =
  | ({ kind: 'rule'; rule: Rule; summary: string } & InterpretMeta)
  | ({ kind: 'clarify'; question: string; options: string[]; sessionId?: string } & InterpretMeta)

export type ApiError = {
  status: number
  code: string
  message: string
  requestId?: string
  field?: string
  retryAfter?: number
  line?: number
  column?: number
}

export type ServerConfig = {
  model: { configured: boolean; sdk: string; provider: string | null; name: string | null }
  anchor: { enabled: boolean; contract: string | null; chainId: number; explorer: string; network: string }
}

export type AnchorReceipt = { txHash: string | null; explorerUrl: string; contract: string; chainId: number; reportHash: string; alreadyAnchored?: boolean }
