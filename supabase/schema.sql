-- Referensi skema pgvector untuk MySIMOKA AI Sandbox (Supabase / PostgreSQL 16)
-- Default 384 dimensi sesuai model embedding multilingual lokal:
-- Xenova/paraphrase-multilingual-MiniLM-L12-v2 (384-d, gratis $0, selaras SBERT Bab II).

create extension if not exists vector;

create table if not exists sop_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'umum',
  version text not null default 'v1.0',
  source_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists sop_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references sop_documents(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  embedding vector(384) not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists sop_chunks_document_id_idx on sop_chunks(document_id);

create index if not exists sop_chunks_embedding_hnsw_idx
  on sop_chunks
  using hnsw (embedding vector_cosine_ops);

-- Jika tabel sop_chunks sebelumnya sudah dibuat dengan vector(1536), jalankan 3 baris migrasi berikut:
-- truncate table sop_chunks;
-- alter table sop_chunks alter column embedding type vector(384);
-- drop index if exists sop_chunks_embedding_hnsw_idx;
-- create index sop_chunks_embedding_hnsw_idx on sop_chunks using hnsw (embedding vector_cosine_ops);

-- RPC pencarian top-k cosine similarity yang dipanggil Tool 1 (retrieve_sop_chunks)
drop function if exists match_sop_chunks(vector, int, text);

create or replace function match_sop_chunks(
  query_embedding vector(384),
  match_count int default 4,
  filter_category text default null
)
returns table (
  id uuid,
  document_id uuid,
  document_title text,
  category text,
  chunk_index int,
  content text,
  metadata jsonb,
  similarity float
)
language sql
stable
as $$
  select
    c.id,
    c.document_id,
    d.title as document_title,
    d.category,
    c.chunk_index,
    c.content,
    c.metadata,
    1 - (c.embedding <=> query_embedding) as similarity
  from sop_chunks c
  join sop_documents d on d.id = c.document_id
  where filter_category is null or d.category = filter_category
  order by c.embedding <=> query_embedding
  limit match_count;
$$;
