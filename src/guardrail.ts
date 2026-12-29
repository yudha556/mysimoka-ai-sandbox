export function maskPii(text: string): string {
  // Samarkan NIK 16 digit jika ada
  return text.replace(/\b\d{16}\b/g, '[NIK_DISAMARKAN]')
}

export function checkDiagnosisIntent(text: string): boolean {
  const blockedKeywords = ['diagnosis', 'diagnosa', 'resep obat', 'dosis obat', 'obat apa']
  const lower = text.toLowerCase()
  return blockedKeywords.some((kw) => lower.includes(kw))
}