import { config } from '../config/env.js'

function l2Normalize(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1
  return vec.map((v) => v / norm)
}

/**
 * Vektor embedding deterministik untuk smoke test offline saat `EMBEDDING_PROVIDER=mock`.
 */
function createDeterministicMockEmbedding(text: string, dim: number): number[] {
  const vec = new Array<number>(dim).fill(0)
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (tokens.length === 0) {
    vec[0] = 1
    return vec
  }

  for (const token of tokens) {
    let hash = 2166136261
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i)
      hash = Math.imul(hash, 16777619)
    }
    const idx = Math.abs(hash) % dim
    const sign = (hash & 1) === 0 ? 1 : -1
    vec[idx] += sign
  }

  return l2Normalize(vec)
}

type LocalFeatureExtractor = (
  text: string,
  options: { pooling: 'mean'; normalize: boolean }
) => Promise<{ data: Float32Array | number[] }>

let localPipelinePromise: Promise<LocalFeatureExtractor> | null = null

async function getLocalEmbeddingPipeline(): Promise<LocalFeatureExtractor> {
  if (localPipelinePromise) return localPipelinePromise

  localPipelinePromise = (async () => {
    const pkgName = '@huggingface/transformers'
    const transformers = (await import(pkgName)) as unknown as {
      pipeline: (
        task: 'feature-extraction',
        model: string,
        options?: { dtype?: string }
      ) => Promise<LocalFeatureExtractor>
    }

    return transformers.pipeline('feature-extraction', config.embedding.model, {
      dtype: 'q8',
    })
  })().catch((err) => {
    localPipelinePromise = null
    throw err
  })

  return localPipelinePromise
}

async function embedTextLocal(cleaned: string): Promise<number[]> {
  const extractor = await getLocalEmbeddingPipeline()
  const output = await extractor(cleaned, { pooling: 'mean', normalize: true })
  const vector = Array.from(output.data)

  if (config.embedding.dimensions > 0 && vector.length > config.embedding.dimensions) {
    return l2Normalize(vector.slice(0, config.embedding.dimensions))
  }

  return vector
}

/**
 * Adapter embedding multilingual:
 * - `local` (default, gratis $0): Transformers.js ONNX (`Xenova/paraphrase-multilingual-MiniLM-L12-v2`, 384-d)
 * - `opencode` / `openrouter` / `openai-compatible`: HTTP `/v1/embeddings`
 * - `mock`: vektor hash deterministik untuk smoke test offline
 */
export async function embedText(text: string): Promise<number[]> {
  const cleaned = text.trim()
  if (!cleaned) {
    throw new Error('Teks untuk embedding tidak boleh kosong')
  }

  if (config.embedding.provider === 'mock') {
    return createDeterministicMockEmbedding(cleaned, config.embedding.dimensions)
  }

  if (config.embedding.provider === 'local') {
    return embedTextLocal(cleaned)
  }

  if (!config.embedding.apiKey) {
    throw new Error(
      'API key embedding belum diisi. Gunakan EMBEDDING_PROVIDER=local (gratis $0) atau isi API key provider embedding di .env.'
    )
  }

  const body: Record<string, unknown> = {
    model: config.embedding.model,
    input: cleaned,
  }

  if (config.embedding.dimensions > 0 && config.embedding.sendDimensions) {
    body.dimensions = config.embedding.dimensions
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.embedding.apiKey}`,
  }

  if (config.embedding.apiUrl.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = process.env.OPENROUTER_SITE_URL ?? 'https://mysimoka.local'
    headers['X-Title'] = process.env.OPENROUTER_APP_NAME ?? 'MySIMOKA AI Sandbox'
  }

  const response = await fetch(config.embedding.apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    throw new Error(`Embedding API gagal (${response.status}): ${errBody.slice(0, 300)}`)
  }

  const json = (await response.json()) as {
    data?: Array<{ embedding?: number[] }>
  }

  const vector = json.data?.[0]?.embedding
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error('Respons Embedding API tidak memuat array vektor yang valid')
  }

  if (
    config.embedding.dimensions > 0 &&
    vector.length > config.embedding.dimensions &&
    config.embedding.mrlTruncate
  ) {
    return l2Normalize(vector.slice(0, config.embedding.dimensions))
  }

  return vector
}
