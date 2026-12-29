import fs from 'node:fs'
import path from 'node:path'

export interface TokenLogEntry {
  timestamp: string
  mode: 'full-context' | 'agentic-rag'
  query: string
  child_id: string | null
  input_tokens: number
  output_tokens: number
  total_tokens: number
  latency_ms: number
  steps: number
  tool_trace: string[]
}

export function logTokenMetrics(entry: TokenLogEntry) {
  const logsDir = path.join(process.cwd(), 'logs')
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true })
  }

  const filePath = path.join(logsDir, 'token-eval.jsonl')
  fs.appendFileSync(filePath, JSON.stringify(entry) + '\n', 'utf-8')
}