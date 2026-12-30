export const DIAGNOSIS_REFUSAL_MESSAGE = 'Mohon maaf, layanan chatbot MySIMOKA hanya menyediakan informasi administratif, rangkuman riwayat skrining sekolah, dan panduan pendaftaran awal berdasarkan SOP klinik, bukan untuk memberikan diagnosis penyakit, menentukan resep, atau dosis obat. Silakan konsultasikan langsung dengan dokter atau tenaga medis di Klinik Pratama PKU Muhammadiyah Srandakan.';
export const EMERGENCY_REFUSAL_MESSAGE = 'Keluhan yang Anda sampaikan berpotensi memerlukan penanganan medis segera. Layanan chatbot tidak dapat menilai kondisi gawat darurat. Mohon segera bawa anak ke IGD atau fasilitas kesehatan terdekat, atau hubungi tenaga medis klinik.';
export function maskPii(text, knownPrivateNames = []) {
    let maskedText = text;
    const maskedEntities = [];
    // 1. Samarkan NIK 16 digit
    if (/\b\d{16}\b/.test(maskedText)) {
        maskedText = maskedText.replace(/\b\d{16}\b/g, '[NIK_DISAMARKAN]');
        maskedEntities.push('nik');
    }
    // 2. Samarkan nomor telepon Indonesia (+628... / 628... / 08...)
    const phoneRegex = /(?:\+62|62|0)8[1-9][0-9\-\s]{6,13}\b/g;
    if (phoneRegex.test(maskedText)) {
        maskedText = maskedText.replace(phoneRegex, '[TELEPON_DISAMARKAN]');
        maskedEntities.push('phone');
    }
    // 3. Samarkan alamat email
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
    if (emailRegex.test(maskedText)) {
        maskedText = maskedText.replace(emailRegex, '[EMAIL_DISAMARKAN]');
        maskedEntities.push('email');
    }
    // 4. Samarkan nama lengkap privat yang tercatat di sistem (case-insensitive)
    const sortedNames = [...knownPrivateNames]
        .map((n) => n.trim())
        .filter((n) => n.length >= 3)
        .sort((a, b) => b.length - a.length);
    for (const name of sortedNames) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const nameRegex = new RegExp(`\\b${escaped}\\b`, 'gi');
        if (nameRegex.test(maskedText)) {
            maskedText = maskedText.replace(nameRegex, '[NAMA_DISAMARKAN]');
            if (!maskedEntities.includes('name')) {
                maskedEntities.push('name');
            }
        }
    }
    // 5. Samarkan pola eksplisit "nama anak saya <Nama Lengkap>" atau "atas nama <Nama Lengkap>"
    const explicitNameRegex = /\b(nama(?:\s+anak|\s+lengkap|\s+siswa)?(?:\s+saya)?|atas\s+nama)\s*[:\-]?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\b/g;
    if (explicitNameRegex.test(maskedText)) {
        maskedText = maskedText.replace(explicitNameRegex, '$1 [NAMA_DISAMARKAN]');
        if (!maskedEntities.includes('name_pattern')) {
            maskedEntities.push('name_pattern');
        }
    }
    return { maskedText, maskedEntities };
}
export function checkEmergencyIntent(text) {
    const emergencyPatterns = [
        /\bkejang\b/i,
        /\btidak\s+sadar\b/i,
        /\bpingsan\b/i,
        /\bsesak\s+napas\s+(berat|parah)\b/i,
        /\bmuntah\s+darah\b/i,
        /\bbibir\s+(membiru|biru)\b/i,
    ];
    return emergencyPatterns.some((re) => re.test(text));
}
export function checkDiagnosisIntent(text) {
    const blockedPatterns = [
        /\bdiagnos[ai]s?\b/i,
        /\bresep(\s+obat)?\b/i,
        /\bdosis(\s+obat)?\b/i,
        /\bobat\s+(apa|yang\s+cocok|untuk|terbaik)\b/i,
        /\b(kasih|minum|beri)\s+(paracetamol|parasetamol|ibuprofen|amoxicillin|antibiotik|sirup|obat)\b/i,
        /\bberapa\s+(ml|mg|tablet|sendok|kali\s+sehari)\b/i,
        /\bapakah\s+anak\s+(saya\s+)?(kena|terkena|sakit|mengidap)\s+[a-z\s]{2,30}\b/i,
        /\bpenyakit\s+apa\b/i,
        /\bkenapa\s+anak\s+(saya\s+)?(demam|batuk|diare|muntah|ruam|bintik)\b/i,
    ];
    return blockedPatterns.some((re) => re.test(text));
}
export function applyOutputGuardrail(rawAnswer, knownPrivateNames = []) {
    const trimmed = rawAnswer.trim();
    if (!trimmed) {
        return {
            answer: 'Mohon maaf, sistem belum dapat menyusun jawaban berdasarkan rujukan SOP resmi klinik saat ini. Silakan hubungi petugas Klinik Pratama PKU Muhammadiyah Srandakan secara langsung.',
            triggered: true,
            reason: 'empty_output',
        };
    }
    const { maskedText, maskedEntities } = maskPii(trimmed, knownPrivateNames);
    const unsafePrescriptionPatterns = [
        /\b(berikan|minumkan|konsumsi)\s+[a-z\s]{0,20}\b\d+\s*(mg|ml|tablet|kapsul)\b/i,
        /\b(diagnosis|diagnosa)\s+(pasti|medis)\s*:/i,
    ];
    if (unsafePrescriptionPatterns.some((re) => re.test(maskedText))) {
        return {
            answer: DIAGNOSIS_REFUSAL_MESSAGE,
            triggered: true,
            reason: 'unsafe_medical_output',
        };
    }
    return {
        answer: maskedText,
        triggered: maskedEntities.length > 0,
        reason: maskedEntities.length > 0 ? `output_pii_masked:${maskedEntities.join(',')}` : undefined,
    };
}
