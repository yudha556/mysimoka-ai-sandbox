import 'dotenv/config';
import { serve } from '@hono/node-server';
import app from './app.js';
import { config } from './config/env.js';
import { closeOpenCodeHost } from './ai/opencode.js';
const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    console.log(`MySIMOKA AI Sandbox berjalan di http://localhost:${info.port}`);
});
async function shutdown() {
    console.log('Menutup layanan sandbox...');
    await closeOpenCodeHost();
    server.close();
    process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
