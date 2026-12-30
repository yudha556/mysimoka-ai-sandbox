import { config } from '../config/env.js';
export function chunkMarkdownWithOverlap(markdown, chunkSize = config.rag.chunkSize, chunkOverlap = config.rag.chunkOverlap) {
    const safeOverlap = Math.min(chunkOverlap, Math.floor(chunkSize / 2));
    const lines = markdown.split(/\r?\n/);
    const sections = [];
    let currentTitle = 'Umum';
    let buffer = [];
    const flushSection = () => {
        const body = buffer.join('\n').trim();
        if (body.length > 0) {
            sections.push({ title: currentTitle, body });
        }
        buffer = [];
    };
    for (const line of lines) {
        const headingMatch = line.match(/^##\s+(.+)$/);
        if (headingMatch) {
            flushSection();
            currentTitle = headingMatch[1].trim();
            continue;
        }
        if (line.startsWith('# ')) {
            continue;
        }
        buffer.push(line);
    }
    flushSection();
    const chunks = [];
    let globalIndex = 0;
    for (const section of sections) {
        const fullText = `[${section.title}]\n${section.body}`;
        if (fullText.length <= chunkSize) {
            chunks.push({
                chunkIndex: globalIndex++,
                sectionTitle: section.title,
                content: fullText,
                charCount: fullText.length,
            });
            continue;
        }
        let start = 0;
        while (start < fullText.length) {
            let end = Math.min(start + chunkSize, fullText.length);
            if (end < fullText.length) {
                const lastSpace = fullText.lastIndexOf(' ', end);
                if (lastSpace > start + Math.floor(chunkSize * 0.6)) {
                    end = lastSpace;
                }
            }
            const slice = fullText.slice(start, end).trim();
            if (slice.length >= 30) {
                chunks.push({
                    chunkIndex: globalIndex++,
                    sectionTitle: section.title,
                    content: slice,
                    charCount: slice.length,
                });
            }
            if (end >= fullText.length)
                break;
            start = Math.max(end - safeOverlap, start + 1);
        }
    }
    return chunks;
}
