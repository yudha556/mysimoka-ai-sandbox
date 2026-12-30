import { Hono } from 'hono';
import { z } from 'zod';
import { signSandboxJwt } from '../security/jwt.js';
import { getChildIdsForParent } from '../ai/tools/mysimoka.tool.js';
export const authRoute = new Hono();
const mockTokenSchema = z.object({
    parent_id: z.string().min(1).default('P-001'),
    role: z.enum(['parent', 'teacher', 'admin']).default('parent'),
});
authRoute.post('/mock-token', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = mockTokenSchema.safeParse(body);
    if (!parsed.success) {
        return c.json({ error: 'Input mock-token tidak valid', details: parsed.error.flatten() }, 400);
    }
    const { parent_id, role } = parsed.data;
    const allowedChildIds = getChildIdsForParent(parent_id);
    const token = signSandboxJwt({
        sub: parent_id,
        role,
        allowed_child_ids: allowedChildIds,
    });
    return c.json({
        token,
        claims: {
            sub: parent_id,
            role,
            allowed_child_ids: allowedChildIds,
        },
    });
});
