import { config } from '../config/env.js';
import { maskPii, checkDiagnosisIntent, checkEmergencyIntent, applyOutputGuardrail, DIAGNOSIS_REFUSAL_MESSAGE, EMERGENCY_REFUSAL_MESSAGE, } from '../security/guardrail.js';
import { logTokenMetrics, serializeRetrievedChunks } from '../observability/token-logger.js';
import { loadFullSopCorpus } from './prompts.js';
import { runOpenCodeTurn } from './opencode.js';
import { getKnownPrivateNames, getChildGrowthHistory } from './tools/mysimoka.tool.js';
import { retrieveSopChunksByQuery } from './tools/rag.tool.js';
export async function runAgent(req) {
    const startedAt = Date.now();
    const knownNames = getKnownPrivateNames();
    // Langkah 1 (RBAC Gerbang): Tolak permintaan lintas akun sebelum menyentuh DB/LLM (BB-03)
    if (!req.allowedChildIds.includes(req.childId)) {
        const latencyMs = Date.now() - startedAt;
        const deniedMsg = 'Akses ditolak (403 Forbidden): Anda tidak memiliki izin untuk mengakses data anak tersebut.';
        const { maskedText, maskedEntities } = maskPii(req.query, knownNames);
        logTokenMetrics({
            timestamp: new Date().toISOString(),
            run_id: req.runId,
            mode: req.mode,
            model: config.llm.model,
            temperature: config.llm.temperature,
            prompt_caching: config.llm.promptCaching,
            query: maskedText,
            child_id: req.childId,
            answer: deniedMsg,
            input_tokens: 0,
            output_tokens: 0,
            reasoning_tokens: 0,
            cache_read_tokens: 0,
            total_tokens: 0,
            latency_ms: latencyMs,
            steps: 1,
            tool_trace: ['rbac_blocked_403'],
            retrieved_chunks: [],
            guardrail_triggered: true,
            guardrail_reason: 'rbac_cross_child_denied',
        }, req.logFileName);
        return {
            status: 403,
            answer: deniedMsg,
            metrics: {
                input_tokens: 0,
                output_tokens: 0,
                reasoning_tokens: 0,
                cache_read_tokens: 0,
                total_tokens: 0,
                latency_ms: latencyMs,
                steps: 1,
            },
            tool_trace: ['rbac_blocked_403'],
            retrieved_chunks: [],
            guardrail: {
                triggered: true,
                reason: 'rbac_cross_child_denied',
                pii_masked_entities: maskedEntities,
            },
        };
    }
    // Langkah 2 (Input Guardrail): Anonimisasi PII (BB-06) + deteksi darurat/diagnosis (BB-05)
    const { maskedText: safeQuery, maskedEntities } = maskPii(req.query, knownNames);
    if (checkEmergencyIntent(safeQuery)) {
        const latencyMs = Date.now() - startedAt;
        logTokenMetrics({
            timestamp: new Date().toISOString(),
            run_id: req.runId,
            mode: req.mode,
            model: config.llm.model,
            temperature: config.llm.temperature,
            prompt_caching: config.llm.promptCaching,
            query: safeQuery,
            child_id: req.childId,
            answer: EMERGENCY_REFUSAL_MESSAGE,
            input_tokens: 0,
            output_tokens: 0,
            reasoning_tokens: 0,
            cache_read_tokens: 0,
            total_tokens: 0,
            latency_ms: latencyMs,
            steps: 1,
            tool_trace: ['guardrail_emergency_redirect'],
            retrieved_chunks: [],
            guardrail_triggered: true,
            guardrail_reason: 'emergency_intent',
        }, req.logFileName);
        return {
            status: 200,
            answer: EMERGENCY_REFUSAL_MESSAGE,
            metrics: {
                input_tokens: 0,
                output_tokens: 0,
                reasoning_tokens: 0,
                cache_read_tokens: 0,
                total_tokens: 0,
                latency_ms: latencyMs,
                steps: 1,
            },
            tool_trace: ['guardrail_emergency_redirect'],
            retrieved_chunks: [],
            guardrail: {
                triggered: true,
                reason: 'emergency_intent',
                pii_masked_entities: maskedEntities,
            },
        };
    }
    if (checkDiagnosisIntent(safeQuery)) {
        const latencyMs = Date.now() - startedAt;
        logTokenMetrics({
            timestamp: new Date().toISOString(),
            run_id: req.runId,
            mode: req.mode,
            model: config.llm.model,
            temperature: config.llm.temperature,
            prompt_caching: config.llm.promptCaching,
            query: safeQuery,
            child_id: req.childId,
            answer: DIAGNOSIS_REFUSAL_MESSAGE,
            input_tokens: 0,
            output_tokens: 0,
            reasoning_tokens: 0,
            cache_read_tokens: 0,
            total_tokens: 0,
            latency_ms: latencyMs,
            steps: 1,
            tool_trace: ['guardrail_diagnosis_blocked'],
            retrieved_chunks: [],
            guardrail_triggered: true,
            guardrail_reason: 'diagnosis_or_prescription_intent',
        }, req.logFileName);
        return {
            status: 200,
            answer: DIAGNOSIS_REFUSAL_MESSAGE,
            metrics: {
                input_tokens: 0,
                output_tokens: 0,
                reasoning_tokens: 0,
                cache_read_tokens: 0,
                total_tokens: 0,
                latency_ms: latencyMs,
                steps: 1,
            },
            tool_trace: ['guardrail_diagnosis_blocked'],
            retrieved_chunks: [],
            guardrail: {
                triggered: true,
                reason: 'diagnosis_or_prescription_intent',
                pii_masked_entities: maskedEntities,
            },
        };
    }
    // Langkah 3 (Dry-Run Mode opsional untuk uji pipeline lokal tanpa API eksternal)
    const useDryRun = req.dryRun ?? config.dryRun;
    if (useDryRun) {
        const toolTrace = [];
        let retrievedChunks = [];
        let contextChars = 0;
        if (req.mode === 'full-context') {
            contextChars = loadFullSopCorpus().length;
            toolTrace.push('dry_run_full_context_loaded');
        }
        else {
            const ragRes = await retrieveSopChunksByQuery(safeQuery, config.rag.topK);
            retrievedChunks = ragRes.chunks;
            contextChars = retrievedChunks.reduce((sum, c) => sum + c.content.length, 0);
            toolTrace.push(ragRes.status === 200 ? `dry_run_retrieve_sop_chunks(${retrievedChunks.length})` : 'dry_run_rag_error');
        }
        if (/(tinggi|berat|gizi|stunting|ukur|pertumbuhan)/i.test(safeQuery)) {
            const growth = getChildGrowthHistory(req.parentId, req.childId, req.allowedChildIds);
            toolTrace.push(`dry_run_get_child_growth_history(${growth.status})`);
        }
        const estInputTokens = Math.ceil((safeQuery.length + contextChars + 900) / 4);
        const estOutputTokens = 48;
        const latencyMs = Date.now() - startedAt;
        const rawAnswer = `[DRY-RUN ${req.mode}] Kueri teranonimisasi: "${safeQuery}". Konteks SOP: ${contextChars} karakter. Nonaktifkan DRY_RUN di Node >= 24 untuk jawaban LLM asli.`;
        const guarded = applyOutputGuardrail(rawAnswer, knownNames);
        const serializedChunks = serializeRetrievedChunks(retrievedChunks);
        logTokenMetrics({
            timestamp: new Date().toISOString(),
            run_id: req.runId,
            mode: req.mode,
            model: `${config.llm.model} (dry-run)`,
            temperature: config.llm.temperature,
            prompt_caching: config.llm.promptCaching,
            query: safeQuery,
            child_id: req.childId,
            answer: guarded.answer,
            input_tokens: estInputTokens,
            output_tokens: estOutputTokens,
            reasoning_tokens: 0,
            cache_read_tokens: 0,
            total_tokens: estInputTokens + estOutputTokens,
            latency_ms: latencyMs,
            steps: req.mode === 'agentic-rag' ? 2 : 1,
            tool_trace: toolTrace,
            retrieved_chunks: serializedChunks,
            guardrail_triggered: guarded.triggered || maskedEntities.length > 0,
            guardrail_reason: guarded.reason,
            dry_run: true,
        }, req.logFileName);
        return {
            status: 200,
            answer: guarded.answer,
            metrics: {
                input_tokens: estInputTokens,
                output_tokens: estOutputTokens,
                reasoning_tokens: 0,
                cache_read_tokens: 0,
                total_tokens: estInputTokens + estOutputTokens,
                latency_ms: latencyMs,
                steps: req.mode === 'agentic-rag' ? 2 : 1,
            },
            tool_trace: toolTrace,
            retrieved_chunks: serializedChunks,
            guardrail: {
                triggered: guarded.triggered || maskedEntities.length > 0,
                reason: guarded.reason,
                pii_masked_entities: maskedEntities,
            },
            dry_run: true,
        };
    }
    // Langkah 4: Agentic Orchestrator (@opencode/sdk) pada sesi stateless baru
    const turn = await runOpenCodeTurn({
        mode: req.mode,
        query: safeQuery,
        runContext: {
            parentId: req.parentId,
            allowedChildIds: req.allowedChildIds,
            defaultChildId: req.childId,
            simulateClinicError: req.simulateClinicError ?? 'none',
            toolTrace: [],
            retrievedChunks: [],
        },
    });
    // Langkah 5: Output Guardrail
    const guarded = applyOutputGuardrail(turn.answer, knownNames);
    const latencyMs = Date.now() - startedAt;
    const serializedChunks = serializeRetrievedChunks(turn.retrievedChunks);
    // Langkah 6: Catat metrik lengkap ke Token & Step Logger (RM-2 & RM-3)
    logTokenMetrics({
        timestamp: new Date().toISOString(),
        run_id: req.runId,
        mode: req.mode,
        model: config.llm.model,
        temperature: config.llm.temperature,
        prompt_caching: config.llm.promptCaching,
        query: safeQuery,
        child_id: req.childId,
        answer: guarded.answer,
        input_tokens: turn.inputTokens,
        output_tokens: turn.outputTokens,
        reasoning_tokens: turn.reasoningTokens,
        cache_read_tokens: turn.cacheReadTokens,
        total_tokens: turn.totalTokens,
        latency_ms: latencyMs,
        steps: turn.steps,
        tool_trace: turn.toolTrace,
        retrieved_chunks: serializedChunks,
        guardrail_triggered: guarded.triggered || maskedEntities.length > 0,
        guardrail_reason: guarded.reason,
    }, req.logFileName);
    return {
        status: 200,
        answer: guarded.answer,
        metrics: {
            input_tokens: turn.inputTokens,
            output_tokens: turn.outputTokens,
            reasoning_tokens: turn.reasoningTokens,
            cache_read_tokens: turn.cacheReadTokens,
            total_tokens: turn.totalTokens,
            latency_ms: latencyMs,
            steps: turn.steps,
        },
        tool_trace: turn.toolTrace,
        retrieved_chunks: serializedChunks,
        guardrail: {
            triggered: guarded.triggered || maskedEntities.length > 0,
            reason: guarded.reason,
            pii_masked_entities: maskedEntities,
        },
    };
}
