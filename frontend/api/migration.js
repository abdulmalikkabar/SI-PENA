import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { normalizeGasUrl } from '../lib/gasUrl.js';
import { convertLegacy } from '../lib/legacyRows.js';
import { requireAuth } from '../lib/hybrid/authKalender.js';
import { ApiError } from '../lib/hybrid/db.js';

const rpc = 'https://mtzcnnjyhqpznrcvddhv.supabase.co/rest/v1/rpc/sipena_import_legacy';
const tables = [
  'pn_config', 'pn_mapel_meta', 'pn_periode_setting', 'pn_kalender', 'pn_siswa_non_dapodik',
  'pn_absen_log', 'pn_absen_rekap', 'pn_siswa_erapor_map', 'pn_master_tp', 'pn_formatif',
  'pn_nilai_harian_header', 'pn_nilai_harian_detail', 'pn_ujian_periode', 'pn_kokurikuler',
  'pn_ekskul_wali', 'pn_portofolio', 'pn_jurnal_guru', 'pn_rpp_prota_promes',
  'pn_jadwal_piket', 'pn_inventaris_kelas'
];

function matches(signature, expected) {
  return typeof signature === 'string' && /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function complete(source) {
  return source && Object.keys(source).length === tables.length && tables.every(t => Array.isArray(source[t]));
}

async function compareOrSave(key, rows, expected, signal) {
  const response = await fetch(rpc, {
    method: 'POST', redirect: 'error', signal,
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_rows: rows, p_commit: expected !== null, p_expected: expected })
  });
  if (!response.ok) throw new Error('DATABASE');
  const { summary } = await response.json();
  if (!Array.isArray(summary) || summary.length !== tables.length) throw new Error('DATABASE');
  return tables.map(name => {
    const item = summary.find(r => r.table === name);
    if (!item || item.source !== rows[name].length) throw new Error('DATABASE');
    const { table, source, insert, updated, skip, conflict } = item;
    if (![insert, updated, skip, conflict].every(n => Number.isSafeInteger(n) && n >= 0) ||
        insert + updated + skip + conflict !== source) throw new Error('DATABASE');
    return { table, source, insert, updated, skip, conflict };
  });
}

export default async function migration(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (status, code, error) => res.status(status).json({ ok: false, code, error });
  const ok = data => res.status(200).json({ ok: true, data });
  const invalid = errors => ok({ summary: [], errors: errors.slice(0, 50), canSave: false, confirmation: null });
  if (req.method !== 'POST') return fail(405, 'METHOD', 'Gunakan POST.');
  const url = normalizeGasUrl(process.env.GAS_BRIDGE_URL);
  const { SISFO_MIGRATION_MODE: mode, SISFO_BRIDGE_SECRET: secret, SUPABASE_SECRET_KEY: key } = process.env;
  if (!['preview', 'write'].includes(mode) || !url || !key || !secret || secret.length < 32) {
    return fail(503, 'DISABLED', 'Migrasi belum diaktifkan.');
  }
  const { action, token, confirmation } = req.body || {};
  const commit = action === 'commitMigration';
  if (!commit && action !== 'previewMigration') return fail(400, 'INVALID_INPUT', 'Aksi tidak dikenal.');
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) return fail(401, 'UNAUTHORIZED', 'Silakan masuk kembali.');
  if (commit && mode !== 'write') return fail(403, 'READ_ONLY', 'Hanya pratinjau yang diizinkan.');
  const ticket = typeof confirmation === 'string' && /^(\d{13})\.([a-f0-9]{64})$/.exec(confirmation);
  const expired = () => fail(409, 'PREVIEW_REQUIRED', 'Buat pratinjau baru.');
  const changed = () => fail(409, 'CHANGED', 'Data berubah. Buat pratinjau baru.');
  if (commit && (!ticket || Number(ticket[1]) <= Date.now())) return expired();
  let trustedAdmin = null;
  try {
    const user = await requireAuth(token, ['ADMIN']);
    trustedAdmin = { role: 'ADMIN', idGtk: user.idGtk || '', nip: user.nip || '', nama: user.nama || 'Operator' };
  } catch (err) {
    if (err instanceof ApiError && err.code === 'FORBIDDEN') return fail(403, 'FORBIDDEN', 'Khusus operator.');
  }
  const sign = text => createHmac('sha256', secret).update(text).digest('hex');
  const signal = AbortSignal.timeout(55000);
  let database = false;
  try {
    const nonce = randomUUID();
    const request = JSON.stringify({
      action: 'readLegacy',
      nonce,
      time: Date.now(),
      ...(trustedAdmin ? { trustedAdmin } : { token })
    });
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal,
      body: JSON.stringify({ action: 'sisfoBridge', request, signature: sign(request) })
    });
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (result.ok !== true) {
      if (result.code === 'UNAUTHORIZED') return fail(401, 'UNAUTHORIZED', 'Silakan masuk kembali.');
      if (result.code === 'FORBIDDEN') return fail(403, 'FORBIDDEN', 'Khusus operator.');
      if (result.code === 'TOO_LARGE') return fail(413, 'TOO_LARGE', 'Data melebihi batas migrasi.');
      throw new Error();
    }
    const { payload, signature } = result.data;
    if (typeof payload !== 'string' || !matches(signature, sign(nonce + ':' + payload))) throw new Error();
    const source = JSON.parse(payload);
    if (source.errors?.length) {
      if (commit) return changed();
      if (!source.errors.every(e => tables.includes(e.table) && Number.isSafeInteger(e.row))) throw new Error();
      return invalid(source.errors.map(({ table, row, code }) => ({
        table, row, message: code === 'CONFIG' ? 'Setelan di luar daftar migrasi. Perlu ditinjau operator.'
          : 'Tab tidak ditemukan atau susunan kolom berbeda.'
      })));
    }
    if (!complete(source.tables)) throw new Error();
    const { rows, errors } = convertLegacy(source.tables);
    if (errors.length) return commit ? changed() : invalid(errors.map(({table,row,message}) => ({table,row,message})));
    if (!complete(rows)) throw new Error();
    database = true;
    const summary = await compareOrSave(key, rows, null, signal);
    const proof = until => sign(JSON.stringify(['migration-v1', token, until, sign(payload), summary]));
    const canSave = mode === 'write' && !summary.some(r => r.conflict) && summary.some(r => r.insert || r.updated);
    if (!commit) {
      const until = String(Date.now() + 300000);
      return ok({ summary, errors: [], canSave, confirmation: canSave ? `${until}.${proof(until)}` : null });
    }
    if (!canSave || !matches(ticket[2], proof(ticket[1]))) return changed();
    if (Number(ticket[1]) <= Date.now()) return expired();
    const saved = await compareOrSave(key, rows, summary, signal);
    if (JSON.stringify(saved) !== JSON.stringify(summary)) return changed();
    return ok({ summary: saved, errors: [], saved: true });
  } catch {
    return database ? fail(502, 'DATABASE', 'Hasil migrasi belum terverifikasi. Ulangi pratinjau.')
      : fail(502, 'SOURCE_ERROR', 'Data lama belum dapat diperiksa.');
  }
}
