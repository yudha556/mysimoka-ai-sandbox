import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/env.js';
import { chunkMarkdownWithOverlap } from '../rag/chunker.js';
import { embedText } from '../rag/embedding.js';
import { getSupabaseClient } from '../rag/supabase.js';
async function runIngest() {
    const filePath = path.resolve(process.cwd(), config.rag.sopFilePath);
    const sourceName = path.basename(filePath);
    const rawContent = fs.readFileSync(filePath, 'utf-8');
    const chunks = chunkMarkdownWithOverlap(rawContent, config.rag.chunkSize, config.rag.chunkOverlap);
    console.log(`Memulai ingesti "${sourceName}": ${rawContent.length} karakter -> ${chunks.length} chunks (size=${config.rag.chunkSize}, overlap=${config.rag.chunkOverlap}, embedding=${config.embedding.provider}/${config.embedding.model})`);
    const supabase = getSupabaseClient();
    // Idempotent: hapus versi lama dari source_name yang sama agar tidak duplikat saat re-ingest
    const { error: deleteErr } = await supabase
        .from('sop_documents')
        .delete()
        .eq('source_name', sourceName);
    if (deleteErr) {
        throw new Error(`Gagal membersihkan dokumen lama: ${deleteErr.message}`);
    }
    const { data: doc, error: docError } = await supabase
        .from('sop_documents')
        .insert({
        title: 'SOP Layanan Telemedicine & Pendaftaran Awal Klinik (Sandbox)',
        category: 'pendaftaran',
        version: 'v1.1-sandbox',
        source_name: sourceName,
    })
        .select()
        .single();
    if (docError || !doc) {
        throw new Error(`Gagal insert sop_documents: ${docError?.message}`);
    }
    const rows = [];
    for (const chunk of chunks) {
        const embedding = await embedText(chunk.content);
        rows.push({
            document_id: doc.id,
            chunk_index: chunk.chunkIndex,
            content: chunk.content,
            embedding,
            metadata: {
                section: chunk.sectionTitle,
                source: sourceName,
                chunk_size: config.rag.chunkSize,
                chunk_overlap: config.rag.chunkOverlap,
                char_count: chunk.charCount,
            },
        });
    }
    const { error: chunkError } = await supabase.from('sop_chunks').insert(rows);
    if (chunkError) {
        throw new Error(`Gagal insert sop_chunks: ${chunkError.message}`);
    }
    console.log(`Ingesti selesai! Document ID: ${doc.id} (${rows.length} chunks tersimpan ke pgvector).`);
}
runIngest().catch((err) => {
    console.error('Ingesti gagal:', err);
    process.exit(1);
});
