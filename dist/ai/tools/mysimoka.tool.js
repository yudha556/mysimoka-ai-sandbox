import fs from 'node:fs';
import path from 'node:path';
function loadMockRecords() {
    const filePath = path.join(process.cwd(), 'data', 'mock-mysimoka.json');
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}
export function getKnownPrivateNames() {
    return loadMockRecords()
        .map((r) => r.full_name_private)
        .filter((name) => typeof name === 'string' && name.trim().length > 0);
}
export function getChildIdsForParent(parentId) {
    return loadMockRecords()
        .filter((r) => r.parent_id === parentId)
        .map((r) => r.child_id);
}
export function getChildGrowthHistory(parentId, childId, allowedChildIds) {
    if (allowedChildIds && !allowedChildIds.includes(childId)) {
        return {
            status: 403,
            error: 'Akses ditolak (403 Forbidden): child_id tidak termasuk dalam hak akses akun ini',
        };
    }
    const records = loadMockRecords();
    const found = records.find((r) => r.child_id === childId);
    if (!found) {
        return { status: 404, error: 'Data anak tidak ditemukan' };
    }
    if (found.parent_id !== parentId) {
        return {
            status: 403,
            error: 'Akses ditolak (403 Forbidden): data anak bukan milik akun orang tua ini',
        };
    }
    return {
        status: 200,
        data: {
            child_id: found.child_id,
            name_masked: found.name_masked,
            school: found.school,
            grade: found.grade,
            history: found.history,
        },
    };
}
