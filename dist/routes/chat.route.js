import { Hono } from 'hono';
import { z } from 'zod';
import { requireParentAuth } from '../security/jwt.js';
import { runAgent } from '../ai/agent.js';
export const chatRoute = new Hono();
const chatSchema = z.object({
    query: z.string().min(1, 'Pertanyaan tidak boleh kosong'),
    mode: z.enum(['full-context', 'agentic-rag']).default('agentic-rag'),
    child_id: z.string().optional(),
    simulate_clinic_error: z.enum(['none', '500', 'timeout']).optional(),
    run_id: z.string().optional(),
});
chatRoute.post('/', requireParentAuth, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = chatSchema.safeParse(body);
    if (!parsed.success) {
        return c.json({ error: 'Input tidak valid', details: parsed.error.flatten() }, 400);
    }
    const claims = c.get('parentClaims');
    const { query, mode, child_id, simulate_clinic_error, run_id } = parsed.data;
    const resolvedChildId = child_id ?? claims.allowed_child_ids[0] ?? '';
    try {
        const result = await runAgent({
            query,
            mode,
            parentId: claims.sub,
            allowedChildIds: claims.allowed_child_ids,
            childId: resolvedChildId,
            simulateClinicError: simulate_clinic_error,
            runId: run_id,
        });
        return c.json({
            mode,
            parent_id: claims.sub,
            child_id: resolvedChildId,
            ...result,
        }, result.status === 403 ? 403 : 200);
    }
    catch (err) {
        const message = err instanceof Error ? err.message : 'Terjadi kendala internal pada layanan AI';
        console.error('Error di /chat:', err);
        return c.json({ error: message }, 500);
    }
});
