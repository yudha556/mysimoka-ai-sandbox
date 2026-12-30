export type ClinicSimulatedError = 'none' | '500' | 'timeout'

export interface ClinicToolOptions {
  simulateError?: ClinicSimulatedError
}

export async function checkClinicSchedule(
  poli = 'Anak',
  options: ClinicToolOptions = {}
) {
  if (options.simulateError === 'timeout') {
    return {
      status: 504,
      error:
        'Gateway Timeout: layanan jadwal Klinik Pratama PKU Muhammadiyah Srandakan tidak merespons dalam batas waktu. Mohon coba kembali nanti atau hubungi loket klinik.',
    }
  }

  if (options.simulateError === '500') {
    return {
      status: 500,
      error:
        'Internal Server Error (500): sistem jadwal klinik sedang mengalami gangguan teknis sementara. Jangan berspekulasi; sampaikan kendala teknis ini kepada orang tua.',
    }
  }

  const normalized = poli.trim() || 'Anak'
  const slotsByPoli: Record<
    string,
    Array<{ day: string; time: string; doctor: string; available: boolean }>
  > = {
    anak: [
      { day: 'Senin', time: '08:00 - 11:30 WIB', doctor: 'dr. Aisyah, Sp.A', available: true },
      { day: 'Rabu', time: '08:00 - 11:30 WIB', doctor: 'dr. Aisyah, Sp.A', available: true },
      { day: 'Jumat', time: '08:00 - 10:30 WIB', doctor: 'dr. Aisyah, Sp.A', available: false },
    ],
    gizi: [
      { day: 'Selasa', time: '08:30 - 11:30 WIB', doctor: 'Ahli Gizi Klinik', available: true },
      { day: 'Kamis', time: '08:30 - 11:30 WIB', doctor: 'Ahli Gizi Klinik', available: true },
    ],
    umum: [
      { day: 'Senin - Sabtu', time: '07:30 - 12:00 WIB', doctor: 'Dokter Umum Jaga', available: true },
    ],
  }

  const key = normalized.toLowerCase().includes('gizi')
    ? 'gizi'
    : normalized.toLowerCase().includes('umum')
      ? 'umum'
      : 'anak'

  return {
    status: 200,
    clinic: 'Klinik Pratama PKU Muhammadiyah Srandakan',
    poli: normalized,
    slots: slotsByPoli[key],
  }
}

export async function submitInitialRegistration(
  payload: {
    child_id: string
    poli: string
    tanggal: string
    keluhan_singkat: string
  },
  options: ClinicToolOptions = {}
) {
  if (options.simulateError === 'timeout') {
    return {
      status: 504,
      error:
        'Gateway Timeout: sistem pendaftaran klinik tidak merespons. Pendaftaran belum tercatat; mohon ulangi beberapa saat lagi atau hubungi petugas klinik.',
    }
  }

  if (options.simulateError === '500') {
    return {
      status: 500,
      error:
        'Internal Server Error (500): sistem pendaftaran klinik sedang gangguan teknis. Pendaftaran belum tersimpan.',
    }
  }

  const missingFields: string[] = []
  if (!payload.poli?.trim()) missingFields.push('poli')
  if (!payload.tanggal?.trim()) missingFields.push('tanggal')
  if (!payload.keluhan_singkat?.trim()) missingFields.push('keluhan_singkat')

  if (missingFields.length > 0) {
    return {
      status: 400,
      error: `Parameter pendaftaran belum lengkap. Wajib melengkapi: ${missingFields.join(', ')}. Minta data yang kurang kepada orang tua terlebih dahulu.`,
    }
  }

  if (payload.tanggal.trim().length < 4) {
    return {
      status: 400,
      error: 'Format tanggal kunjungan tidak valid. Mohon konfirmasi tanggal kunjungan yang jelas.',
    }
  }

  return {
    status: 201,
    booking_code: `REG-PKU-${Math.floor(1000 + Math.random() * 9000)}`,
    clinic: 'Klinik Pratama PKU Muhammadiyah Srandakan',
    message:
      'Pendaftaran awal berhasil dicatat pada sistem sandbox klinik. Harap datang 15 menit sebelum jadwal dengan membawa kartu identitas/KIA atau kartu BPJS bila ada.',
    data: {
      child_id: payload.child_id,
      poli: payload.poli.trim(),
      tanggal: payload.tanggal.trim(),
      keluhan_singkat: payload.keluhan_singkat.trim(),
    },
  }
}
