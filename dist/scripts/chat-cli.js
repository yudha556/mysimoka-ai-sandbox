import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { config } from '../config/env.js';
import { runAgent } from '../ai/agent.js';
import { closeOpenCodeHost } from '../ai/opencode.js';
import { getChildIdsForParent } from '../ai/tools/mysimoka.tool.js';
async function main() {
    let mode = 'agentic-rag';
    let parentId = 'P-001';
    let childId = 'CH-001';
    let simulateClinicError = 'none';
    const rl = readline.createInterface({ input, output });
    console.log('==================================================================');
    console.log('  MySIMOKA AI Sandbox — Terminal Chat Uji Interaktif (Tanpa UI)');
    console.log('==================================================================');
    console.log(`LLM       : ${config.llm.providerId}/${config.llm.model}`);
    console.log(`Embedding : ${config.embedding.provider}/${config.embedding.model} (${config.embedding.dimensions}-d)`);
    console.log(`Akun Uji  : parent=${parentId}, child=${childId} | mode=${mode}`);
    console.log('');
    console.log('Perintah cepat:');
    console.log('  /mode agentic-rag | /mode full-context   -> Ganti Mode B vs Mode A');
    console.log('  /user P-001 CH-001 | /user P-002 CH-002  -> Ganti akun orang tua & anak');
    console.log('  /user P-001 CH-002                       -> Uji RBAC lintas anak (BB-03)');
    console.log('  /error none | /error 500 | /error timeout -> Uji galat API klinik (BB-07)');
    console.log('  /exit                                    -> Keluar');
    console.log('------------------------------------------------------------------');
    try {
        while (true) {
            let line = '';
            try {
                line = (await rl.question(`\n[${mode} | ${parentId}/${childId}] Kamu > `)).trim();
            }
            catch {
                break;
            }
            if (!line)
                continue;
            if (line === '/exit' || line === '/quit')
                break;
            if (line.startsWith('/mode ')) {
                const next = line.slice('/mode '.length).trim();
                if (next === 'full-context' || next === 'agentic-rag') {
                    mode = next;
                    console.log(`Mode diganti ke: ${mode}`);
                }
                else {
                    console.log('Gunakan: /mode agentic-rag atau /mode full-context');
                }
                continue;
            }
            if (line.startsWith('/user ')) {
                const parts = line.slice('/user '.length).trim().split(/\s+/);
                if (parts.length >= 2) {
                    parentId = parts[0];
                    childId = parts[1];
                    console.log(`Akun diganti ke: parent=${parentId}, target child=${childId}`);
                }
                else {
                    console.log('Gunakan: /user <parent_id> <child_id> (contoh: /user P-002 CH-002)');
                }
                continue;
            }
            if (line.startsWith('/error ')) {
                const next = line.slice('/error '.length).trim();
                if (next === 'none' || next === '500' || next === 'timeout') {
                    simulateClinicError = next;
                    console.log(`Simulasi error API klinik: ${simulateClinicError}`);
                }
                else {
                    console.log('Gunakan: /error none | /error 500 | /error timeout');
                }
                continue;
            }
            rl.pause();
            const startTick = Date.now();
            const timer = setInterval(() => {
                const sec = Math.floor((Date.now() - startTick) / 1000);
                process.stdout.write(`\r...memproses via @opencode/sdk (${sec}d)...`);
            }, 1000);
            process.stdout.write('...memproses via @opencode/sdk (0d)...');
            try {
                const allowedChildIds = getChildIdsForParent(parentId);
                const res = await runAgent({
                    query: line,
                    mode,
                    parentId,
                    allowedChildIds,
                    childId,
                    simulateClinicError,
                });
                clearInterval(timer);
                process.stdout.write('\r' + ' '.repeat(50) + '\r');
                console.log(`\nBot (${mode}) >\n${res.answer}`);
                console.log('\n--- Metrik & Jejak ---');
                console.log(`Status: ${res.status} | Steps: ${res.metrics.steps} | Latency: ${res.metrics.latency_ms}ms`);
                console.log(`Tokens: input=${res.metrics.input_tokens}, output=${res.metrics.output_tokens}, reasoning=${res.metrics.reasoning_tokens}, total=${res.metrics.total_tokens}`);
                console.log(`Tools : [${res.tool_trace.join(', ')}]`);
                if (res.retrieved_chunks.length > 0) {
                    console.log('Chunks (pgvector top-k):');
                    for (const c of res.retrieved_chunks) {
                        console.log(`  - chunk#${c.chunk_index ?? '?'} (sim=${c.similarity}): ${c.snippet.replace(/\n/g, ' ')}...`);
                    }
                }
                if (res.guardrail.triggered) {
                    console.log(`Guardrail: triggered (${res.guardrail.reason ?? 'pii_masked'}), pii=[${res.guardrail.pii_masked_entities.join(', ')}]`);
                }
            }
            catch (err) {
                clearInterval(timer);
                process.stdout.write('\r' + ' '.repeat(50) + '\r');
                const msg = err instanceof Error ? err.message : String(err);
                console.error(`\n[ERROR] ${msg}`);
            }
            finally {
                rl.resume();
            }
        }
    }
    finally {
        rl.close();
        await closeOpenCodeHost();
    }
}
main().catch((err) => {
    console.error(err);
    process.exit(1);
});
