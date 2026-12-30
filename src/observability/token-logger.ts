import fs from 'node:fs'
import path from 'node:path'
import type { AgentMode } from '../config/env.js'
import type { RetrievedSopChunk } from '../ai/tools/rag.tool.js'

export interface TokenLogEntry {
  timestamp: string
  run_id?: string
  mode: AgentMode
  model: string
  temperature: number
  prompt_caching: 'disabled' | 'enabled'
  query: string
  child_id: string | null
  answer: string
  input_tokens: number
  output_tokens: number
  reasoning_tokens: number
  cache_read_tokens: number
  total_tokens: number
  latency_ms: number
  steps: number
  tool_trace: string[]
  retrieved_chunks: Array<{
    document_title?: string
    chunk_index?: number
    similarity: number
    snippet: string
  }>
  guardrail_triggered: boolean
  guardrail_reason?: string
  dry_run?: boolean
  error?: string
}

export function serializeRetrievedChunks(chunks: RetrievedSopChunk[]) {
  return chunks.map((c) => ({
    document_title: c.document_title,
    chunk_index: c.chunk_index,
    similarity: Number((c.similarity ?? 0).toFixed(4)),
    snippet: c.content.slice(0, 180),
  }))
}

export function logTokenMetrics(entry: TokenLogEntry, fileName = 'token-eval.jsonl') {
  const logsDir = path.join(process.cwd(), 'logs')
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true })
  }

  const filePath = path.join(logsDir, fileName)
  fs.appendFileSync(filePath, JSON.stringify(entry) + '\n', 'utf-8')
}
