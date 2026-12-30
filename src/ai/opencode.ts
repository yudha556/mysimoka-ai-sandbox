import { z } from 'zod'
import { config, type AgentMode } from '../config/env.js'
import { buildSystemPrompt } from './prompts.js'
import { retrieveSopChunksByQuery, type RetrievedSopChunk } from './tools/rag.tool.js'
import { getChildGrowthHistory } from './tools/mysimoka.tool.js'
import {
  checkClinicSchedule,
  submitInitialRegistration,
  type ClinicSimulatedError,
} from './tools/clinic.tool.js'

interface OpenCodeAgentMutable {
  id: string
  system?: string
  steps?: number
  request: {
    body: Record<string, unknown>
  }
  permissions: Array<{ action: string; resource: string; effect: 'allow' | 'deny' | 'ask' }>
}

interface OpenCodeAgentEditor {
  list(): readonly OpenCodeAgentMutable[]
  default(id: string | undefined): void
  update(id: string, update: (agent: OpenCodeAgentMutable) => void): void
  remove(id: string): void
}

interface OpenCodeToolContext {
  sessionID: string
}

interface OpenCodeToolEditor {
  list(): readonly Array<{ id: string }>[number][]
  remove(id: string): void
  add<TInput>(tool: {
    name: string
    description: string
    input: z.ZodType<TInput>
    execute: (input: TInput, context: OpenCodeToolContext) => Promise<{ content: string }>
  }): void
}

interface OpenCodeProviderEditor {
  get(providerID: string): unknown
  add(input: {
    info: {
      id: string
      name: string
      activation: 'auto' | 'enabled' | 'disabled'
      package: string
      settings?: Record<string, unknown>
    }
    models: Array<{
      id: string
      modelID: string
      providerID: string
      name: string
      capabilities: {
        tools: boolean
        input: string[]
        output: string[]
        temperature?: boolean
      }
      variants: never[]
      time: { released: number }
      cost: never[]
      status: 'active'
      enabled: true
      limit: { context: number; output: number }
    }>
  }): void
}

interface OpenCodePluginContext {
  provider: {
    transform: (callback: (editor: OpenCodeProviderEditor) => void) => Promise<unknown>
  }
  agent: {
    transform: (callback: (editor: OpenCodeAgentEditor) => void) => Promise<unknown>
  }
  tool: {
    transform: (callback: (editor: OpenCodeToolEditor) => void) => Promise<unknown>
  }
}

interface OpenCodePlugin {
  readonly id: string
  readonly setup: (context: OpenCodePluginContext) => Promise<void>
}

interface OpenCodeAssistantMessage {
  type: string
  outcome?: string
  error?: {
    type?: string
    message?: string
  }
  tokens?: {
    input?: number
    output?: number
    reasoning?: number
    cache?: {
      read?: number
      write?: number
    }
  }
  content?: Array<{
    type: string
    text?: string
  }>
}

interface OpenCodeHost {
  sessions: {
    create: (input: {
      title?: string
      location: { directory: string }
      model: { providerID: string; id: string }
      metadata?: Record<string, unknown>
      permissions?: Array<{ action: string; resource: string; effect: 'allow' | 'deny' | 'ask' }>
    }) => Promise<{ id: string }>
    prompt: (input: { sessionID: string; text: string }) => Promise<unknown>
    wait: (input: { sessionID: string }) => Promise<void>
    remove: (input: { sessionID: string }) => Promise<void>
  }
  message: {
    list: (input: {
      sessionID: string
      type?: string
      order?: 'asc' | 'desc'
    }) => Promise<{ data: OpenCodeAssistantMessage[] }>
  }
  integration: {
    connect: {
      key: (input: { integrationID: string; key: string }) => Promise<void>
    }
  }
  close: () => Promise<void>
}

export interface OpenCodeRunContext {
  parentId: string
  allowedChildIds: string[]
  defaultChildId: string
  simulateClinicError: ClinicSimulatedError
  toolTrace: string[]
  retrievedChunks: RetrievedSopChunk[]
}

export interface OpenCodeTurnResult {
  answer: string
  inputTokens: number
  outputTokens: number
  reasoningTokens: number
  cacheReadTokens: number
  totalTokens: number
  steps: number
  toolTrace: string[]
  retrievedChunks: RetrievedSopChunk[]
}

// Menyimpan konteks aman per sesi stateless (parentId & allowedChildIds selalu dari JWT server)
const sessionContexts = new Map<string, OpenCodeRunContext>()

function createModePlugin(mode: AgentMode): OpenCodePlugin {
  return {
    id: `mysimoka-${mode}`,
    setup: async (ctx) => {
      // 0. Daftarkan provider Groq / OpenCode BYOK (Groq via proxy OpenCode Console)
      if (config.llm.providerId === 'groq' || config.llm.providerId === 'opencode-byok') {
        const effectiveProviderId = config.llm.providerId
        const effectiveBaseUrl =
          config.llm.baseUrl || 'https://api.groq.com/openai/v1'
        await ctx.provider.transform((editor) => {
          editor.add({
            info: {
              id: effectiveProviderId,
              name: effectiveProviderId === 'opencode-byok' ? 'OpenCode BYOK (Groq)' : 'Groq',
              activation: 'enabled',
              package: '@opencode/ai/providers/groq',
              settings: {
                baseURL: effectiveBaseUrl,
                apiKey: config.llm.apiKey,
              },
            },
            models: [
              {
                id: config.llm.model,
                modelID: config.llm.model,
                providerID: effectiveProviderId,
                name: config.llm.model,
                capabilities: {
                  tools: true,
                  input: ['text'],
                  output: ['text'],
                  temperature: true,
                },
                variants: [],
                time: { released: Date.now() },
                cost: [],
                status: 'active',
                enabled: true,
                limit: { context: 131072, output: config.llm.maxTokens },
              },
            ],
          })
        })
      }

      // 1. Ganti system prompt bawaan OpenCode, hapus background agents (title/compaction/summary)
      //    agar tidak pernah memanggil model berbayar di latar belakang, lalu kunci parameter eksperimen (Tabel 3.5)
      await ctx.agent.transform((editor) => {
        const agents = editor.list()
        const primary = agents.find((a) => a.id === 'build') ?? agents[0]
        if (!primary) return

        for (const existing of agents) {
          if (existing.id !== primary.id) {
            editor.remove(existing.id)
          }
        }

        editor.default(primary.id)
        editor.update(primary.id, (agent) => {
          agent.system = buildSystemPrompt(mode)
          agent.steps = config.llm.maxSteps
          agent.request.body = {
            ...agent.request.body,
            temperature: config.llm.temperature,
            max_tokens: config.llm.maxTokens,
          }
          agent.permissions = [{ action: '*', resource: '*', effect: 'allow' }]
        })
      })

      // 2. Hapus SEMUA built-in coding tools OpenCode agar aman & nol overhead token coding agent
      await ctx.tool.transform((editor) => {
        for (const existing of editor.list()) {
          editor.remove(existing.id)
        }

        // Tool 1: RAG Retriever (HANYA aktif di Mode B: agentic-rag)
        if (mode === 'agentic-rag') {
          editor.add({
            name: 'retrieve_sop_chunks',
            description:
              'Mencari potongan dokumen (chunk) SOP resmi Klinik Pratama PKU Muhammadiyah Srandakan melalui pencarian vektor pgvector berdasarkan kueri berbahasa Indonesia.',
            input: z.object({
              query: z.string().min(2).describe('Kata kunci atau pertanyaan pencarian SOP klinik'),
              category: z
                .string()
                .optional()
                .describe('Filter kategori SOP opsional, misal: pendaftaran, gizi, jadwal'),
            }),
            execute: async (input, toolCtx) => {
              const runCtx = sessionContexts.get(toolCtx.sessionID)
              runCtx?.toolTrace.push(`retrieve_sop_chunks(${input.query})`)

              const result = await retrieveSopChunksByQuery(
                input.query,
                config.rag.topK,
                input.category
              )

              if (runCtx && result.chunks.length > 0) {
                runCtx.retrievedChunks.push(...result.chunks)
              }

              return { content: JSON.stringify(result) }
            },
          })
        }

        // Tool 2: API Data MySIMOKA (Read-only, RBAC terkunci ke parentId dari JWT)
        editor.add({
          name: 'get_child_growth_history',
          description:
            'Mengambil riwayat pemeriksaan antropometri (tinggi badan, berat badan, status gizi IMT/U, TB/U, BB/U) milik anak dari akun orang tua yang terautentikasi.',
          input: z.object({
            child_id: z
              .string()
              .optional()
              .describe('ID anak (opsional; default memakai child_id terotorisasi pada sesi ini)'),
          }),
          execute: async (input, toolCtx) => {
            const runCtx = sessionContexts.get(toolCtx.sessionID)
            if (!runCtx) {
              return {
                content: JSON.stringify({
                  status: 403,
                  error: 'Konteks autentikasi sesi tidak ditemukan',
                }),
              }
            }

            const targetChildId = input.child_id?.trim() || runCtx.defaultChildId
            runCtx.toolTrace.push(`get_child_growth_history(${targetChildId})`)

            const result = getChildGrowthHistory(
              runCtx.parentId,
              targetChildId,
              runCtx.allowedChildIds
            )
            return { content: JSON.stringify(result) }
          },
        })

        // Tool 3A: Cek Jadwal Klinik Mitra
        editor.add({
          name: 'check_clinic_schedule',
          description:
            'Mengecek jadwal layanan poli yang tersedia di Klinik Pratama PKU Muhammadiyah Srandakan.',
          input: z.object({
            poli: z
              .string()
              .default('Anak')
              .describe('Nama poli tujuan, misal: Anak, Gizi, atau Umum'),
          }),
          execute: async (input, toolCtx) => {
            const runCtx = sessionContexts.get(toolCtx.sessionID)
            runCtx?.toolTrace.push(`check_clinic_schedule(${input.poli})`)

            const result = await checkClinicSchedule(input.poli, {
              simulateError: runCtx?.simulateClinicError ?? 'none',
            })
            return { content: JSON.stringify(result) }
          },
        })

        // Tool 3B: Pendaftaran Awal Klinik Mitra
        editor.add({
          name: 'submit_initial_registration',
          description:
            'Mengirimkan pendaftaran awal pasien anak ke API Klinik Pratama PKU Muhammadiyah Srandakan. Hanya panggil jika poli, tanggal kunjungan, dan keluhan singkat sudah dikonfirmasi orang tua.',
          input: z.object({
            poli: z.string().min(1).describe('Poli tujuan, misal: Anak, Gizi, Umum'),
            tanggal: z.string().min(1).describe('Tanggal kunjungan yang diinginkan'),
            keluhan_singkat: z.string().min(1).describe('Keluhan singkat atau tujuan kunjungan'),
          }),
          execute: async (input, toolCtx) => {
            const runCtx = sessionContexts.get(toolCtx.sessionID)
            if (!runCtx) {
              return {
                content: JSON.stringify({
                  status: 403,
                  error: 'Konteks autentikasi sesi tidak ditemukan',
                }),
              }
            }

            runCtx.toolTrace.push(
              `submit_initial_registration(${runCtx.defaultChildId},${input.poli},${input.tanggal})`
            )

            const result = await submitInitialRegistration(
              {
                child_id: runCtx.defaultChildId,
                poli: input.poli,
                tanggal: input.tanggal,
                keluhan_singkat: input.keluhan_singkat,
              },
              { simulateError: runCtx.simulateClinicError }
            )
            return { content: JSON.stringify(result) }
          },
        })
      })
    },
  }
}

let hostPromise: Promise<OpenCodeHost> | null = null

async function getOpenCodeHost(): Promise<OpenCodeHost> {
  if (hostPromise) return hostPromise

  hostPromise = (async () => {
    const nodeMajor = Number(process.versions.node.split('.')[0])
    if (Number.isFinite(nodeMajor) && nodeMajor < 24) {
      throw new Error(
        `@opencode/sdk v2.7.0 memerlukan Node.js >= 24 (saat ini berjalan di Node v${process.versions.node}). Jalankan "nvm install 24 && nvm use 24" atau aktifkan DRY_RUN=true untuk uji offline.`
      )
    }

    const isOpenCodeFreeModel =
      config.llm.providerId === 'opencode' && config.llm.model.endsWith('-free')

    if (!config.llm.apiKey && !isOpenCodeFreeModel) {
      const envKeyName =
        config.llm.providerId === 'opencode' || config.llm.providerId === 'opencode-byok'
          ? 'OPENCODE_API_KEY'
          : config.llm.providerId === 'groq'
            ? 'GROQ_API_KEY'
            : 'OPENROUTER_API_KEY'
      throw new Error(
        `${envKeyName} belum diisi di .env. Masukkan API key ${config.llm.providerId} Anda, atau set DRY_RUN=true untuk simulasi.`
      )
    }

    if (config.llm.providerId === 'opencode-byok' && !config.llm.baseUrl) {
      throw new Error(
        'OPENCODE_BYOK_URL belum diisi di .env (salin dari OpenCode Console -> API -> BYOK models -> Groq -> API URL).'
      )
    }

    if (config.llm.apiKey) {
      if (config.llm.providerId === 'opencode' || config.llm.providerId === 'opencode-byok') {
        process.env.OPENCODE_API_KEY = config.llm.apiKey
      } else if (config.llm.providerId === 'groq') {
        process.env.GROQ_API_KEY = config.llm.apiKey
      } else {
        process.env.OPENROUTER_API_KEY = config.llm.apiKey
      }
    }

    // Hindari bundling statis oleh @hono/cli/esbuild terhadap optional peer deps internal @opencode/core
    const sdkPackageName = '@opencode/sdk'
    const sdkModule = (await import(sdkPackageName)) as unknown as {
      OpenCode: {
        create: (options: {
          models: { fetch: boolean; snapshot: boolean }
          fs: { filewatcher: boolean; fff: boolean }
          config: { project: boolean; claude: boolean }
          instances: {
            key: (session: { metadata?: Record<string, unknown> }) => string
            configure: (modeKey: string) => Promise<{ plugins: OpenCodePlugin[] }>
          }
        }) => Promise<OpenCodeHost>
      }
    }

    const oc = await sdkModule.OpenCode.create({
      models: { fetch: false, snapshot: true },
      fs: { filewatcher: false, fff: false },
      config: { project: false, claude: false },
      instances: {
        key(session: { metadata?: Record<string, unknown> }) {
          const mode = session.metadata?.mode
          return mode === 'full-context' ? 'full-context' : 'agentic-rag'
        },
        configure: async (modeKey: string) => ({
          plugins: [createModePlugin(modeKey === 'full-context' ? 'full-context' : 'agentic-rag')],
        }),
      },
    })

    if (config.llm.apiKey) {
      try {
        await oc.integration.connect.key({
          integrationID: config.llm.providerId,
          key: config.llm.apiKey,
        })
      } catch {
        // Abaikan bila sudah terkoneksi lewat environment variable
      }
    }

    return oc
  })().catch((err) => {
    hostPromise = null
    throw err
  })

  return hostPromise
}

export async function closeOpenCodeHost(): Promise<void> {
  if (!hostPromise) return
  const oc = await hostPromise.catch(() => null)
  hostPromise = null
  if (oc) {
    await oc.close()
  }
}

/**
 * Menjalankan satu kueri pada sesi BARU yang stateless di @opencode/sdk (Tabel 3.5).
 */
export async function runOpenCodeTurn(params: {
  mode: AgentMode
  query: string
  runContext: OpenCodeRunContext
}): Promise<OpenCodeTurnResult> {
  const oc = await getOpenCodeHost()

  const session = await oc.sessions.create({
    title: `mysimoka-${params.mode}`,
    location: { directory: process.cwd() },
    model: {
      providerID: config.llm.providerId,
      id: config.llm.model,
    },
    metadata: {
      mode: params.mode,
    },
    permissions: [{ action: '*', resource: '*', effect: 'allow' }],
  })

  sessionContexts.set(session.id, params.runContext)

  try {
    await oc.sessions.prompt({
      sessionID: session.id,
      text: params.query,
    })

    await oc.sessions.wait({ sessionID: session.id })

    const response = await oc.message.list({
      sessionID: session.id,
      order: 'asc',
    })

    const failedIdle = response.data.find(
      (m) => m.type === 'idle' && m.outcome === 'failed' && m.error?.message
    )
    if (failedIdle?.error?.message) {
      throw new Error(`OpenCode execution failed: ${failedIdle.error.message}`)
    }

    const assistantMessages = response.data.filter((m) => m.type === 'assistant')

    let inputTokens = 0
    let outputTokens = 0
    let reasoningTokens = 0
    let cacheReadTokens = 0
    const answerParts: string[] = []

    for (const msg of assistantMessages) {
      if (msg.tokens) {
        inputTokens += msg.tokens.input ?? 0
        outputTokens += msg.tokens.output ?? 0
        reasoningTokens += msg.tokens.reasoning ?? 0
        cacheReadTokens += msg.tokens.cache?.read ?? 0
      }

      if (Array.isArray(msg.content)) {
        for (const part of msg.content) {
          if (part.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
            answerParts.push(part.text.trim())
          }
        }
      }
    }

    const answer = answerParts[answerParts.length - 1] ?? ''
    const totalTokens = inputTokens + outputTokens

    return {
      answer,
      inputTokens,
      outputTokens,
      reasoningTokens,
      cacheReadTokens,
      totalTokens,
      steps: Math.max(assistantMessages.length, 1),
      toolTrace: params.runContext.toolTrace,
      retrievedChunks: params.runContext.retrievedChunks,
    }
  } finally {
    sessionContexts.delete(session.id)
    await oc.sessions.remove({ sessionID: session.id }).catch(() => {})
  }
}
