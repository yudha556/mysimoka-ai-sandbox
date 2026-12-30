import { Hono } from 'hono';
import { config } from '../config/env.js';
export const healthRoute = new Hono();
healthRoute.get('/', (c) => c.json({
    status: 'ok',
    service: 'mysimoka-ai-sandbox',
    node_version: process.versions.node,
    dry_run: config.dryRun,
}));
healthRoute.get('/config', (c) => c.json({
    llm: {
        provider: config.llm.providerId,
        model: config.llm.model,
        temperature: config.llm.temperature,
        max_tokens: config.llm.maxTokens,
        max_steps: config.llm.maxSteps,
        prompt_caching: config.llm.promptCaching,
        api_key_configured: Boolean(config.llm.apiKey),
    },
    rag: config.rag,
    embedding: {
        provider: config.embedding.provider,
        model: config.embedding.model,
        dimensions: config.embedding.dimensions,
        api_key_configured: Boolean(config.embedding.apiKey),
    },
    auth: {
        enforce_jwt: config.auth.enforceJwt,
    },
    dry_run: config.dryRun,
}));
