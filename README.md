# MySIMOKA AI Sandbox

Sandbox purwarupa layanan chatbot **Agentic RAG** (`@opencode/sdk` + `pgvector`) untuk mendukung layanan telemedicine pada ekosistem **MySIMOKA** dan **Klinik Pratama PKU Muhammadiyah Srandakan**.

## Struktur Proyek

```text
mysimoka-ai-sandbox/
├── src/
│   ├── app.ts                      # Assembly aplikasi Hono (export default)
│   ├── index.ts                    # HTTP server entrypoint (@hono/node-server)
│   ├── config/
│   │   └── env.ts                  # Variabel kontrol eksperimen & konfigurasi .env (Tabel 3.5)
│   ├── routes/
│   │   ├── health.route.ts         # GET / dan GET /config
│   │   ├── auth.route.ts           # POST /auth/mock-token (JWT uji sandbox)
│   │   └── chat.route.ts           # POST /chat (dual-mode full-context vs agentic-rag)
│   ├── security/
│   │   ├── jwt.ts                  # Sign/verify JWT & middleware RBAC orang tua
│   │   └── guardrail.ts            # Masking PII & guardrail anti-diagnosis (input/output)
│   ├── ai/
│   │   ├── prompts.ts              # System prompt Mode A (full-context) vs Mode B (agentic-rag)
│   │   ├── opencode.ts             # Host embedded @opencode/sdk + plugin custom tools
│   │   ├── agent.ts                # Orkestrator 8 langkah To-Be (RBAC -> Guardrail -> AI -> Logger)
│   │   └── tools/
│   │       ├── rag.tool.ts         # Tool 1: retrieve_sop_chunks (pgvector top-k)
│   │       ├── mysimoka.tool.ts    # Tool 2: get_child_growth_history (read-only + RBAC)
│   │       └── clinic.tool.ts      # Tool 3: check_clinic_schedule & submit_initial_registration
│   ├── rag/
│   │   ├── chunker.ts              # Chunking markdown berbasis heading + overlap terukur
│   │   ├── embedding.ts            # Adapter embedding (OpenRouter / OpenAI-compatible + MRL)
│   │   └── supabase.ts             # Klien Supabase / PostgreSQL + pgvector
│   ├── observability/
│   │   └── token-logger.ts         # Logger metrik token, latensi, steps, chunks -> logs/*.jsonl
│   └── scripts/
│       ├── ingest-sop.ts           # CLI ingesti dokumen SOP ke pgvector
│       └── eval-runner.ts          # CLI evaluasi perbandingan efisiensi token Mode A vs Mode B
├── data/
│   ├── sop-dummy.md                # Korpus SOP klinik dummy
│   ├── mock-mysimoka.json          # Data mock antropometri anak
│   └── eval-queries.json           # Dataset pertanyaan uji BB-01 s.d. BB-07
└── supabase/
    └── schema.sql                  # Referensi DDL tabel SOP & RPC match_sop_chunks
```

## Prasyarat

- **Node.js v24+** (wajib untuk `@opencode/sdk` v2.7.0 dan `@hono/cli`):
  ```powershell
  nvm install 24
  nvm use 24
  ```
- Salin `.env.example` menjadi `.env` dan isi kredensial Supabase + OpenCode (`OPENCODE_API_KEY`; model LLM `-free` bisa langsung jalan tanpa API key).

## Perintah Utama

```powershell
npm install          # Pasang dependensi
npm run build        # Kompilasi TypeScript ke dist/
npm run dev          # Jalankan server pengembangan (port 3000)
npm run ingest       # Ingesti korpus SOP (data/sop-dummy.md) ke pgvector
npm run eval         # Jalankan eksperimen komparatif Mode A vs Mode B (RM-3)
```
