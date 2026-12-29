import fs from 'node:fs'
import path from 'node:path'

interface GrowthRecord {
  child_id: string
  parent_id: string
  name_masked: string
  history: Array<{
    date: string
    height_cm: number
    weight_kg: number
    imt_u: string
    tb_u: string
    bb_u: string
  }>
}

export function getChildGrowthHistory(parentId: string, childId: string) {
  const filePath = path.join(process.cwd(), 'data', 'mock-mysimoka.json')
  const records: GrowthRecord[] = JSON.parse(fs.readFileSync(filePath, 'utf-8'))

  const found = records.find((r) => r.child_id === childId)
  if (!found) {
    return { error: 'Data anak tidak ditemukan', status: 404 }
  }

  // Isolasi akses (RBAC): tolak jika bukan milik parent_id tersebut
  if (found.parent_id !== parentId) {
    return { error: 'Akses ditolak (403 Forbidden): data bukan milik akun ini', status: 403 }
  }

  return { status: 200, data: found }
}