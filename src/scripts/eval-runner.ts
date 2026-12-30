import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { config, type AgentMode } from '../config/env.js'
import { runAgent } from '../ai/agent.js'
import { closeOpenCodeHost } from '../ai/opencode.js'
import { getChildIdsForParent } from '../ai/tools/mysimoka.tool.js'
import type { ClinicSimulatedError } from '../ai/tools/clinic.tool.js'

interface EvalQueryItem {
  id: string
  test_code: string
  category: string
  parent_id: string
  child_id: string
  query: string
  simulate_clinic_error?: ClinicSimulatedError
}

interface ModeAggregate {
  count: number
  avgInput: number
  avgOutput: number
  avgTotal: number
  avgLatencyMs: number
  avgSteps: number
}

function summarize(
  rows: Array<{
    input_tokens: number
    output_tokens: number
    total_tokens: number
    latency_ms: number
    steps: number
  }>
): ModeAggregate {
  const count = rows.length || 1
  return {
    count: rows.length,
    avgInput: rows.reduce((s, r) => s + r.input_tokens, 0) / count,
    avgOutput: rows.reduce((s, r) => s + r.output_tokens, 0) / count,
    avgTotal: rows.reduce((s, r) => s + r.total_tokens, 0) / count,
    avgLatencyMs: rows.reduce((s, r) => s + r.latency_ms, 0) / count,
    avgSteps: rows.reduce((s, r) => s + r.steps, 0) / count,
  }
}

function computeEfficiencyPct(fullContextAvg: number, agenticRagAvg: number): number {
  if (fullContextAvg <= 0) return 0
  return ((fullContextAvg - agenticRagAvg) / fullContextAvg) * 100
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runWithRateLimitRetry<T>(fn: () => Promise<T>, maxRetries = 4): Promise<T> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const isRateLimit = /rate limit|429|413|OTPM|TPM|Request too large/i.test(msg)
      if (!isRateLimit || attempt === maxRetries) {
        throw err
      }
      const waitSec = 20 * attempt
      console.warn(`    [Rate-limit/OTPM] Menunggu ${waitSec}s sebelum coba ulang (${attempt}/${maxRetries - 1})...`)
      await sleep(waitSec * 1000)
    }
  }
  throw new Error('Retry gagal')
}

async function main() {
  const datasetPath = path.resolve(process.cwd(), process.argv[2] ?? 'data/eval-queries.json')
  const items = JSON.parse(fs.readFileSync(datasetPath, 'utf-8')) as EvalQueryItem[]
  const runId = `eval-${new Date().toISOString().replace(/[:.]/g, '-')}`
  const logFileName = `${runId}.jsonl`
  const defaultDelay =
    config.dryRun
      ? 0
      : config.llm.providerId === 'groq' || config.llm.providerId === 'opencode-byok'
        ? 15000
        : 3500
  const delayMs = Number(process.env.EVAL_DELAY_MS ?? defaultDelay)

  const sopPath = path.resolve(process.cwd(), config.rag.sopFilePath)
  const sopChars = fs.readFileSync(sopPath, 'utf-8').length

  console.log('=== MySIMOKA Comparative Token & Quality Eval Runner (RM-2 & RM-3) ===')
  console.log(`Run ID        : ${runId}`)
  console.log(`Dataset       : ${path.basename(datasetPath)} (${items.length} kueri)`)
  console.log(`Korpus SOP    : ${config.rag.sopFilePath} (${sopChars} karakter)`)
  console.log(
    `Model / Temp  : ${config.llm.providerId}/${config.llm.model} (temp=${config.llm.temperature}, max_steps=${config.llm.maxSteps})`
  )
  console.log(
    `RAG Controls  : top_k=${config.rag.topK}, chunk_size=${config.rag.chunkSize}, overlap=${config.rag.chunkOverlap}`
  )
  console.log(`Delay / Query : ${delayMs}ms | Dry-Run: ${config.dryRun}`)
  console.log('-----------------------------------------------------------------------')

  const modes: AgentMode[] = ['full-context', 'agentic-rag']
  const resultsByMode: Record<
    AgentMode,
    Array<{
      id: string
      input_tokens: number
      output_tokens: number
      total_tokens: number
      latency_ms: number
      steps: number
      status: number
    }>
  > = {
    'full-context': [],
    'agentic-rag': [],
  }

  for (const mode of modes) {
    console.log(`\n>>> Menjalankan Skenario: ${mode.toUpperCase()} (stateless per kueri)`)
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const allowedChildIds = getChildIdsForParent(item.parent_id)
      const res = await runWithRateLimitRetry(() =>
        runAgent({
          query: item.query,
          mode,
          parentId: item.parent_id,
          allowedChildIds,
          childId: item.child_id,
          simulateClinicError: item.simulate_clinic_error ?? 'none',
          runId,
          logFileName,
        })
      )

      resultsByMode[mode].push({
        id: item.id,
        input_tokens: res.metrics.input_tokens,
        output_tokens: res.metrics.output_tokens,
        total_tokens: res.metrics.total_tokens,
        latency_ms: res.metrics.latency_ms,
        steps: res.metrics.steps,
        status: res.status,
      })

      console.log(
        `  [${item.id}/${item.test_code}] status=${res.status} in=${res.metrics.input_tokens} out=${res.metrics.output_tokens} total=${res.metrics.total_tokens} steps=${res.metrics.steps} lat=${res.metrics.latency_ms}ms tools=[${res.tool_trace.join(', ')}]`
      )

      if (delayMs > 0 && i < items.length - 1) {
        await sleep(delayMs)
      }
    }
  }

  const fullSummary = summarize(resultsByMode['full-context'])
  const ragSummary = summarize(resultsByMode['agentic-rag'])

  const eInput = computeEfficiencyPct(fullSummary.avgInput, ragSummary.avgInput)
  const eOutput = computeEfficiencyPct(fullSummary.avgOutput, ragSummary.avgOutput)
  const eTotal = computeEfficiencyPct(fullSummary.avgTotal, ragSummary.avgTotal)

  console.log('\n=== RINGKASAN PERBANDINGAN EFISIENSI TOKEN (Persamaan 3.1) ===')
  console.table([
    {
      Metrik: 'Rata-rata input_tokens',
      'Full-Context (Mode A)': fullSummary.avgInput.toFixed(1),
      'Agentic RAG (Mode B)': ragSummary.avgInput.toFixed(1),
      'E_token (%)': `${eInput.toFixed(2)}%`,
    },
    {
      Metrik: 'Rata-rata output_tokens',
      'Full-Context (Mode A)': fullSummary.avgOutput.toFixed(1),
      'Agentic RAG (Mode B)': ragSummary.avgOutput.toFixed(1),
      'E_token (%)': `${eOutput.toFixed(2)}%`,
    },
    {
      Metrik: 'Rata-rata total_tokens',
      'Full-Context (Mode A)': fullSummary.avgTotal.toFixed(1),
      'Agentic RAG (Mode B)': ragSummary.avgTotal.toFixed(1),
      'E_token (%)': `${eTotal.toFixed(2)}%`,
    },
    {
      Metrik: 'Rata-rata latensi (ms)',
      'Full-Context (Mode A)': fullSummary.avgLatencyMs.toFixed(1),
      'Agentic RAG (Mode B)': ragSummary.avgLatencyMs.toFixed(1),
      'E_token (%)': '-',
    },
    {
      Metrik: 'Rata-rata langkah loop',
      'Full-Context (Mode A)': fullSummary.avgSteps.toFixed(2),
      'Agentic RAG (Mode B)': ragSummary.avgSteps.toFixed(2),
      'E_token (%)': '-',
    },
  ])
  console.log(`Log lengkap tersimpan di: logs/${logFileName}`)
}

main()
  .catch((err) => {
    console.error('Eval runner gagal:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeOpenCodeHost()
  })
