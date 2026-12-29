export function checkClinicSchedule(poli = 'Anak') {
  return {
    poli,
    slots: [
      { day: 'Senin', time: '08:00 - 11:30 WIB', available: true },
      { day: 'Rabu', time: '08:00 - 11:30 WIB', available: true },
      { day: 'Jumat', time: '08:00 - 10:30 WIB', available: false },
    ],
  }
}

export function submitInitialRegistration(payload: {
  child_id: string
  poli: string
  tanggal: string
  keluhan_singkat: string
}) {
  if (!payload.poli || !payload.tanggal || !payload.keluhan_singkat) {
    return {
      status: 400,
      error: 'Parameter pendaftaran belum lengkap (wajib: poli, tanggal, keluhan_singkat)',
    }
  }

  return {
    status: 201,
    booking_code: `REG-DUMMY-${Math.floor(1000 + Math.random() * 9000)}`,
    message: 'Pendaftaran awal berhasil dicatat (simulasi sandbox).',
    data: payload,
  }
}