import fs from 'node:fs'
import path from 'node:path'
import { maskPii, checkDiagnosisIntent } from './guardrail'
import { retrieveSopChunks } from './tools/rag'
import { getChildGrowthHistory } from './tools/mysimoka'
import { checkClinicSchedule, submitInitialRegistration } from './tools/clinic'
import { logTokenMetrics } from './logger'

export interface AgentRequest {
  query: string
  mode: 'full-context' | 'agentic-rag'
  parentId: string
  childId: string
  maxSteps?: number
}

export async function runAgent(req: AgentRequest) {
  const startedAt = Date.now()
  const toolTrace: string[] = []
  let steps = 0

  // 1. Guardrail masukan: masking PII & blokir diagnosis
  const safeQuery = maskPii(req.query)
  if (checkDiagnosisIntent(safeQuery)) {
    const latencyMs = Date.now() - startedAt
    logTokenMetrics({
      timestamp: new Date().toISOString(),
      mode: req.mode,
      query: safeQuery,
      child_id: req.childId,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      latency_ms: latencyMs,
      steps: 1,
      tool_trace: ['guardrail_blocked'],
    })

    return {
      answer:
        'Mohon maaf, layanan chatbot ini hanya menyediakan informasi administratif dan edukasi awal berdasarkan SOP klinik, bukan untuk memberikan diagnosis penyakit atau resep obat. Silakan konsultasikan langsung dengan tenaga medis di klinik.',
      metrics: { input_tokens: 0, output_tokens: 0, total_tokens: 0, latency_ms: latencyMs, steps: 1 },
      tool_trace: ['guardrail_blocked'],
    }
  }

  // 2. Siapkan konteks SOP sesuai Mode A vs Mode B
  let sopContext = ''
  if (req.mode === 'full-context') {
    const sopPath = path.join(process.cwd(), 'data', 'sop-dummy.md')
    sopContext = fs.readFileSync(sopPath, 'utf-8')
    toolTrace.push('full_context_loaded')
    steps += 1
  } else {
    // Mode B: Agentic RAG (panggil Tool 1: retrieve_sop_chunks)
    // Catatan: ganti dummyEmbedding dengan API embedding asli saat uji resmi
    const dummyEmbedding = Array.from({ length: 1536 }, () => Math.random() * 2 - 1)
    const chunks = await retrieveSopChunks(dummyEmbedding, 3)
    sopContext = chunks.map((c: any) => c.content).join('\n\n')
    toolTrace.push('retrieve_sop_chunks')
    steps += 1
  }

  // 3. Panggil Tool 2 & 3 (siap didaftarkan sebagai tool definitions di @opencode/sdk)
  const availableTools = {
    retrieve_sop_chunks: retrieveSopChunks,
    get_child_growth_history: (cid: string) => getChildGrowthHistory(req.parentId, cid),
    check_clinic_schedule: checkClinicSchedule,
    submit_initial_registration: submitInitialRegistration,
  }

  // Placeholder eksekusi @opencode/sdk (isi dengan API key LLM + parameter identik Mode A & B)
  // const session = await opencode.createSession(...)
  // const response = await session.run({ query: safeQuery, context: sopContext, tools: availableTools, maxSteps: req.maxSteps ?? 5 })

  const inputTokens = Math.ceil((safeQuery.length + sopContext.length) / 4) // estimasi sementara sebelum API LLM aktif
  const outputTokens = 45
  const totalTokens = inputTokens + outputTokens
  const latencyMs = Date.now() - startedAt

  // 4. Catat ke Token & Step Logger
  logTokenMetrics({
    timestamp: new Date().toISOString(),
    mode: req.mode,
    query: safeQuery,
    child_id: req.childId,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens,
    latency_ms: latencyMs,
    steps,
    tool_trace: toolTrace,
  })

  return {
    answer: `[Simulasi ${req.mode}] Konteks siap (${sopContext.length} karakter). Sambungkan ke API LLM untuk jawaban akhir.`,
    metrics: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      total_tokens: totalTokens,
      latency_ms: latencyMs,
      steps,
    },
    tool_trace: toolTrace,
  }
}