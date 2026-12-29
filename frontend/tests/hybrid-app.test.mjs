import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import appHandler from '../api/app.js';

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function makeMockDb() {
  const salt = 'test_salt_123456';
  const tables = {
    pn_config: [
      { key: 'nama_sekolah', value: 'SDN 15 BUNGA PASANG', keterangan: '' },
      { key: 'tahun_pelajaran', value: '2026/2027', keterangan: '' },
      { key: 'semester_aktif', value: 'I', keterangan: '' },
      { key: 'status_masuk_diterima', value: 'SELESAI', keterangan: '' },
      { key: 'ambang_alpa_peringatan', value: '3', keterangan: '' }
    ],
    pn_mapel_meta: [
      { id_mapel: 'M04', mapel_db_gtk: 'Matematika', nama_cetak_pts: 'Matematika', kode_nilai_akademik: 'MM', kategori_pts: 'WAJIB', urutan_pts: 4, kode_mapel_d2: '', metode_hitung_default: 'RATA_RATA', kktp_min: 70 }
    ],
    pn_auth: [
      { nip: '198601012010011001', role: 'WALI', pin_hash: sha256(`${salt}:1234`), salt, aktif: true },
      { nip: '197501012000011001', role: 'KEPSEK', pin_hash: sha256(`${salt}:9999`), salt, aktif: true }
    ],
    pn_sessions: [],
    sisfo_snapshot: [{
      key: 'master:v1:abc',
      synced_at: new Date().toISOString(),
      payload: {
        siswa: [
          { nama: 'SISWA A', nis: '101', jk: 'L', nisn: '0011223344', kelas: 'Kelas 4' },
          { nama: 'SISWA B', nis: '102', jk: 'P', nisn: '0011223355', kelas: 'Kelas 4' }
        ],
        gtk: [
          { idGtk: '198601012010011001', nama: 'Guru Wali 4', nip: '198601012010011001', jabatan: 'Guru Kelas', tugas: 'Wali Kelas 4', mapel: ['Matematika'], kelas: ['Kelas 4'], isWali: true, waliKelasOf: 'Kelas 4' },
          { idGtk: '197501012000011001', nama: 'Kepala Sekolah', nip: '197501012000011001', jabatan: 'Kepala Sekolah', tugas: '', mapel: [], kelas: [], isWali: false, waliKelasOf: '' }
        ],
        masuk: [],
        keluar: []
      }
    }],
    pn_siswa_non_dapodik: [],
    pn_kalender: [],
    pn_absen_log: [],
    pn_absen_rekap: [],
    pn_periode_setting: [],
    pn_master_tp: [
      { id_tp: 'TP1', tahun_pelajaran: '2026/2027', semester: 'I', kelas: 'Kelas 4', mapel_key: 'M04', mapel: 'Matematika', kode_tp: 'TP-1', deskripsi_tp: 'Bilangan', uuid_tp_row4: '', kolom_excel: '', bobot_persen: 50, masuk_pts: true, urutan: 1 },
      { id_tp: 'TP2', tahun_pelajaran: '2026/2027', semester: 'I', kelas: 'Kelas 4', mapel_key: 'M04', mapel: 'Matematika', kode_tp: 'TP-2', deskripsi_tp: 'Geometri', uuid_tp_row4: '', kolom_excel: '', bobot_persen: 50, masuk_pts: true, urutan: 2 }
    ],
    pn_nilai_harian_header: [
      { id_penilaian: 'H1', tahun_pelajaran: '2026/2027', semester: 'I', kelas: 'Kelas 4', mapel_key: 'M04', mapel: 'Matematika', id_tp: 'TP1', nama_kolom: 'SLM 1', teknik: 'TES_TULIS', tanggal: '2026-08-10', bobot: 1, masuk_pts: true, urutan: 1, created_by: 'WALI' },
      { id_penilaian: 'H2', tahun_pelajaran: '2026/2027', semester: 'I', kelas: 'Kelas 4', mapel_key: 'M04', mapel: 'Matematika', id_tp: 'TP2', nama_kolom: 'SLM 2', teknik: 'TES_TULIS', tanggal: '2026-09-10', bobot: 1, masuk_pts: true, urutan: 2, created_by: 'WALI' }
    ],
    pn_nilai_harian_detail: [
      { id_penilaian: 'H1', nisn: '0011223344', nilai_awal: 90, nilai_remedial: null, nilai_dipakai: 90, updated_by: 'WALI' },
      { id_penilaian: 'H2', nisn: '0011223344', nilai_awal: 90, nilai_remedial: null, nilai_dipakai: 90, updated_by: 'WALI' },
      { id_penilaian: 'H1', nisn: '0011223355', nilai_awal: 0, nilai_remedial: null, nilai_dipakai: 0, updated_by: 'WALI' }
    ],
    pn_ujian_periode: [],
    pn_formatif: [],
    pn_siswa_erapor_map: [],
    pn_kokurikuler: [],
    pn_ekskul_wali: [],
    pn_portofolio: [],
    pn_jurnal_guru: [],
    pn_rpp_prota_promes: [],
    pn_jadwal_piket: [],
    pn_inventaris_kelas: []
  };

  function matchRow(row, searchParams) {
    for (const [k, v] of searchParams.entries()) {
      if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
      if (v.startsWith('eq.')) {
        if (String(row[k] ?? '') !== v.slice(3)) return false;
      } else if (v.startsWith('like.')) {
        const prefix = v.slice(5).replace(/\*$/, '');
        if (!String(row[k] ?? '').startsWith(prefix)) return false;
      } else if (v.startsWith('in.(')) {
        const items = v.slice(4, -1).split(',').map(s => s.replace(/^"|"$/g, ''));
        if (!items.includes(String(row[k] ?? ''))) return false;
      } else if (v.startsWith('gte.')) {
        if (String(row[k] ?? '') < v.slice(4)) return false;
      } else if (v.startsWith('lte.')) {
        if (String(row[k] ?? '') > v.slice(4)) return false;
      }
    }
    return true;
  }

  return { tables, matchRow };
}

test('Hybrid API: login Supabase, RBAC, getBootstrap, penilaian bobot SAS & tie-safe T/R, absen sparse', async t => {
  const originalEnv = process.env;
  process.env = {
    ...originalEnv,
    SUPABASE_URL: 'https://mtzcnnjyhqpznrcvddhv.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_mock_key',
    GAS_BRIDGE_URL: 'https://script.google.com/macros/s/test/exec',
    SISFO_BRIDGE_SECRET: randomBytes(32).toString('hex')
  };
  t.after(() => { process.env = originalEnv; });

  const { tables, matchRow } = makeMockDb();

  t.mock.method(globalThis, 'fetch', async (target, opts = {}) => {
    const u = new URL(target);
    const table = u.pathname.replace('/rest/v1/', '');
    const method = (opts.method || 'GET').toUpperCase();
    const rows = tables[table];
    assert.ok(Array.isArray(rows), `Unexpected table ${table}`);

    if (method === 'GET') {
      let filtered = rows.filter(r => matchRow(r, u.searchParams));
      const limit = Number(u.searchParams.get('limit') || 0);
      if (limit > 0) filtered = filtered.slice(0, limit);
      return Response.json(filtered);
    }
    if (method === 'POST') {
      const incoming = JSON.parse(opts.body);
      const list = Array.isArray(incoming) ? incoming : [incoming];
      const conflictCols = (u.searchParams.get('on_conflict') || '').split(',').filter(Boolean);
      for (const item of list) {
        if (conflictCols.length > 0) {
          const idx = rows.findIndex(r => conflictCols.every(c => String(r[c] ?? '') === String(item[c] ?? '')));
          if (idx >= 0) { rows[idx] = { ...rows[idx], ...item }; continue; }
        }
        rows.push({ ...item });
      }
      return new Response(null, { status: 204 });
    }
    if (method === 'PATCH') {
      const patch = JSON.parse(opts.body);
      for (const r of rows) {
        if (matchRow(r, u.searchParams)) Object.assign(r, patch);
      }
      return new Response(null, { status: 204 });
    }
    if (method === 'DELETE') {
      for (let i = rows.length - 1; i >= 0; i--) {
        if (matchRow(rows[i], u.searchParams)) rows.splice(i, 1);
      }
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unsupported ${method}`);
  });

  const call = (body) => new Promise((resolve) => {
    appHandler(
      { method: 'POST', body },
      {
        setHeader() {},
        status(code) { return { json: (payload) => resolve({ status: code, ...payload }) }; }
      }
    );
  });

  // 1. Login WALI via Supabase pn_auth
  const loginWali = await call({ action: 'login', username: '198601012010011001', password: '1234' });
  assert.equal(loginWali.status, 200);
  assert.equal(loginWali.ok, true);
  assert.equal(loginWali.data.user.role, 'WALI');
  const waliToken = loginWali.data.token;
  assert.equal(tables.pn_sessions.length, 1);
  assert.notEqual(tables.pn_sessions[0].token, waliToken); // stored hashed

  // 2. Login KEPSEK
  const loginKepsek = await call({ action: 'login', username: '197501012000011001', password: '9999' });
  assert.equal(loginKepsek.data.user.role, 'KEPSEK');
  const kepsekToken = loginKepsek.data.token;

  // 3. KEPSEK read-only enforced on writes
  const kepsekWrite = await call({
    action: 'savePeriodeSetting',
    token: kepsekToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    modePts: 'MODE_2_GABUNGAN',
    bobotHarianPts: 50,
    bobotUjianPts: 50,
    metodeSas: 'RATA_RATA',
    bobotSas: [50, 20, 30]
  });
  assert.equal(kepsekWrite.ok, false);
  assert.equal(kepsekWrite.code, 'FORBIDDEN');

  // 4. getBootstrap works for WALI
  const boot = await call({ action: 'getBootstrap', token: waliToken });
  assert.equal(boot.ok, true);
  assert.deepEqual(boot.data.kelasList, ['Kelas 4']);
  assert.equal(boot.data.mapelMeta.length, 1);

  // 5. Save flexible SAS weights (50/20/30) and partial PTS/SAS saves
  const saveSet = await call({
    action: 'savePeriodeSetting',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    modePts: 'MODE_2_GABUNGAN',
    bobotHarianPts: 50,
    bobotUjianPts: 50,
    metodeSas: 'RATA_RATA',
    bobotSas: [50, 20, 30]
  });
  assert.equal(saveSet.ok, true);

  // Save PTS only first
  await call({
    action: 'saveUjianPeriodeBatch',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    items: [
      { nisn: '0011223344', nilaiPts: 80 },
      { nisn: '0011223355', nilaiPts: 0 }
    ]
  });
  // Save SAS only second (must preserve PTS!)
  await call({
    action: 'saveUjianPeriodeBatch',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    items: [{ nisn: '0011223344', nilaiSas: 100 }]
  });

  const rekap = await call({
    action: 'getRekapPenilaianKelasMapel',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika'
  });
  assert.equal(rekap.ok, true);
  const s1 = rekap.data.siswa.find(s => s.nisn === '0011223344');
  const s2 = rekap.data.siswa.find(s => s.nisn === '0011223355');
  assert.equal(s1.nilaiUjianPts, 80);
  assert.equal(s1.nilaiUjianSas, 100);
  // 90*0.5 + 80*0.2 + 100*0.3 = 45 + 16 + 30 = 91
  assert.equal(s1.nilaiAkhirSemester, 91);
  // Both TP scores are tied at 90 and final < 100 -> tie-safe (no arbitrary R!)
  assert.equal(s1.jmlR, 0);
  // Student 2 has 0 (not null!) on SLM1 and PTS=0
  assert.equal(s2.nilaiUjianPts, 0);
  assert.equal(s2.nilaiRaporPts, 0);

  // 6. Sparse attendance: S inserts, H deletes
  await call({
    action: 'saveAbsenHarianBatch',
    token: waliToken,
    kelas: 'Kelas 4',
    items: [{ tanggal: '2026-08-10', nisn: '0011223344', status: 'S' }]
  });
  assert.equal(tables.pn_absen_log.length, 1);
  await call({
    action: 'saveAbsenHarianBatch',
    token: waliToken,
    kelas: 'Kelas 4',
    items: [{ tanggal: '2026-08-10', nisn: '0011223344', status: 'H' }]
  });
  assert.equal(tables.pn_absen_log.length, 0);

  // 6b. Kalender Pendidikan: dampak hari reguler vs asesmen + rekap mingguan
  tables.pn_kalender.push(
    { tanggal: '2026-08-17', berlaku_key: 'SEMUA', tahun_pelajaran: '2026/2027', semester: 'I', kategori: 'LIBUR_NASIONAL', keterangan: 'HUT RI', berlaku_kelas: 'SEMUA', masuk_efektif: false },
    { tanggal: '2026-09-21', berlaku_key: 'SEMUA', tahun_pelajaran: '2026/2027', semester: 'I', kategori: 'PTS', keterangan: 'Pekan PTS', berlaku_kelas: 'SEMUA', masuk_efektif: true }
  );
  const kalSem = await call({
    action: 'hitungEfektifSemester',
    token: waliToken,
    tahunPelajaran: '2026/2027',
    semester: 'I',
    jpPerPekan: 4
  });
  assert.equal(kalSem.ok, true);
  assert.equal(kalSem.data.totalHariAsesmen, 1);
  assert.equal(kalSem.data.totalLiburKhusus, 1);
  assert.ok(Array.isArray(kalSem.data.rincianMingguan) && kalSem.data.rincianMingguan.length >= 25);
  assert.ok(kalSem.data.rincianMingguan.some(w => w.hariAsesmen === 1 && w.kegiatanPenting.includes('Pekan PTS')));

  // 6c. Jadwal Pelajaran Acuan JJM x Kalender Harian
  const saveJw = await call({
    action: 'saveJadwalPiket',
    token: waliToken,
    kelas: 'Kelas 4',
    jenis: 'JADWAL_PELAJARAN',
    payload: {
      grid: {
        Senin: { '1': 'Upacara', '2': 'MTK', '3': 'MTK' },
        Selasa: { '1': 'MTK', '2': 'MTK', '3': 'MTK' },
        Rabu: {}, Kamis: {}, Jumat: {}, Sabtu: { '1': 'Kokurikuler', '2': 'Kokurikuler' }
      }
    }
  });
  assert.equal(saveJw.ok, true);
  assert.equal(saveJw.data.rekap.totalJpIN, 5);
  assert.equal(saveJw.data.rekap.totalJpKO, 2);
  const acuan = await call({ action: 'getJadwalAcuanMapel', token: waliToken, kelas: 'Kelas 4' });
  assert.equal(acuan.ok, true);
  assert.equal(acuan.data.found, true);
  const mtkAcuan = acuan.data.mapelAcuan.find(m => m.mapel === 'Matematika');
  assert.equal(mtkAcuan.jpPerMinggu, 5);
  assert.ok(mtkAcuan.totalJpEfektifS1 > 100);

  // 6d. Master ATP: simpan, rebalance JP ke Jadwal, dan sinkron ke Master TP tanpa hapus bobot/UUID
  tables.pn_master_tp[0].uuid_tp_row4 = 'UUID-KEEP-1';
  const saveAtp = await call({
    action: 'saveAtpBatch',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    semester: 'I',
    items: [
      { noAtp: 'TP-1', tp: 'Bilangan diperbarui', materi: 'Bilangan', alokasiJp: 10 },
      { noAtp: 'TP-3', tp: 'Pecahan baru', materi: 'Pecahan', alokasiJp: 10 }
    ]
  });
  assert.equal(saveAtp.ok, true);
  assert.equal(saveAtp.data.saved, 2);
  const reb = await call({
    action: 'rebalanceAtpJpFromJadwal',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    semester: 'I'
  });
  assert.equal(reb.ok, true);
  const atpAfter = await call({
    action: 'getAtpList',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    semester: 'I'
  });
  assert.equal(atpAfter.data.audit.selisih, 0);
  const syncTp = await call({
    action: 'syncAtpToMasterTp',
    token: waliToken,
    kelas: 'Kelas 4',
    mapel: 'Matematika',
    semester: 'I'
  });
  assert.equal(syncTp.ok, true);
  assert.equal(tables.pn_master_tp.find(r => r.kode_tp === 'TP-1').uuid_tp_row4, 'UUID-KEEP-1');
  assert.equal(tables.pn_master_tp.find(r => r.kode_tp === 'TP-1').bobot_persen, 50);

  // 7. Logout revokes session
  await call({ action: 'logout', token: waliToken });
  const afterLogout = await call({ action: 'getBootstrap', token: waliToken });
  assert.equal(afterLogout.ok, false);
  assert.equal(afterLogout.code, 'UNAUTHORIZED');
});
