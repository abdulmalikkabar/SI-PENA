import { createHmac, randomUUID } from 'node:crypto';
import { normalizeGasUrl } from '../lib/gasUrl.js';
import { requireAuth } from '../lib/hybrid/authKalender.js';
import { ApiError } from '../lib/hybrid/db.js';
import { archiveSisfoSnapshotForTp, getConfig } from '../lib/hybrid/roster.js';

const project = 'https://mtzcnnjyhqpznrcvddhv.supabase.co';
const groups = ['siswa', 'gtk', 'masuk', 'keluar'];

export default async function sisfo(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (status, code, error) => res.status(status).json({ ok: false, code, error });
  if (req.method !== 'POST') return fail(405, 'METHOD', 'Gunakan POST.');
  const url = normalizeGasUrl(process.env.GAS_BRIDGE_URL);
  const { SISFO_BRIDGE_SECRET: secret, SUPABASE_SECRET_KEY: key, SISFO_SYNC_MODE: mode } = process.env;
  if (!['preview', 'write'].includes(mode) || !url || !secret || secret.length < 32) {
    return fail(503, 'DISABLED', 'Sinkronisasi belum dikonfigurasi.');
  }
  const { action, token, confirmation } = req.body || {};
  const save = action === 'syncSisfo';
  if (!save && action !== 'previewSisfo') return fail(400, 'INVALID_INPUT', 'Aksi tidak dikenal.');
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) return fail(401, 'UNAUTHORIZED', 'Silakan login kembali.');
  if (save && (mode !== 'write' || !key)) return fail(403, 'READ_ONLY', 'Penyimpanan belum diaktifkan.');
  const sign = text => createHmac('sha256', secret).update(text).digest('hex');
  const [until, proof] = typeof confirmation === 'string' ? confirmation.split('.') : [];
  if (save && (!/^\d{13}$/.test(until) || Number(until) <= Date.now() || !proof)) return fail(409, 'PREVIEW_REQUIRED', 'Ulangi pratinjau.');
  let trustedAdmin = null;
  if (key) {
    try {
      const user = await requireAuth(token, ['ADMIN']);
      trustedAdmin = { role: 'ADMIN', idGtk: user.idGtk || '', nip: user.nip || '', nama: user.nama || 'Operator' };
    } catch (err) {
      if (err instanceof ApiError && err.code === 'FORBIDDEN') return fail(403, 'FORBIDDEN', 'Khusus operator.');
    }
  }
  try {
    const request = JSON.stringify({
      action,
      ...(trustedAdmin ? { trustedAdmin } : { token }),
      time: Date.now(),
      nonce: randomUUID()
    });
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'sisfoBridge', request, signature: sign(request) }), signal: AbortSignal.timeout(25000)
    });
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (!result.ok) {
      if (result.code === 'FORBIDDEN') return fail(403, 'FORBIDDEN', 'Khusus operator.');
      if (result.code === 'UNAUTHORIZED') return fail(401, 'UNAUTHORIZED', 'Silakan login kembali.');
      throw new Error();
    }
    const { digest, counts, snapshot, operator } = result.data;
    if (!/^[a-f0-9]{64}$/.test(digest) || !groups.every(g => Number.isSafeInteger(counts[g]) && counts[g] >= 0) || !counts.gtk || !counts.siswa) throw new Error();
    const summary = Object.fromEntries(groups.map(g => [g, counts[g]]));
    const confirm = expiry => sign(JSON.stringify(['confirm', token, digest, expiry]));
    if (!save) {
      const expiry = String(Date.now() + 300000);
      return res.status(200).json({ ok: true, data: { counts: summary, confirmation: `${expiry}.${confirm(expiry)}`, canSave: mode === 'write' && !!key } });
    }
    if (proof !== confirm(until)) return fail(409, 'CHANGED', 'Data atau sesi berubah. Ulangi pratinjau.');
    if (typeof snapshot !== 'string' || sign(snapshot) !== digest || typeof operator !== 'string' || !operator) throw new Error();
    const payload = JSON.parse(snapshot);
    if (!groups.every(g => Array.isArray(payload[g]) && payload[g].length === summary[g])) throw new Error();
    const db = await fetch(`${project}/rest/v1/sisfo_snapshot`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { apikey: key, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ key: `master:v1:${digest}`, payload, synced_by: operator })
    });
    if (!db.ok) return fail(502, 'DATABASE', 'Supabase belum mengonfirmasi penyimpanan.');
    try {
      const cfg = await getConfig();
      const tpAktif = cfg.tahun_pelajaran || '2026/2027';
      await archiveSisfoSnapshotForTp(tpAktif, payload, operator);
    } catch {
      // Snapshot utama sudah tersimpan; arsip TP akan diperbarui saat sinkronisasi berikutnya
    }
    return res.status(200).json({ ok: true, data: { counts: summary } });
  } catch {
    return fail(502, 'SYNC_FAILED', 'Sinkronisasi belum terverifikasi. Periksa koneksi dan konfigurasi server.');
  }
}
