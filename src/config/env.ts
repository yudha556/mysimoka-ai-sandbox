import 'dotenv/config'

export type AgentMode = 'full-context' | 'agentic-rag'
export type LlmProvider = 'opencode-byok' | 'opencode' | 'openrouter' | 'groq'
export type EmbeddingProvider = 'local' | 'opencode' | 'openrouter' | 'openai-compatible' | 'mock'

const llmProvider = (process.env.LLM_PROVIDER ?? 'opencode-byok') as LlmProvider

const llmApiKey =
  llmProvider === 'opencode-byok' || llmProvider === 'opencode'
    ? (process.env.OPENCODE_API_KEY ?? '')
    : llmProvider === 'groq'
      ? (process.env.GROQ_API_KEY ?? '')
      : (process.env.OPENROUTER_API_KEY ?? '')

const llmBaseUrl =
  llmProvider === 'opencode-byok'
    ? (process.env.OPENCODE_BYOK_URL ?? '')
    : llmProvider === 'groq'
      ? 'https://api.groq.com/openai/v1'
      : ''

const llmModel =
  llmProvider === 'opencode-byok'
    ? (process.env.OPENCODE_BYOK_MODEL ?? process.env.GROQ_MODEL ?? 'qwen/qwen3.8-27b')
    : llmProvider === 'opencode'
      ? (process.env.OPENCODE_LLM_MODEL ?? 'deepseek-v4.1-flash-free')
      : llmProvider === 'groq'
        ? (process.env.GROQ_MODEL ?? 'qwen/qwen3.8-27b')
        : (process.env.OPENROUTER_LLM_MODEL ?? 'nvidia/nemotron-3.5-super-vl:free')

const embeddingProvider = (process.env.EMBEDDING_PROVIDER ?? 'local') as EmbeddingProvider

const embeddingApiUrl =
  process.env.EMBEDDING_API_URL ??
  (embeddingProvider === 'opencode'
    ? 'https://opencode.ai/inference/openai/v1/embeddings'
    : embeddingProvider === 'openrouter'
      ? 'https://openrouter.ai/api/v1/embeddings'
      : 'https://api.openai.com/v1/embeddings')

const embeddingApiKey =
  process.env.EMBEDDING_API_KEY ??
  (embeddingProvider === 'opencode'
    ? (process.env.OPENCODE_API_KEY ?? '')
    : embeddingProvider === 'openrouter'
      ? (process.env.OPENROUTER_API_KEY ?? '')
      : '')

const embeddingModel =
  process.env.EMBEDDING_MODEL ??
  (embeddingProvider === 'local'
    ? 'Xenova/paraphrase-multilingual-MiniLM-L12-v2'
    : embeddingProvider === 'opencode'
      ? (process.env.OPENCODE_EMBED_MODEL ?? 'gemini-embedding-001')
      : (process.env.OPENROUTER_EMBED_MODEL ?? 'nvidia/nemotron-3.5-embed-8b:free'))

const defaultEmbeddingDim = embeddingProvider === 'local' ? 384 : 1536

export const config = {
  port: Number(process.env.PORT ?? 3000),

  // Variabel kontrol LLM (Tabel 3.5 Proposal — identik antara Mode A dan Mode B)
  llm: {
    providerId: llmProvider,
    apiKey: llmApiKey,
    baseUrl: llmBaseUrl,
    model: llmModel,
    temperature: Number(process.env.LLM_TEMPERATURE ?? 0.1),
    maxTokens: Number(process.env.LLM_MAX_TOKENS ?? 600),
    maxSteps: Number(process.env.MAX_STEPS ?? 5),
    promptCaching: (process.env.PROMPT_CACHING_STATUS ?? 'disabled') as 'disabled' | 'enabled',
  },

  // Variabel kontrol RAG & Chunking (Tabel 3.5 Proposal)
  rag: {
    topK: Number(process.env.RAG_TOP_K ?? 4),
    chunkSize: Number(process.env.CHUNK_SIZE ?? 600),
    chunkOverlap: Number(process.env.CHUNK_OVERLAP ?? 120),
    similarityThreshold: Number(process.env.RAG_SIMILARITY_THRESHOLD ?? 0.25),
    sopFilePath: process.env.SOP_FILE_PATH ?? 'data/sop-dummy.md',
  },

  // Adapter Embedding Multilingual (default: lokal Transformers.js SBERT 384-d, gratis $0)
  embedding: {
    provider: embeddingProvider,
    apiUrl: embeddingApiUrl,
    apiKey: embeddingApiKey,
    model: embeddingModel,
    dimensions: Number(process.env.EMBEDDING_DIM ?? defaultEmbeddingDim),
    sendDimensions: process.env.EMBEDDING_SEND_DIMENSIONS !== 'false',
    mrlTruncate: process.env.EMBEDDING_MRL_TRUNCATE !== 'false',
  },

  // Autentikasi JWT Sandbox (RBAC orang tua -> child_id)
  auth: {
    jwtSecret: process.env.SANDBOX_JWT_SECRET ?? 'mysimoka-sandbox-dev-secret-change-me',
    enforceJwt: process.env.ENFORCE_JWT !== 'false',
  },

  // Mode dry-run untuk pengujian alur tanpa memanggil API LLM eksternal
  dryRun: process.env.DRY_RUN === 'true',
} as const
