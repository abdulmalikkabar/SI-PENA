import {
  ApiError,
  dbDelete,
  dbInsert,
  dbSelect,
  dbSelectOne,
  dbUpdate,
  dbUpsert,
  eq,
  inList
} from './db.js';
import {
  getDaysInMonth,
  getStudentStorageKey,
  getTahunAwal,
  isSameMapel,
  makeId,
  normalizeKelas,
  normalizeTahunPelajaran,
  parseTanggalID,
  resolveMapelKey,
  sortKelas,
  todayWib
} from './utils.js';
import {
  getConfig,
  getMapelMeta,
  getReferensiGtk,
  getRosterKelasFiltered,
  getRosterRekonsiliasi
} from './roster.js';
import {
  assertEditMapel,
  canViewKelas,
  getKalender,
  hitungEfektifBulan
} from './authKalender.js';

const VALID_SPARSE_ABSEN = Object.freeze(['S', 'I', 'A', 'T']);

function studentKey(siswaOrId) {
  if (!siswaOrId) return '';
  if (typeof siswaOrId === 'object') {
    return getStudentStorageKey(siswaOrId.nisn) || String(siswaOrId.kunci || siswaOrId.nisn || '').trim();
  }
  return getStudentStorageKey(siswaOrId);
}

function formatYearMonth(tahun, bulan) {
  return `${Number(tahun)}-${String(Number(bulan)).padStart(2, '0')}`;
}

function monthDateRange(tahun, bulan) {
  const ym = formatYearMonth(tahun, bulan);
  const lastDay = getDaysInMonth(tahun, bulan);
  return {
    ym,
    startDate: `${ym}-01`,
    endDate: `${ym}-${String(lastDay).padStart(2, '0')}`
  };
}

/**
 * Mengambil data absensi lengkap 1 bulan untuk 1 kelas:
 * - Roster terekonsiliasi bulan tersebut (termasuk arsiran mutasi masuk/keluar tengah bulan)
 * - Kalender efektif 6 hari (Minggu libur, Sabtu aktif, libur pn_kalender)
 * - Log harian sparse (S/I/A/T) + rekap bulanan per siswa
 */
export async function getAbsenBulanan(kelasRaw, tahun, bulan, tahunPelajaranRaw, semesterRaw) {
  const cfg = await getConfig();
  const kelas = normalizeKelas(kelasRaw);
  const tahunNum = Number(tahun);
  const bulanNum = Number(bulan);
  if (!kelas || !tahunNum || bulanNum < 1 || bulanNum > 12) {
    throw new ApiError('Parameter kelas, tahun, dan bulan (1-12) wajib valid.', 'INVALID_INPUT', 400);
  }

  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const { ym, startDate, endDate } = monthDateRange(tahunNum, bulanNum);

  const [rosterData, kalItems, refGtk, logRows, rekapRows] = await Promise.all([
    getRosterKelasFiltered(kelas, tahunNum, bulanNum, tp),
    getKalender(tp),
    getReferensiGtk(),
    dbSelect('pn_absen_log', {
      kelas: eq(kelas),
      tanggal: [`gte.${startDate}`, `lte.${endDate}`]
    }),
    dbSelect('pn_absen_rekap', {
      kelas: eq(kelas),
      bulan: inList([ym, String(bulanNum)])
    })
  ]);

  const kalBulan = await hitungEfektifBulan(tahunNum, bulanNum, kalItems, kelas);

  // 1. Petakan pn_absen_log bulan tersebut
  const logByStudent = {};
  for (const r of logRows) {
    const tgl = parseTanggalID(r.tanggal);
    if (!tgl || !tgl.startsWith(ym)) continue;

    const sKey = studentKey(r.nisn);
    const status = String(r.status || '').trim().toUpperCase();
    if (!sKey || !VALID_SPARSE_ABSEN.includes(status)) continue;

    const dayNum = parseInt(tgl.slice(8, 10), 10);
    if (!logByStudent[sKey]) logByStudent[sKey] = {};
    logByStudent[sKey][dayNum] = {
      tanggal: tgl,
      status,
      catatan: String(r.catatan || '').trim()
    };
  }

  // 2. Petakan pn_absen_rekap bulan tersebut
  const manualRekapMap = {};
  for (const r of rekapRows) {
    const bulanCol = String(r.bulan || '').trim();
    if (bulanCol !== ym && Number(bulanCol) !== bulanNum) continue;
    if (bulanCol === String(bulanNum) && normalizeTahunPelajaran(r.tahun_pelajaran) !== tp) continue;

    const sKey = studentKey(r.nisn);
    if (!sKey) continue;
    manualRekapMap[sKey] = {
      sakit: Number(r.sakit || 0),
      izin: Number(r.izin || 0),
      alpa: Number(r.alpa || 0),
      modeInput: String(r.mode_input || 'HARIAN').trim().toUpperCase()
    };
  }

  // 3. Hitung rekap akhir tiap siswa dengan memperhitungkan hari efektif & mutasi tengah bulan
  const rekapPerSiswa = {};
  for (const s of (rosterData.siswa || [])) {
    const sKey = studentKey(s);
    const logs = logByStudent[sKey] || {};
    let sakitHarian = 0;
    let izinHarian = 0;
    let alpaHarian = 0;
    let terlambatHarian = 0;
    let hariAktifSiswa = 0;

    for (const dh of (kalBulan.detailHari || [])) {
      if (!dh.isEfektif) continue;
      if (s.arsirSebelumHari && dh.hari < s.arsirSebelumHari) continue;
      if (s.arsirSetelahHari && dh.hari > s.arsirSetelahHari) continue;

      hariAktifSiswa++;
      const entry = logs[dh.hari];
      if (!entry) continue;
      if (entry.status === 'S') sakitHarian++;
      else if (entry.status === 'I') izinHarian++;
      else if (entry.status === 'A') alpaHarian++;
      else if (entry.status === 'T') terlambatHarian++;
    }

    const saved = manualRekapMap[sKey];
    const useManual = Boolean(saved && saved.modeInput === 'REKAP_MANUAL');
    const sCount = useManual ? saved.sakit : sakitHarian;
    const iCount = useManual ? saved.izin : izinHarian;
    const aCount = useManual ? saved.alpa : alpaHarian;
    const totalTidakHadir = sCount + iCount + aCount;

    rekapPerSiswa[sKey] = {
      sakit: sCount,
      izin: iCount,
      alpa: aCount,
      terlambat: terlambatHarian,
      jumlahTidakHadir: totalTidakHadir,
      hadirEfektif: Math.max(0, hariAktifSiswa - totalTidakHadir),
      hariEfektifSiswa: hariAktifSiswa,
      modeInput: useManual ? 'REKAP_MANUAL' : 'HARIAN'
    };
  }

  return {
    tahunPelajaran: tp,
    semester: sem,
    tahun: tahunNum,
    bulan: bulanNum,
    ym,
    kelas,
    fase: rosterData.fase,
    statistikSiswa: rosterData.statistik,
    siswa: rosterData.siswa,
    kalender: kalBulan,
    logHarian: logByStudent,
    rekapPerSiswa,
    waliKelas: (refGtk.waliKelas && refGtk.waliKelas[kelas]) || { nama: '.........................', nip: '-' },
    guruMapel: (refGtk.guruMapelByKelas && refGtk.guruMapelByKelas[kelas]) || [],
    kepsek: refGtk.kepsek
  };
}

/**
 * Mengambil bundel daftar hadir 1 semester penuh (6 bulan) untuk cetak bundel A4 Landscape.
 */
export async function getAbsenBundelSemester(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = await getConfig();
  const kelas = normalizeKelas(kelasRaw);
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const tahunAwal = getTahunAwal(tp);

  const months = (sem === 'II' || sem === '2' || sem === 'GENAP')
    ? [1, 2, 3, 4, 5, 6].map(m => ({ tahun: tahunAwal + 1, bulan: m }))
    : [7, 8, 9, 10, 11, 12].map(m => ({ tahun: tahunAwal, bulan: m }));

  const bulanList = await Promise.all(
    months.map(it => getAbsenBulanan(kelas, it.tahun, it.bulan, tp, sem))
  );

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    bulanList
  };
}

async function syncRekapBulanDariLog(kelas, tahun, bulan, tp, sem) {
  const { ym, startDate, endDate } = monthDateRange(tahun, bulan);
  const nowIso = new Date().toISOString();

  const [monthLogs, existingRekap] = await Promise.all([
    dbSelect('pn_absen_log', {
      kelas: eq(kelas),
      tanggal: [`gte.${startDate}`, `lte.${endDate}`]
    }),
    dbSelect('pn_absen_rekap', {
      kelas: eq(kelas),
      bulan: eq(ym)
    })
  ]);

  const counts = {};
  for (const r of monthLogs) {
    const sKey = studentKey(r.nisn);
    if (!sKey) continue;
    if (!counts[sKey]) counts[sKey] = { S: 0, I: 0, A: 0 };
    const st = String(r.status || '').trim().toUpperCase();
    if (st === 'S') counts[sKey].S++;
    else if (st === 'I') counts[sKey].I++;
    else if (st === 'A') counts[sKey].A++;
  }

  const manualSet = new Set();
  const existingHarianKeys = [];
  for (const r of existingRekap) {
    const sKey = studentKey(r.nisn);
    if (!sKey) continue;
    const mode = String(r.mode_input || 'HARIAN').trim().toUpperCase();
    if (mode === 'REKAP_MANUAL') {
      manualSet.add(sKey);
    } else {
      existingHarianKeys.push(sKey);
    }
  }

  const toUpsert = [];
  const activeHarianKeys = new Set();
  for (const sKey of Object.keys(counts)) {
    if (manualSet.has(sKey)) continue;
    const c = counts[sKey];
    if (c.S === 0 && c.I === 0 && c.A === 0) continue;
    activeHarianKeys.add(sKey);
    toUpsert.push({
      kelas,
      bulan: ym,
      nisn: sKey,
      tahun_pelajaran: tp,
      semester: sem,
      sakit: c.S,
      izin: c.I,
      alpa: c.A,
      mode_input: 'HARIAN',
      updated_at: nowIso
    });
  }

  const toDeleteKeys = existingHarianKeys.filter(k => !activeHarianKeys.has(k));

  const ops = [];
  if (toDeleteKeys.length > 0) {
    ops.push(
      dbDelete('pn_absen_rekap', {
        kelas: eq(kelas),
        bulan: eq(ym),
        nisn: inList(toDeleteKeys)
      })
    );
  }
  if (toUpsert.length > 0) {
    ops.push(dbUpsert('pn_absen_rekap', toUpsert, { onConflict: 'kelas,bulan,nisn' }));
  }
  if (ops.length > 0) {
    await Promise.all(ops);
  }

  return monthLogs.length;
}

/**
 * Menyimpan absensi harian secara SPARSE ke pn_absen_log (hanya S/I/A/T).
 * Jika status "H" atau kosong, baris lama pada tanggal tersebut dihapus agar tabel tetap ramping.
 * Sekaligus menyinkronkan agregat bulan tersebut ke pn_absen_rekap (mode_input = HARIAN),
 * kecuali siswa-bulan yang disetel REKAP_MANUAL.
 */
export async function saveAbsenHarianBatch(payload, user) {
  const cfg = await getConfig();
  const kelas = normalizeKelas(payload && payload.kelas);
  if (!kelas) throw new ApiError('Parameter kelas wajib diisi.', 'INVALID_INPUT', 400);

  const tp = normalizeTahunPelajaran(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) return { updated: 0 };

  const nowIso = new Date().toISOString();
  const actor = String((user && (user.nip && user.nip !== '-' ? user.nip : user.idGtk)) || 'SYSTEM');

  const touchedMonths = new Set();
  const upsertMap = new Map();
  const deleteMap = new Map();

  for (const it of items) {
    const tgl = parseTanggalID(it && it.tanggal);
    const sKey = studentKey(it && (it.nisn || it.kunci));
    if (!tgl || !sKey) continue;

    touchedMonths.add(tgl.slice(0, 7));
    const status = String((it && it.status) || 'H').trim().toUpperCase();
    const mapKey = `${tgl}|${sKey}`;

    if (status === 'H' || status === '' || status === '-') {
      upsertMap.delete(mapKey);
      deleteMap.set(mapKey, { tanggal: tgl, nisn: sKey });
      continue;
    }

    if (!VALID_SPARSE_ABSEN.includes(status)) {
      throw new ApiError(
        `Status absen tidak dikenal: "${status}" (gunakan H, S, I, A, atau T).`,
        'INVALID_INPUT',
        400
      );
    }

    deleteMap.delete(mapKey);
    upsertMap.set(mapKey, {
      tanggal: tgl,
      kelas,
      nisn: sKey,
      tahun_pelajaran: tp,
      semester: sem,
      status,
      catatan: String((it && it.catatan) || '').trim(),
      input_by: actor,
      updated_at: nowIso
    });
  }

  const toUpsert = Array.from(upsertMap.values());
  const deletesByDate = new Map();
  for (const d of deleteMap.values()) {
    if (!deletesByDate.has(d.tanggal)) deletesByDate.set(d.tanggal, []);
    deletesByDate.get(d.tanggal).push(d.nisn);
  }

  const writeOps = [];
  if (toUpsert.length > 0) {
    writeOps.push(dbUpsert('pn_absen_log', toUpsert, { onConflict: 'tanggal,kelas,nisn' }));
  }
  for (const [tgl, nisnList] of deletesByDate.entries()) {
    writeOps.push(
      dbDelete('pn_absen_log', {
        kelas: eq(kelas),
        tanggal: eq(tgl),
        nisn: inList(nisnList)
      })
    );
  }
  if (writeOps.length > 0) {
    await Promise.all(writeOps);
  }

  // Sinkronkan rekap bulanan otomatis untuk bulan yang tersentuh
  let totalLogRows = 0;
  const monthCounts = await Promise.all(
    Array.from(touchedMonths).map(ym => {
      const [y, m] = ym.split('-').map(Number);
      return syncRekapBulanDariLog(kelas, y, m, tp, sem);
    })
  );
  for (const cnt of monthCounts) {
    totalLogRows += cnt;
  }

  const changed = toUpsert.length + deleteMap.size;
  return { updated: changed, totalLogRows };
}

/**
 * Menyimpan input rekap total bulanan secara langsung (mode_input = REKAP_MANUAL).
 */
export async function saveAbsenRekapBulananBatch(payload) {
  const cfg = await getConfig();
  const kelas = normalizeKelas(payload && payload.kelas);
  const tahun = Number(payload && payload.tahun);
  const bulan = Number(payload && payload.bulan);
  if (!kelas || !tahun || bulan < 1 || bulan > 12) {
    throw new ApiError('Parameter kelas, tahun, dan bulan wajib valid.', 'INVALID_INPUT', 400);
  }

  const tp = normalizeTahunPelajaran(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const ym = formatYearMonth(tahun, bulan);
  const modeInput = String(payload.modeInput || 'REKAP_MANUAL').trim().toUpperCase();
  const nowIso = new Date().toISOString();

  await dbDelete('pn_absen_rekap', {
    kelas: eq(kelas),
    bulan: eq(ym)
  });

  const rowsMap = new Map();
  for (const it of (payload.items || [])) {
    const sKey = studentKey(it && (it.nisn || it.kunci));
    if (!sKey) continue;
    const s = Math.max(0, parseInt(it.sakit || 0, 10) || 0);
    const iz = Math.max(0, parseInt(it.izin || 0, 10) || 0);
    const a = Math.max(0, parseInt(it.alpa || 0, 10) || 0);
    if (s === 0 && iz === 0 && a === 0 && modeInput === 'HARIAN') continue;

    rowsMap.set(sKey, {
      kelas,
      bulan: ym,
      nisn: sKey,
      tahun_pelajaran: tp,
      semester: sem,
      sakit: s,
      izin: iz,
      alpa: a,
      mode_input: modeInput,
      updated_at: nowIso
    });
  }

  const finalRows = Array.from(rowsMap.values());
  if (finalRows.length > 0) {
    await dbUpsert('pn_absen_rekap', finalRows, { onConflict: 'kelas,bulan,nisn' });
  }

  return { saved: finalRows.length, ym, kelas };
}

/**
 * Peringatan dini siswa dengan akumulasi Alpa >= ambang_alpa_peringatan (default 3).
 */
export async function getPeringatanAlpa(tahunPelajaranRaw, semesterRaw, allowedKelas) {
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const ambang = Math.max(1, parseInt(cfg.ambang_alpa_peringatan || '3', 10) || 3);

  const normalizedAllowed = Array.isArray(allowedKelas) && allowedKelas.length > 0
    ? allowedKelas.map(k => normalizeKelas(k)).filter(Boolean)
    : [];

  const query = {
    tahun_pelajaran: eq(tp),
    semester: eq(sem)
  };
  if (normalizedAllowed.length > 0) {
    query.kelas = inList(normalizedAllowed);
  }

  const [rekapRows, roster] = await Promise.all([
    dbSelect('pn_absen_rekap', query),
    getRosterRekonsiliasi(tp)
  ]);

  const alpaByKey = {};
  for (const r of rekapRows) {
    const kls = normalizeKelas(r.kelas);
    if (normalizedAllowed.length > 0 && !normalizedAllowed.includes(kls)) continue;

    const sKey = studentKey(r.nisn);
    if (!sKey) continue;
    const compKey = `${kls}|${sKey}`;
    if (!alpaByKey[compKey]) {
      alpaByKey[compKey] = { kelas: kls, sKey, sakit: 0, izin: 0, alpa: 0 };
    }
    alpaByKey[compKey].sakit += parseInt(r.sakit || 0, 10) || 0;
    alpaByKey[compKey].izin += parseInt(r.izin || 0, 10) || 0;
    alpaByKey[compKey].alpa += parseInt(r.alpa || 0, 10) || 0;
  }

  const siswaMap = {};
  for (const s of (roster.siswa || [])) {
    if (s.statusRoster === 'PINDAH_KELUAR') continue;
    siswaMap[`${s.kelas}|${studentKey(s)}`] = s;
  }

  const alerts = [];
  for (const compKey of Object.keys(alpaByKey)) {
    const rec = alpaByKey[compKey];
    if (rec.alpa < ambang) continue;
    const s = siswaMap[compKey];
    if (!s) continue;
    alerts.push({
      kelas: rec.kelas,
      nisn: s.nisn,
      kunci: s.kunci,
      nama: s.nama,
      statusRoster: s.statusRoster,
      sakit: rec.sakit,
      izin: rec.izin,
      alpa: rec.alpa,
      ambang
    });
  }

  return alerts.sort((a, b) => (b.alpa - a.alpa) || sortKelas(a.kelas, b.kelas));
}

/* ==========================================================================
 * JURNAL HARIAN MENGAJAR (pn_jurnal_guru) — TARIK KEHADIRAN OTOMATIS
 * ========================================================================== */

export async function hitungRingkasanHadirTanggal(kelasRaw, tanggalRaw) {
  const kelas = normalizeKelas(kelasRaw);
  const tgl = parseTanggalID(tanggalRaw);
  if (!kelas || !tgl) {
    return { jmlHadir: 0, totalSiswa: 0, tidakHadirText: 'NIHIL', rincian: [] };
  }

  const [tahun, bulan, hari] = tgl.split('-').map(Number);

  const [rosterBulan, logRows] = await Promise.all([
    getRosterKelasFiltered(kelas, tahun, bulan, tp),
    dbSelect('pn_absen_log', {
      kelas: eq(kelas),
      tanggal: eq(tgl)
    })
  ]);

  const siswaAktifHariItu = (rosterBulan.siswa || []).filter(s => {
    if (s.arsirSebelumHari && hari < s.arsirSebelumHari) return false;
    if (s.arsirSetelahHari && hari > s.arsirSetelahHari) return false;
    return true;
  });

  const statusMap = {};
  for (const r of logRows) {
    const sKey = studentKey(r.nisn);
    if (!sKey) continue;
    statusMap[sKey] = String(r.status || '').trim().toUpperCase();
  }

  const tidakHadir = [];
  for (const s of siswaAktifHariItu) {
    const st = statusMap[studentKey(s)] || 'H';
    if (st === 'S' || st === 'I' || st === 'A') {
      tidakHadir.push({ nama: s.nama, nisn: s.nisn, status: st });
    }
  }

  const jmlHadir = Math.max(0, siswaAktifHariItu.length - tidakHadir.length);
  const tidakHadirText = tidakHadir.length > 0
    ? tidakHadir.map(x => `${x.nama} (${x.status})`).join(', ')
    : 'NIHIL';

  return {
    tanggal: tgl,
    kelas,
    totalSiswa: siswaAktifHariItu.length,
    jmlHadir,
    jmlTidakHadir: tidakHadir.length,
    tidakHadirText,
    rincianTidakHadir: tidakHadir
  };
}

export async function getJurnalGuru(params, user) {
  const filters = params || {};
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(filters.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(filters.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelasFilter = filters.kelas ? normalizeKelas(filters.kelas) : '';
  const mapelFilter = filters.mapel ? String(filters.mapel).trim() : '';

  const query = { order: 'tanggal.desc' };
  if (tp) query.tahun_pelajaran = eq(tp);
  if (sem) query.semester = eq(sem);
  if (kelasFilter) query.kelas = eq(kelasFilter);

  const rows = await dbSelect('pn_jurnal_guru', query);
  const out = [];

  for (const r of rows) {
    if (!r.id) continue;
    const kls = normalizeKelas(r.kelas);
    if (kelasFilter && kls !== kelasFilter) continue;
    if (!(await canViewKelas(user, kls))) continue;
    if (mapelFilter && !isSameMapel(r.mapel, mapelFilter, mapelMeta)) continue;

    const tgl = parseTanggalID(r.tanggal) || String(r.tanggal || '');
    out.push({
      id: String(r.id),
      tanggal: tgl,
      tahunPelajaran: String(r.tahun_pelajaran || ''),
      semester: String(r.semester || ''),
      kelas: kls,
      mapel: String(r.mapel || ''),
      nipGuru: String(r.nip_guru || ''),
      idTp: String(r.id_tp || ''),
      ringkasanMateri: String(r.ringkasan_materi || ''),
      jmlHadir: Number(r.jml_hadir || 0),
      tidakHadirText: String(r.tidak_hadir_text || ''),
      catatan: String(r.catatan || '')
    });
  }

  return out.sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
}

export async function saveJurnalGuru(item, user) {
  if (!user) throw new ApiError('Sesi pengguna tidak valid.', 'UNAUTHORIZED', 401);
  if (user.role === 'KEPSEK') {
    throw new ApiError('FORBIDDEN: Kepala Sekolah memiliki akses baca saja.', 'FORBIDDEN', 403);
  }

  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tgl = parseTanggalID(item && item.tanggal) || todayWib();
  const kelas = normalizeKelas(item && item.kelas);
  const mapel = String((item && item.mapel) || '').trim();
  if (!kelas || !mapel) {
    throw new ApiError('Kelas dan mata pelajaran jurnal wajib diisi.', 'INVALID_INPUT', 400);
  }

  await assertEditMapel(user, kelas, mapel);

  const tp = normalizeTahunPelajaran(item.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(item.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const existingId = String(item.id || '').trim();
  const id = existingId || makeId('JRN');
  const userActor = String((user.nip && user.nip !== '-' ? user.nip : user.idGtk) || '').trim();
  const nipGuru = String((item.nipGuru || userActor) || '').trim();

  let existing = null;
  if (existingId) {
    existing = await dbSelectOne('pn_jurnal_guru', { id: eq(existingId) });
    if (existing && user.role !== 'ADMIN') {
      const isOwner = Boolean(userActor && existing.nip_guru && String(existing.nip_guru).trim() === userActor);
      if (!isOwner) {
        await assertEditMapel(user, existing.kelas, existing.mapel);
      }
    }
  }

  // Tarik otomatis kehadiran dari pn_absen_log bila tidak diisi manual
  let jmlHadir = item.jmlHadir;
  let tidakHadirText = String(item.tidakHadirText || '').trim();
  if (jmlHadir === undefined || jmlHadir === null || jmlHadir === '' || item.autoTarikAbsen === true) {
    const snap = await hitungRingkasanHadirTanggal(kelas, tgl);
    jmlHadir = snap.jmlHadir;
    if (!tidakHadirText || item.autoTarikAbsen === true) {
      tidakHadirText = snap.tidakHadirText;
    }
  }

  const rec = {
    id,
    tanggal: tgl,
    tahun_pelajaran: tp,
    semester: sem,
    kelas,
    mapel_key: resolveMapelKey(mapel, mapelMeta),
    mapel,
    nip_guru: nipGuru,
    id_tp: String(item.idTp || '').trim(),
    ringkasan_materi: String(item.ringkasanMateri || '').trim(),
    jml_hadir: Number(jmlHadir || 0),
    tidak_hadir_text: tidakHadirText || 'NIHIL',
    catatan: String(item.catatan || '').trim(),
    updated_at: new Date().toISOString()
  };

  if (existing) {
    await dbUpdate('pn_jurnal_guru', { id: eq(id) }, rec);
    return { id, status: 'updated', jmlHadir: rec.jml_hadir, tidakHadirText: rec.tidak_hadir_text };
  }

  await dbInsert('pn_jurnal_guru', rec);
  return { id, status: 'created', jmlHadir: rec.jml_hadir, tidakHadirText: rec.tidak_hadir_text };
}

export async function deleteJurnalGuru(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new ApiError('ID jurnal wajib diisi.', 'INVALID_INPUT', 400);

  if (!user) throw new ApiError('Sesi pengguna tidak valid.', 'UNAUTHORIZED', 401);
  if (user.role === 'KEPSEK') {
    throw new ApiError('FORBIDDEN: Kepala Sekolah memiliki akses baca saja.', 'FORBIDDEN', 403);
  }

  const existing = await dbSelectOne('pn_jurnal_guru', { id: eq(id) });
  if (!existing) return { deleted: 0 };

  const userActor = String((user.nip && user.nip !== '-' ? user.nip : user.idGtk) || '').trim();
  const isOwner = Boolean(userActor && existing.nip_guru && String(existing.nip_guru).trim() === userActor);
  if (user.role !== 'ADMIN' && !isOwner) {
    await assertEditMapel(user, existing.kelas, existing.mapel);
  }

  await dbDelete('pn_jurnal_guru', { id: eq(id) });
  return { deleted: 1 };
}
