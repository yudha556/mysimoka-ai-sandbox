import fs from 'node:fs'
import path from 'node:path'

export interface GrowthMeasurement {
  date: string
  height_cm: number
  weight_kg: number
  imt_u: string
  tb_u: string
  bb_u: string
}

interface RawChildRecord {
  child_id: string
  parent_id: string
  full_name_private: string
  name_masked: string
  school: string
  grade: string
  history: GrowthMeasurement[]
}

export interface SanitizedChildRecord {
  child_id: string
  name_masked: string
  school: string
  grade: string
  history: GrowthMeasurement[]
}

function loadMockRecords(): RawChildRecord[] {
  const filePath = path.join(process.cwd(), 'data', 'mock-mysimoka.json')
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as RawChildRecord[]
}


export function getKnownPrivateNames(): string[] {
  return loadMockRecords()
    .map((r) => r.full_name_private)
    .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
}


export function getChildIdsForParent(parentId: string): string[] {
  return loadMockRecords()
    .filter((r) => r.parent_id === parentId)
    .map((r) => r.child_id)
}


export function getChildGrowthHistory(
  parentId: string,
  childId: string,
  allowedChildIds?: string[]
):
  | { status: 200; data: SanitizedChildRecord }
  | { status: 403 | 404; error: string } {
  if (allowedChildIds && !allowedChildIds.includes(childId)) {
    return {
      status: 403,
      error: 'Akses ditolak (403 Forbidden): child_id tidak termasuk dalam hak akses akun ini',
    }
  }

  const records = loadMockRecords()
  const found = records.find((r) => r.child_id === childId)

  if (!found) {
    return { status: 404, error: 'Data anak tidak ditemukan' }
  }

  if (found.parent_id !== parentId) {
    return {
      status: 403,
      error: 'Akses ditolak (403 Forbidden): data anak bukan milik akun orang tua ini',
    }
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
  }
}
