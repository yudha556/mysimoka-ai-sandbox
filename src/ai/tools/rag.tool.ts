import { config } from '../../config/env.js'
import { embedText } from '../../rag/embedding.js'
import { getSupabaseClient } from '../../rag/supabase.js'

export interface RetrievedSopChunk {
  id?: string
  document_id?: string
  document_title?: string
  category?: string
  chunk_index?: number
  content: string
  metadata?: Record<string, unknown>
  similarity: number
}

/**
 * Tool 1: RAG Retriever (khusus Mode B: Agentic RAG).
 * Mengubah kueri teks menjadi embedding multilingual, lalu melakukan pencarian top-k
 * cosine similarity pada tabel sop_chunks (terisolasi dari vektor wajah 512-d).
 */
export async function retrieveSopChunksByQuery(
  query: string,
  topK = config.rag.topK,
  category?: string
): Promise<{
  status: 200 | 500
  chunks: RetrievedSopChunk[]
  error?: string
}> {
  try {
    const queryEmbedding = await embedText(query)
    const supabase = getSupabaseClient()

    const { data, error } = await supabase.rpc('match_sop_chunks', {
      query_embedding: queryEmbedding,
      match_count: topK,
      filter_category: category ?? null,
    })

    if (error) {
      return {
        status: 500,
        chunks: [],
        error: `RAG retrieval gagal: ${error.message}`,
      }
    }

    const rawChunks = (data ?? []) as RetrievedSopChunk[]
    const filtered = rawChunks.filter(
      (c) => typeof c.similarity !== 'number' || c.similarity >= config.rag.similarityThreshold
    )

    return {
      status: 200,
      chunks: filtered,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      status: 500,
      chunks: [],
      error: `RAG retrieval error: ${message}`,
    }
  }
}
