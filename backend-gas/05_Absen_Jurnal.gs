/**
 * 05_Absen_Jurnal.gs
 * Absensi Digital Sparse (pn_absen_log: hanya S/I/A/T, H default),
 * Rekap Bulanan (pn_absen_rekap), Bundel Cetak 1 Semester (6 bulan, 6 hari sekolah),
 * Peringatan Dini Alpa, dan Jurnal Harian Mengajar (pn_jurnal_guru).
 */

const VALID_SPARSE_ABSEN_ = Object.freeze(['S', 'I', 'A', 'T']);

function getStudentStorageKey_(siswaOrId) {
  if (typeof siswaOrId === 'string') {
    return normalizeNisn_(siswaOrId) || String(siswaOrId || '').trim();
  }
  if (!siswaOrId) return '';
  return normalizeNisn_(siswaOrId.nisn) || String(siswaOrId.kunci || siswaOrId.nisn || '').trim();
}

function formatYearMonth_(tahun, bulan) {
  return Number(tahun) + '-' + String(Number(bulan)).padStart(2, '0');
}

/**
 * Mengambil data absensi lengkap 1 bulan untuk 1 kelas:
 * - Roster terekonsiliasi bulan tersebut (termasuk arsiran mutasi masuk/keluar tengah bulan)
 * - Kalender efektif 6 hari (Minggu libur, Sabtu aktif, libur pn_kalender)
 * - Log harian sparse (S/I/A/T) + rekap bulanan per siswa
 */
function getAbsenBulanan_(kelasRaw, tahunRaw, bulanRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const kelas = normalizeKelas_(kelasRaw);
  const tahun = Number(tahunRaw);
  const bulan = Number(bulanRaw);
  if (!kelas || !tahun || bulan < 1 || bulan > 12) {
    throw new Error('Parameter kelas, tahun, dan bulan (1-12) wajib valid.');
  }

  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const ym = formatYearMonth_(tahun, bulan);

  const rosterData = getRosterKelasFiltered_(kelas, tahun, bulan);
  const kalItems = getKalender_(tp);
  const kalBulan = hitungEfektifBulan_(tahun, bulan, kalItems, kelas);
  const refGtk = getReferensiGtk_();

  const ss = getSpreadsheet_();

  // 1. Baca pn_absen_log bulan tersebut
  const logByStudent = {};
  const shLog = ss.getSheetByName('pn_absen_log');
  if (shLog && shLog.getLastRow() >= 2) {
    const range = shLog.getRange(2, 1, shLog.getLastRow() - 1, PN_SCHEMAS.pn_absen_log.length);
    const dRows = range.getDisplayValues();
    const rRows = range.getValues();

    for (let i = 0; i < dRows.length; i++) {
      const dr = dRows[i];
      if (normalizeKelas_(dr[3]) !== kelas) continue;

      const tgl = (Object.prototype.toString.call(rRows[i][0]) === '[object Date]')
        ? parseTanggalID_(rRows[i][0])
        : parseTanggalID_(dr[0]);
      if (!tgl || !tgl.startsWith(ym)) continue;

      const sKey = getStudentStorageKey_(dr[4]);
      const status = String(dr[5] || '').trim().toUpperCase();
      if (!sKey || VALID_SPARSE_ABSEN_.indexOf(status) < 0) continue;

      const dayNum = parseInt(tgl.slice(8, 10), 10);
      if (!logByStudent[sKey]) logByStudent[sKey] = {};
      logByStudent[sKey][dayNum] = {
        tanggal: tgl,
        status: status,
        catatan: String(dr[6] || '').trim()
      };
    }
  }

  // 2. Baca pn_absen_rekap bulan tersebut
  const manualRekapMap = {};
  const shRekap = ss.getSheetByName('pn_absen_rekap');
  if (shRekap && shRekap.getLastRow() >= 2) {
    const rows = shRekap.getRange(2, 1, shRekap.getLastRow() - 1, PN_SCHEMAS.pn_absen_rekap.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeKelas_(r[3]) !== kelas) return;
      const bulanCol = String(r[2] || '').trim();
      if (bulanCol !== ym && Number(bulanCol) !== bulan) return;
      if (bulanCol === String(bulan) && normalizeTahunPelajaran_(r[0]) !== tp) return;

      const sKey = getStudentStorageKey_(r[4]);
      if (!sKey) return;
      manualRekapMap[sKey] = {
        sakit: Number(r[5] || 0),
        izin: Number(r[6] || 0),
        alpa: Number(r[7] || 0),
        modeInput: String(r[8] || 'HARIAN').trim().toUpperCase()
      };
    });
  }

  // 3. Hitung rekap akhir tiap siswa dengan memperhitungkan hari efektif & mutasi tengah bulan
  const rekapPerSiswa = {};
  rosterData.siswa.forEach(s => {
    const sKey = getStudentStorageKey_(s);
    const logs = logByStudent[sKey] || {};
    let sakitHarian = 0;
    let izinHarian = 0;
    let alpaHarian = 0;
    let terlambatHarian = 0;
    let hariAktifSiswa = 0;

    kalBulan.detailHari.forEach(dh => {
      if (!dh.isEfektif) return;
      if (s.arsirSebelumHari && dh.hari < s.arsirSebelumHari) return;
      if (s.arsirSetelahHari && dh.hari > s.arsirSetelahHari) return;

      hariAktifSiswa++;
      const entry = logs[dh.hari];
      if (!entry) return;
      if (entry.status === 'S') sakitHarian++;
      else if (entry.status === 'I') izinHarian++;
      else if (entry.status === 'A') alpaHarian++;
      else if (entry.status === 'T') terlambatHarian++;
    });

    const saved = manualRekapMap[sKey];
    const useManual = saved && saved.modeInput === 'REKAP_MANUAL';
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
  });

  return {
    tahunPelajaran: tp,
    semester: sem,
    tahun: tahun,
    bulan: bulan,
    ym: ym,
    kelas: kelas,
    fase: rosterData.fase,
    statistikSiswa: rosterData.statistik,
    siswa: rosterData.siswa,
    kalender: kalBulan,
    logHarian: logByStudent,
    rekapPerSiswa: rekapPerSiswa,
    waliKelas: refGtk.waliKelas[kelas] || { nama: '.........................', nip: '-' },
    guruMapel: refGtk.guruMapelByKelas[kelas] || [],
    kepsek: refGtk.kepsek
  };
}

/**
 * Mengambil bundel daftar hadir 1 semester penuh (6 bulan) untuk cetak bundel A4 Landscape.
 */
function getAbsenBundelSemester_(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const kelas = normalizeKelas_(kelasRaw);
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const tahunAwal = getTahunAwal_(tp);

  const months = (sem === 'II' || sem === '2' || sem === 'GENAP')
    ? [1, 2, 3, 4, 5, 6].map(m => ({ tahun: tahunAwal + 1, bulan: m }))
    : [7, 8, 9, 10, 11, 12].map(m => ({ tahun: tahunAwal, bulan: m }));

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas: kelas,
    bulanList: months.map(it => getAbsenBulanan_(kelas, it.tahun, it.bulan, tp, sem))
  };
}

/**
 * Menyimpan absensi harian secara SPARSE ke pn_absen_log (hanya S/I/A/T).
 * Jika status "H" atau kosong, baris lama pada tanggal tersebut dihapus agar sheet tetap ramping.
 * Sekaligus menyinkronkan agregat bulan tersebut ke pn_absen_rekap (mode_input = HARIAN).
 */
function saveAbsenHarianBatch_(payload, user) {
  const cfg = getConfig_();
  const kelas = normalizeKelas_(payload && payload.kelas);
  if (!kelas) throw new Error('Parameter kelas wajib diisi.');

  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) return { updated: 0 };

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_absen_log');
  const cols = PN_SCHEMAS.pn_absen_log.length;
  const now = nowWib_();
  const actor = String((user && (user.nip !== '-' ? user.nip : user.idGtk)) || 'SYSTEM');

  const lastRow = sh.getLastRow();
  let existing = [];
  if (lastRow >= 2) {
    const range = sh.getRange(2, 1, lastRow - 1, cols);
    const dRows = range.getDisplayValues();
    const rRows = range.getValues();
    existing = dRows.map((dr, idx) => {
      const tgl = (Object.prototype.toString.call(rRows[idx][0]) === '[object Date]')
        ? parseTanggalID_(rRows[idx][0])
        : parseTanggalID_(dr[0]);
      const copy = dr.slice();
      copy[0] = tgl || dr[0];
      return copy;
    }).filter(r => r[0]);
  }

  const indexMap = {};
  existing.forEach((r, idx) => {
    const k = r[0] + '|' + normalizeKelas_(r[3]) + '|' + getStudentStorageKey_(r[4]);
    indexMap[k] = idx;
  });

  const touchedMonths = new Set();
  const toDeleteIndices = new Set();
  let changed = 0;

  items.forEach(it => {
    const tgl = parseTanggalID_(it.tanggal);
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!tgl || !sKey) return;

    touchedMonths.add(tgl.slice(0, 7));
    const status = String(it.status || 'H').trim().toUpperCase();
    const mapKey = tgl + '|' + kelas + '|' + sKey;

    if (status === 'H' || status === '' || status === '-') {
      if (indexMap[mapKey] !== undefined) {
        toDeleteIndices.add(indexMap[mapKey]);
        changed++;
      }
      return;
    }

    if (VALID_SPARSE_ABSEN_.indexOf(status) < 0) {
      throw new Error('Status absen tidak dikenal: "' + status + '" (gunakan H, S, I, A, atau T).');
    }

    const rec = [
      tgl,
      tp,
      sem,
      kelas,
      sKey,
      status,
      String(it.catatan || '').trim(),
      actor,
      now
    ];

    if (indexMap[mapKey] !== undefined) {
      toDeleteIndices.delete(indexMap[mapKey]);
      existing[indexMap[mapKey]] = rec;
    } else {
      indexMap[mapKey] = existing.length;
      existing.push(rec);
    }
    changed++;
  });

  const finalRows = existing.filter((_, idx) => !toDeleteIndices.has(idx));

  if (lastRow >= 2) {
    sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (finalRows.length > 0) {
    sh.getRange(2, 1, finalRows.length, cols).setValues(finalRows);
  }

  // Sinkronkan rekap bulanan otomatis untuk bulan yang tersentuh
  touchedMonths.forEach(ym => {
    const parts = ym.split('-');
    syncRekapBulanDariLog_(ss, kelas, Number(parts[0]), Number(parts[1]), tp, sem, finalRows);
  });

  return { updated: changed, totalLogRows: finalRows.length };
}

function syncRekapBulanDariLog_(ss, kelas, tahun, bulan, tp, sem, allLogRows) {
  const ym = formatYearMonth_(tahun, bulan);
  const shRekap = getWritablePnSheet_(ss, 'pn_absen_rekap');
  const cols = PN_SCHEMAS.pn_absen_rekap.length;
  const now = nowWib_();

  const counts = {};
  (allLogRows || []).forEach(r => {
    if (!String(r[0] || '').startsWith(ym)) return;
    if (normalizeKelas_(r[3]) !== kelas) return;
    const sKey = getStudentStorageKey_(r[4]);
    if (!sKey) return;
    if (!counts[sKey]) counts[sKey] = { S: 0, I: 0, A: 0 };
    const st = String(r[5] || '').toUpperCase();
    if (st === 'S') counts[sKey].S++;
    else if (st === 'I') counts[sKey].I++;
    else if (st === 'A') counts[sKey].A++;
  });

  const lastRow = shRekap.getLastRow();
  const kept = [];
  if (lastRow >= 2) {
    const existing = shRekap.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
    existing.forEach(r => {
      const sameScope = normalizeKelas_(r[3]) === kelas && String(r[2]).trim() === ym;
      // Pertahankan baris bulan/kelas lain; ganti baris HARIAN kelas+bulan ini dengan hitungan terbaru
      if (!sameScope) kept.push(r);
    });
  }

  Object.keys(counts).forEach(sKey => {
    const c = counts[sKey];
    if (c.S === 0 && c.I === 0 && c.A === 0) return;
    kept.push([tp, sem, ym, kelas, sKey, c.S, c.I, c.A, 'HARIAN', now]);
  });

  if (lastRow >= 2) {
    shRekap.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (kept.length > 0) {
    shRekap.getRange(2, 1, kept.length, cols).setValues(kept);
  }
}

/**
 * Menyimpan input rekap total bulanan secara langsung (mode_input = REKAP_MANUAL).
 */
function saveAbsenRekapBulananBatch_(payload) {
  const cfg = getConfig_();
  const kelas = normalizeKelas_(payload && payload.kelas);
  const tahun = Number(payload && payload.tahun);
  const bulan = Number(payload && payload.bulan);
  if (!kelas || !tahun || bulan < 1 || bulan > 12) {
    throw new Error('Parameter kelas, tahun, dan bulan wajib valid.');
  }

  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const ym = formatYearMonth_(tahun, bulan);
  const modeInput = String(payload.modeInput || 'REKAP_MANUAL').trim().toUpperCase();

  const ss = getSpreadsheet_();
  const shRekap = getWritablePnSheet_(ss, 'pn_absen_rekap');
  const cols = PN_SCHEMAS.pn_absen_rekap.length;
  const now = nowWib_();

  const lastRow = shRekap.getLastRow();
  const kept = [];
  if (lastRow >= 2) {
    const existing = shRekap.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
    existing.forEach(r => {
      if (!(normalizeKelas_(r[3]) === kelas && String(r[2]).trim() === ym)) {
        kept.push(r);
      }
    });
  }

  let savedCount = 0;
  (payload.items || []).forEach(it => {
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!sKey) return;
    const s = Math.max(0, parseInt(it.sakit || 0, 10) || 0);
    const iz = Math.max(0, parseInt(it.izin || 0, 10) || 0);
    const a = Math.max(0, parseInt(it.alpa || 0, 10) || 0);
    if (s === 0 && iz === 0 && a === 0 && modeInput === 'HARIAN') return;

    kept.push([tp, sem, ym, kelas, sKey, s, iz, a, modeInput, now]);
    savedCount++;
  });

  if (lastRow >= 2) {
    shRekap.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (kept.length > 0) {
    shRekap.getRange(2, 1, kept.length, cols).setValues(kept);
  }
  return { saved: savedCount, ym: ym, kelas: kelas };
}

/**
 * Peringatan dini siswa dengan akumulasi Alpa >= ambang_alpa_peringatan (default 3).
 */
function getPeringatanAlpa_(tahunPelajaranRaw, semesterRaw, allowedKelasList) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const ambang = Math.max(1, parseInt(cfg.ambang_alpa_peringatan || '3', 10) || 3);

  const ss = getSpreadsheet_();
  const shRekap = ss.getSheetByName('pn_absen_rekap');
  const alpaByKey = {};

  if (shRekap && shRekap.getLastRow() >= 2) {
    const rows = shRekap.getRange(2, 1, shRekap.getLastRow() - 1, PN_SCHEMAS.pn_absen_rekap.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[0]) !== tp) return;
      if (String(r[1] || '').trim().toUpperCase() !== sem) return;
      const kls = normalizeKelas_(r[3]);
      if (allowedKelasList && allowedKelasList.length > 0 && allowedKelasList.indexOf(kls) < 0) return;

      const sKey = getStudentStorageKey_(r[4]);
      if (!sKey) return;
      const a = parseInt(r[7] || 0, 10) || 0;
      if (!alpaByKey[kls + '|' + sKey]) {
        alpaByKey[kls + '|' + sKey] = { kelas: kls, sKey: sKey, sakit: 0, izin: 0, alpa: 0 };
      }
      alpaByKey[kls + '|' + sKey].sakit += (parseInt(r[5] || 0, 10) || 0);
      alpaByKey[kls + '|' + sKey].izin += (parseInt(r[6] || 0, 10) || 0);
      alpaByKey[kls + '|' + sKey].alpa += a;
    });
  }

  const roster = getRosterRekonsiliasi_();
  const siswaMap = {};
  roster.siswa.forEach(s => {
    if (s.statusRoster === 'PINDAH_KELUAR') return;
    siswaMap[s.kelas + '|' + getStudentStorageKey_(s)] = s;
  });

  const alerts = [];
  Object.keys(alpaByKey).forEach(compKey => {
    const rec = alpaByKey[compKey];
    if (rec.alpa < ambang) return;
    const s = siswaMap[compKey];
    if (!s) return;
    alerts.push({
      kelas: rec.kelas,
      nisn: s.nisn,
      kunci: s.kunci,
      nama: s.nama,
      statusRoster: s.statusRoster,
      sakit: rec.sakit,
      izin: rec.izin,
      alpa: rec.alpa,
      ambang: ambang
    });
  });

  return alerts.sort((a, b) => (b.alpa - a.alpa) || sortKelas_(a.kelas, b.kelas));
}

/* ==========================================================================
 * JURNAL HARIAN MENGAJAR (pn_jurnal_guru) — TARIK KEHADIRAN OTOMATIS
 * ========================================================================== */

function hitungRingkasanHadirTanggal_(kelasRaw, tanggalRaw) {
  const kelas = normalizeKelas_(kelasRaw);
  const tgl = parseTanggalID_(tanggalRaw);
  if (!kelas || !tgl) return { jmlHadir: 0, totalSiswa: 0, tidakHadirText: 'NIHIL', rincian: [] };

  const parts = tgl.split('-');
  const tahun = Number(parts[0]);
  const bulan = Number(parts[1]);
  const hari = Number(parts[2]);

  const rosterBulan = getRosterKelasFiltered_(kelas, tahun, bulan);
  const siswaAktifHariItu = rosterBulan.siswa.filter(s => {
    if (s.arsirSebelumHari && hari < s.arsirSebelumHari) return false;
    if (s.arsirSetelahHari && hari > s.arsirSetelahHari) return false;
    return true;
  });

  const ss = getSpreadsheet_();
  const shLog = ss.getSheetByName('pn_absen_log');
  const statusMap = {};

  if (shLog && shLog.getLastRow() >= 2) {
    const range = shLog.getRange(2, 1, shLog.getLastRow() - 1, PN_SCHEMAS.pn_absen_log.length);
    const dRows = range.getDisplayValues();
    const rRows = range.getValues();
    for (let i = 0; i < dRows.length; i++) {
      if (normalizeKelas_(dRows[i][3]) !== kelas) continue;
      const tRow = (Object.prototype.toString.call(rRows[i][0]) === '[object Date]')
        ? parseTanggalID_(rRows[i][0])
        : parseTanggalID_(dRows[i][0]);
      if (tRow !== tgl) continue;
      statusMap[getStudentStorageKey_(dRows[i][4])] = String(dRows[i][5] || '').trim().toUpperCase();
    }
  }

  const tidakHadir = [];
  siswaAktifHariItu.forEach(s => {
    const st = statusMap[getStudentStorageKey_(s)] || 'H';
    if (st === 'S' || st === 'I' || st === 'A') {
      tidakHadir.push({ nama: s.nama, nisn: s.nisn, status: st });
    }
  });

  const jmlHadir = Math.max(0, siswaAktifHariItu.length - tidakHadir.length);
  const tidakHadirText = tidakHadir.length > 0
    ? tidakHadir.map(x => x.nama + ' (' + x.status + ')').join(', ')
    : 'NIHIL';

  return {
    tanggal: tgl,
    kelas: kelas,
    totalSiswa: siswaAktifHariItu.length,
    jmlHadir: jmlHadir,
    jmlTidakHadir: tidakHadir.length,
    tidakHadirText: tidakHadirText,
    rincianTidakHadir: tidakHadir
  };
}

function getJurnalGuru_(filters, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_((filters && filters.tahunPelajaran) || cfg.tahun_pelajaran || '2026/2027');
  const sem = String((filters && filters.semester) || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelasFilter = filters && filters.kelas ? normalizeKelas_(filters.kelas) : '';
  const mapelFilter = filters && filters.mapel ? String(filters.mapel).trim() : '';

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_jurnal_guru');
  if (!sh || sh.getLastRow() < 2) return [];

  const range = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_jurnal_guru.length);
  const dRows = range.getDisplayValues();
  const rRows = range.getValues();

  const out = [];
  for (let i = 0; i < dRows.length; i++) {
    const r = dRows[i];
    if (!r[0]) continue;
    if (tp && normalizeTahunPelajaran_(r[2]) !== tp) continue;
    if (sem && String(r[3] || '').trim().toUpperCase() !== sem) continue;

    const kls = normalizeKelas_(r[4]);
    if (kelasFilter && kls !== kelasFilter) continue;
    if (!canViewKelas_(user, kls)) continue;
    if (mapelFilter && !isSameMapel_(r[5], mapelFilter)) continue;

    const tgl = (Object.prototype.toString.call(rRows[i][1]) === '[object Date]')
      ? parseTanggalID_(rRows[i][1])
      : parseTanggalID_(r[1]);

    out.push({
      id: r[0],
      tanggal: tgl || r[1],
      tahunPelajaran: r[2],
      semester: r[3],
      kelas: kls,
      mapel: r[5],
      nipGuru: r[6],
      idTp: r[7],
      ringkasanMateri: r[8],
      jmlHadir: Number(r[9] || 0),
      tidakHadirText: r[10],
      catatan: r[11]
    });
  }

  return out.sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
}

function saveJurnalGuru_(item, user) {
  const cfg = getConfig_();
  const tgl = parseTanggalID_(item && item.tanggal) || todayWib_();
  const kelas = normalizeKelas_(item && item.kelas);
  const mapel = String((item && item.mapel) || '').trim();
  if (!kelas || !mapel) throw new Error('Kelas dan mata pelajaran jurnal wajib diisi.');

  assertEditMapel_(user, kelas, mapel);

  const tp = normalizeTahunPelajaran_(item.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(item.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const id = String(item.id || '').trim() || makeId_('JRN');
  const nipGuru = String((item.nipGuru || (user.nip !== '-' ? user.nip : user.idGtk)) || '').trim();

  // Tarik otomatis kehadiran dari pn_absen_log bila tidak diisi manual
  let jmlHadir = item.jmlHadir;
  let tidakHadirText = String(item.tidakHadirText || '').trim();
  if (jmlHadir === undefined || jmlHadir === null || jmlHadir === '' || item.autoTarikAbsen === true) {
    const snap = hitungRingkasanHadirTanggal_(kelas, tgl);
    jmlHadir = snap.jmlHadir;
    if (!tidakHadirText || item.autoTarikAbsen === true) {
      tidakHadirText = snap.tidakHadirText;
    }
  }

  const rec = [
    id,
    tgl,
    tp,
    sem,
    kelas,
    mapel,
    nipGuru,
    String(item.idTp || '').trim(),
    String(item.ringkasanMateri || '').trim(),
    Number(jmlHadir || 0),
    tidakHadirText || 'NIHIL',
    String(item.catatan || '').trim()
  ];

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_jurnal_guru');
  const cols = PN_SCHEMAS.pn_jurnal_guru.length;
  const lastRow = sh.getLastRow();

  if (lastRow >= 2) {
    const ids = sh.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === id) {
        sh.getRange(i + 2, 1, 1, cols).setValues([rec]);
        return { id: id, status: 'updated', jmlHadir: rec[9], tidakHadirText: rec[10] };
      }
    }
  }

  sh.appendRow(rec);
  return { id: id, status: 'created', jmlHadir: rec[9], tidakHadirText: rec[10] };
}

function deleteJurnalGuru_(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new Error('ID jurnal wajib diisi.');

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_jurnal_guru');
  const cols = PN_SCHEMAS.pn_jurnal_guru.length;
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return { deleted: 0 };

  const rows = sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
  const kept = [];
  let deleted = 0;

  rows.forEach(r => {
    if (String(r[0] || '').trim() === id) {
      assertEditMapel_(user, r[4], r[5]);
      deleted++;
    } else if (r[0]) {
      kept.push(r);
    }
  });

  if (deleted > 0) {
    sh.getRange(2, 1, lastRow - 1, cols).clearContent();
    if (kept.length > 0) {
      sh.getRange(2, 1, kept.length, cols).setValues(kept);
    }
  }
  return { deleted: deleted };
}
