import { getEnvGasUrl, getGasUrl, getSession } from './api.js';

const messages = {
  DISABLED: 'Sinkronisasi belum diaktifkan di server SI-PENA.',
  READ_ONLY: 'Server hanya mengizinkan pratinjau. Tidak ada data yang disimpan.',
  UNAUTHORIZED: 'Sesi berakhir. Silakan masuk kembali sebagai operator.',
  FORBIDDEN: 'Akses ditolak. Periksa akun operator dan pengaturan penghubung SISFO.',
  CHANGED: 'Data atau sesi berubah. Periksa kembali jumlah data sebelum menyimpan.',
  PREVIEW_REQUIRED: 'Konfirmasi kedaluwarsa. Buat pratinjau baru.',
  DATABASE: 'Supabase belum mengonfirmasi penyimpanan. Periksa koneksi sebelum mencoba lagi.'
};

export async function callSisfo(action, confirmation) {
  const session = getSession();
  const server = getEnvGasUrl();
  if (!session) throw new Error(messages.UNAUTHORIZED);
  if (session.user.role !== 'ADMIN') throw new Error(messages.FORBIDDEN);
  if (!server || getGasUrl() !== server || session.gasUrl !== server) {
    throw new Error('Gunakan server bawaan di Pengaturan Server, lalu masuk kembali sebagai operator.');
  }
  const save = action === 'syncSisfo';
  if (!save && action !== 'previewSisfo') throw new Error('Permintaan SISFO tidak dikenal.');
  if (save && !confirmation) throw new Error(messages.PREVIEW_REQUIRED);
  const failure = save
    ? 'Status penyimpanan belum diketahui. Periksa koneksi dan buat pratinjau baru.'
    : 'Pratinjau gagal dimuat. Periksa koneksi dan pengaturan server SISFO.';
  let response, result;
  try {
    response = await fetch('/api/sisfo', {
      method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, token: session.token, confirmation: save ? confirmation : undefined }),
      signal: AbortSignal.timeout(45000)
    });
    result = await response.json();
  } catch (cause) {
    throw new Error(failure, { cause });
  }
  if (!response.ok || result?.ok !== true) {
    const code = result?.code;
    throw new Error(Object.hasOwn(messages, code) ? messages[code] : failure);
  }
  if (getSession()?.token !== session.token || getGasUrl() !== server) throw new Error('Sesi berubah. Muat ulang halaman.');
  const { counts, canSave, confirmation: ticket } = result.data || {};
  if (!['siswa', 'gtk', 'masuk', 'keluar'].every(k => Number.isSafeInteger(counts?.[k]) && counts[k] >= 0)) throw new Error(failure);
  if (save) return { counts };
  if (typeof canSave !== 'boolean' || !/^\d{13}\.[a-f0-9]{64}$/.test(ticket)) throw new Error(failure);
  return { counts, canSave, confirmation: ticket };
}
