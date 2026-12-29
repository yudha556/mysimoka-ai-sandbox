import 'dotenv/config'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { z } from 'zod'
import { runAgent } from './agent'

const app = new Hono()

const chatSchema = z.object({
  query: z.string().min(1),
  mode: z.enum(['full-context', 'agentic-rag']).default('agentic-rag'),
  child_id: z.string().optional(),
})

// Health check
app.get('/', (c) => c.json({ status: 'ok', service: 'mysimoka-ai-sandbox' }))

// Endpoint uji dual-mode (Mode A vs Mode B)
app.post('/chat', async (c) => {
  const body = await c.req.json().catch(() => null)
  const parsed = chatSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ error: 'Input tidak valid', details: parsed.error.flatten() }, 400)
  }

  const { query, mode, child_id } = parsed.data

  try {
    const result = await runAgent({
      query,
      mode,
      parentId: 'P-001', // sementara dummy; nanti diambil dari klaim JWT
      childId: child_id ?? 'CH-001',
    })

    return c.json({
      mode,
      child_id: child_id ?? 'CH-001',
      ...result,
    })
  } catch (err) {
    console.error('Error di /chat:', err)
    return c.json({ error: 'Terjadi kendala internal pada layanan AI' }, 500)
  }
})

const port = Number(process.env.PORT ?? 3000)
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server jalan di http://localhost:${info.port}`)
})