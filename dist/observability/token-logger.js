import fs from 'node:fs';
import path from 'node:path';
export function serializeRetrievedChunks(chunks) {
    return chunks.map((c) => ({
        document_title: c.document_title,
        chunk_index: c.chunk_index,
        similarity: Number((c.similarity ?? 0).toFixed(4)),
        snippet: c.content.slice(0, 180),
    }));
}
export function logTokenMetrics(entry, fileName = 'token-eval.jsonl') {
    const logsDir = path.join(process.cwd(), 'logs');
    if (!fs.existsSync(logsDir)) {
        fs.mkdirSync(logsDir, { recursive: true });
    }
    const filePath = path.join(logsDir, fileName);
    fs.appendFileSync(filePath, JSON.stringify(entry) + '\n', 'utf-8');
}
