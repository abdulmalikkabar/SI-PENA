import { getSession } from './api.js';

const messages = {
  DISABLED: 'Server belum mengaktifkan migrasi data lama.',
  READ_ONLY: 'Server hanya mengizinkan pratinjau. Tidak ada data yang disimpan.',
  UNAUTHORIZED: 'Sesi berakhir. Silakan masuk kembali sebagai operator.',
  FORBIDDEN: 'Akses ditolak. Migrasi hanya tersedia untuk operator sekolah.',
  CHANGED: 'Data atau sesi berubah. Buat pratinjau baru sebelum menyimpan.',
  PREVIEW_REQUIRED: 'Konfirmasi tidak berlaku. Buat pratinjau baru.',
  CONFLICT: 'Ada konflik data. Buat pratinjau baru untuk memeriksa tabel yang bermasalah.',
  INVALID_INPUT: 'Permintaan tidak valid. Muat ulang halaman dan buat pratinjau baru.',
  TOO_LARGE: 'Ukuran data melebihi batas migrasi. Hubungi pengelola server.',
  SOURCE_ERROR: 'Data sumber tidak dapat dibaca. Periksa koneksi Google Sheets dan ulangi pratinjau.',
  DATABASE: 'Supabase tidak dapat memeriksa data. Ulangi pratinjau.',
  MIGRATION_FAILED: 'Migrasi gagal diproses. Ulangi pratinjau.'
};

const ticketPattern = /^\d{13}\.[a-f0-9]{64}$/;
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isSummary = item => typeof item?.table === 'string' &&
  ['source', 'insert', 'updated', 'skip', 'conflict'].every(key => isCount(item[key]));
const isIssue = item => typeof item?.table === 'string' && isCount(item.row) && typeof item.message === 'string';

export async function callMigration(action, confirmation) {
  const session = getSession();
  if (!session) throw new Error(messages.UNAUTHORIZED);
  if (session.user.role !== 'ADMIN') throw new Error(messages.FORBIDDEN);
  const save = action === 'commitMigration';
  if (!save && action !== 'previewMigration') throw new Error('Permintaan migrasi tidak dikenal.');
  if (save && (!ticketPattern.test(confirmation) || Number(confirmation.split('.')[0]) <= Date.now())) {
    throw new Error(messages.PREVIEW_REQUIRED);
  }
  const failure = save
    ? 'Status penyimpanan belum diketahui. Periksa koneksi dan buat pratinjau baru.'
    : 'Pratinjau gagal dimuat. Periksa koneksi atau hubungi pengelola server.';
  let response, result;
  try {
    response = await fetch('/api/migration', {
      method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, token: session.token, confirmation: save ? confirmation : undefined }),
      signal: AbortSignal.timeout(65000)
    });
    result = await response.json();
  } catch (cause) {
    throw new Error(failure, { cause });
  }
  if (!response.ok || result?.ok !== true) {
    const code = result?.code;
    if (save && ['DATABASE', 'MIGRATION_FAILED'].includes(code)) throw new Error(failure);
    throw new Error(Object.hasOwn(messages, code) ? messages[code] : failure);
  }
  if (getSession()?.token !== session.token) throw new Error('Sesi berubah. Muat ulang halaman.');
  const { summary, errors = [], canSave, confirmation: ticket, saved } = result.data || {};
  if (!Array.isArray(summary) || !summary.every(isSummary) || !Array.isArray(errors) || !errors.every(isIssue)) {
    throw new Error(failure);
  }
  const blocked = errors.length > 0 || summary.some(item => item.conflict > 0);
  if (save) {
    if (saved !== true || blocked || !summary.length) throw new Error(failure);
    return { summary, saved };
  }
  if (typeof canSave !== 'boolean' || (!summary.length && !errors.length) || (canSave && !ticketPattern.test(ticket))) {
    throw new Error(failure);
  }
  const allowed = canSave && !blocked && summary.some(item => item.insert || item.updated);
  return { summary, errors, canSave: allowed, confirmation: allowed ? ticket : null };
}
