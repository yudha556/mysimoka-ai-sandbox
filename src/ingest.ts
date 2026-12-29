import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { supabase } from './supabase'

// Helper sementara untuk dummy vector 1536 dimensi (ganti dengan API embedding asli nanti)
function generateDummyEmbedding(dim = 1536): number[] {
  return Array.from({ length: dim }, () => Math.random() * 2 - 1)
}

// Chunking sederhana berbasis paragraf
function chunkText(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((c) => c.trim())
    .filter((c) => c.length > 20)
}

async function runIngest() {
  const filePath = path.join(process.cwd(), 'data', 'sop-dummy.md')
  const rawContent = fs.readFileSync(filePath, 'utf-8')
  const chunks = chunkText(rawContent)

  // 1. Insert dokumen induk
  const { data: doc, error: docError } = await supabase
    .from('sop_documents')
    .insert({
      title: 'SOP Layanan & Pendaftaran Awal Klinik (Dummy)',
      category: 'pendaftaran',
      version: 'v1.0-dummy',
      source_name: 'sop-dummy.md',
    })
    .select()
    .single()

  if (docError || !doc) {
    throw new Error(`Gagal insert sop_documents: ${docError?.message}`)
  }

  console.log(`Dokumen masuk: ${doc.id} (${chunks.length} chunks)`)

  // 2. Insert tiap chunk ke sop_chunks
  const rows = chunks.map((content, idx) => ({
    document_id: doc.id,
    chunk_index: idx,
    content,
    embedding: generateDummyEmbedding(1536),
    metadata: { section: idx + 1, source: 'sop-dummy.md' },
  }))

  const { error: chunkError } = await supabase.from('sop_chunks').insert(rows)
  if (chunkError) {
    throw new Error(`Gagal insert sop_chunks: ${chunkError.message}`)
  }

  console.log('Ingesti SOP dummy selesai!')
}

runIngest().catch(console.error)