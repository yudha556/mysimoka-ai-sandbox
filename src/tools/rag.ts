import { supabase } from '../supabase'

export async function retrieveSopChunks(
  queryEmbedding: number[],
  topK = 5,
  category?: string
) {
  const { data, error } = await supabase.rpc('match_sop_chunks', {
    query_embedding: queryEmbedding,
    match_count: topK,
    filter_category: category ?? null,
  })

  if (error) {
    throw new Error(`RAG retrieval gagal: ${error.message}`)
  }

  return data ?? []
}