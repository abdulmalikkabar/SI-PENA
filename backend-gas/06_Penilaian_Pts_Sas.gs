/**
 * 06_Penilaian_Pts_Sas.gs
 * Mesin Penilaian sesuai Panduan Pembelajaran & Asesmen (PPA) Edisi Revisi 2025:
 * - Pemisahan tegas Formatif (pn_formatif, termasuk 6 Kemampuan Fondasi Fase A)
 *   dari Sumatif (tidak pernah masuk/menjadi pembagi nilai rapor).
 * - Master TP (pn_master_tp) & Pemetaan UUID Siswa e-Rapor (pn_siswa_erapor_map).
 * - Sumatif Harian (pn_nilai_harian_header & pn_nilai_harian_detail).
 * - Dual-Mode Rumus Nilai Rapor PTS (MODE_1_MURNI_PTS vs MODE_2_GABUNGAN, roundHalfUp_)
 *   beserta fitur Kunci Periode oleh Operator (pn_periode_setting.dikunci_admin).
 * - Nilai Akhir Semester (3 opsi: RATA_RATA, BOBOT_TP, PERSEN_TUNTAS_TP) +
 *   generator T/R otomatis sesuai rumus validasi kolom L e-Rapor Kemendikdasmen.
 * - Aggregator Rapor PTS Kelas (8 Wajib + 2 Mulok + Total Nilai + TTD) & Progres Setor Nilai.
 *
 * CATATAN KEAMANAN: Modul ini HANYA menulis ke tab pn_* (TIDAK menyentuh Nilai_Akademik / tab existing).
 */

/* ==========================================================================
 * 1. PENGATURAN PERIODE & KUNCI OPERATOR (pn_periode_setting)
 * ========================================================================== */

function validateBobotSas_(weights) {
  if (!Array.isArray(weights) || weights.length !== 3 ||
      !weights.every(w => Number.isInteger(w) && w >= 0 && w <= 100) ||
      weights.reduce((a, b) => a + b, 0) !== 100) {
    throw new Error('Bobot harian, PTS, dan SAS harus berupa bilangan bulat 0 sampai 100 dengan total 100%.');
  }
  return weights;
}

// Kolom metode lama tanpa akhiran tetap berarti 50% harian dan 50% SAS.
function readMetodeSas_(raw) {
  const [metodeSas, ...parts] = String(raw || 'RATA_RATA').trim().toUpperCase().split('|');
  return { metodeSas, bobotSas: parts.length ? validateBobotSas_(parts.map(Number)) : [50, 0, 50] };
}

function weightedSemester_(values, weights) {
  let total = 0;
  let divisor = 0;
  values.forEach((value, i) => {
    if (value == null || !weights[i]) return;
    total += value * weights[i];
    divisor += weights[i];
  });
  return divisor ? total / divisor : null;
}

function getDefaultPeriodeSetting_(tp, sem, kelas, mapel) {
  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas: kelas,
    mapel: mapel,
    modePts: 'MODE_2_GABUNGAN',
    bobotHarianPts: 50,
    bobotUjianPts: 50,
    metodeSas: 'RATA_RATA',
    bobotSas: [50, 0, 50],
    dikunciAdmin: false,
    updatedBy: '',
    updatedAt: ''
  };
}

function getPeriodeSetting_(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);
  const mapel = String(mapelRaw || '').trim();

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_periode_setting');
  if (!sh || sh.getLastRow() < 2) {
    return getDefaultPeriodeSetting_(tp, sem, kelas, mapel);
  }

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_periode_setting.length).getDisplayValues();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (
      normalizeTahunPelajaran_(r[0]) === tp &&
      String(r[1] || '').trim().toUpperCase() === sem &&
      normalizeKelas_(r[2]) === kelas &&
      isSameMapel_(r[3], mapel)
    ) {
      return {
        tahunPelajaran: tp,
        semester: sem,
        kelas: kelas,
        mapel: r[3] || mapel,
        modePts: String(r[4] || 'MODE_2_GABUNGAN').trim().toUpperCase(),
        bobotHarianPts: Number(r[5] !== '' ? r[5] : 50),
        bobotUjianPts: Number(r[6] !== '' ? r[6] : 50),
        ...readMetodeSas_(r[7]),
        dikunciAdmin: String(r[8] || '').trim().toUpperCase() === 'YA',
        updatedBy: r[9] || '',
        updatedAt: r[10] || ''
      };
    }
  }

  return getDefaultPeriodeSetting_(tp, sem, kelas, mapel);
}

function assertPeriodeUnlocked_(tp, sem, kelas, mapel, user) {
  if (user && user.role === 'ADMIN') return;
  const setting = getPeriodeSetting_(kelas, mapel, tp, sem);
  if (setting.dikunciAdmin) {
    throw new Error('FORBIDDEN: Periode penilaian ' + mapel + ' (' + kelas + ') telah dikunci oleh Operator.');
  }
}

function savePeriodeSetting_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(payload.kelas);
  const mapel = String(payload.mapel || '').trim();

  assertEditMapel_(user, kelas, mapel);
  assertPeriodeUnlocked_(tp, sem, kelas, mapel, user);

  const current = getPeriodeSetting_(kelas, mapel, tp, sem);
  const modePts = String(payload.modePts || current.modePts || 'MODE_2_GABUNGAN').trim().toUpperCase();
  if (modePts !== 'MODE_1_MURNI_PTS' && modePts !== 'MODE_2_GABUNGAN') {
    throw new Error('modePts harus MODE_1_MURNI_PTS atau MODE_2_GABUNGAN.');
  }

  const bobotHarian = Math.max(0, Number(payload.bobotHarianPts !== undefined ? payload.bobotHarianPts : current.bobotHarianPts));
  const bobotUjian = Math.max(0, Number(payload.bobotUjianPts !== undefined ? payload.bobotUjianPts : current.bobotUjianPts));
  if (modePts === 'MODE_2_GABUNGAN' && (bobotHarian + bobotUjian) <= 0) {
    throw new Error('Total bobot harian + bobot PTS harus lebih dari 0.');
  }

  const metodeSas = String(payload.metodeSas || current.metodeSas || 'RATA_RATA').trim().toUpperCase();
  const dikunciVal = (user.role === 'ADMIN' && payload.dikunciAdmin !== undefined)
    ? ((payload.dikunciAdmin === true || String(payload.dikunciAdmin).toUpperCase() === 'YA') ? 'YA' : 'TIDAK')
    : (current.dikunciAdmin ? 'YA' : 'TIDAK');

  const actor = String(user.nip !== '-' ? user.nip : user.idGtk);
  const now = nowWib_();
  if (!['RATA_RATA', 'BOBOT_TP', 'PERSEN_TUNTAS_TP'].includes(metodeSas)) throw new Error('Metode SAS tidak dikenal.');
  const weights = validateBobotSas_(payload.bobotSas === undefined ? current.bobotSas : payload.bobotSas);
  const methodCell = weights.join('|') === '50|0|50' ? metodeSas : [metodeSas, ...weights].join('|');
  const rec = [tp, sem, kelas, mapel, modePts, bobotHarian, bobotUjian, methodCell, dikunciVal, actor, now];

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_periode_setting');
  const cols = PN_SCHEMAS.pn_periode_setting.length;
  const lastRow = sh.getLastRow();

  if (lastRow >= 2) {
    const rows = sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (
        normalizeTahunPelajaran_(r[0]) === tp &&
        String(r[1] || '').trim().toUpperCase() === sem &&
        normalizeKelas_(r[2]) === kelas &&
        isSameMapel_(r[3], mapel)
      ) {
        sh.getRange(i + 2, 1, 1, cols).setValues([rec]);
        return getPeriodeSetting_(kelas, mapel, tp, sem);
      }
    }
  }

  sh.appendRow(rec);
  return getPeriodeSetting_(kelas, mapel, tp, sem);
}

/**
 * Kunci / buka kunci periode penilaian secara tunggal atau massal oleh ADMIN (Operator).
 */
function setKunciPeriodeAdmin_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const dikunci = (payload.dikunci === true || String(payload.dikunci || '').toUpperCase() === 'YA') ? 'YA' : 'TIDAK';
  const kelasTarget = payload.kelas ? normalizeKelas_(payload.kelas) : '';
  const mapelTarget = payload.mapel ? String(payload.mapel).trim() : '';

  const roster = getRosterRekonsiliasi_();
  const metaList = getMapelMeta_();
  const kelasList = kelasTarget ? [kelasTarget] : roster.kelasList;
  const mapelList = mapelTarget
    ? [mapelTarget]
    : metaList.map(m => m.mapel_db_gtk || m.nama_cetak_pts);

  let affected = 0;
  kelasList.forEach(kls => {
    mapelList.forEach(mpl => {
      savePeriodeSetting_({
        tahunPelajaran: tp,
        semester: sem,
        kelas: kls,
        mapel: mpl,
        dikunciAdmin: dikunci
      }, user);
      affected++;
    });
  });

  return { tahunPelajaran: tp, semester: sem, dikunciAdmin: dikunci === 'YA', totalUpdated: affected };
}

/* ==========================================================================
 * 2. MASTER TUJUAN PEMBELAJARAN (pn_master_tp) & MAP UUID E-RAPOR (pn_siswa_erapor_map)
 * ========================================================================== */

function getMasterTp_(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);
  const mapel = String(mapelRaw || '').trim();

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_master_tp');
  if (!sh || sh.getLastRow() < 2) return [];

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_master_tp.length).getDisplayValues();
  return rows
    .filter(r =>
      r[0] &&
      normalizeTahunPelajaran_(r[1]) === tp &&
      String(r[2] || '').trim().toUpperCase() === sem &&
      normalizeKelas_(r[3]) === kelas &&
      isSameMapel_(r[4], mapel)
    )
    .map(r => ({
      idTp: r[0],
      tahunPelajaran: r[1],
      semester: r[2],
      kelas: normalizeKelas_(r[3]),
      mapel: r[4],
      kodeTp: r[5],
      deskripsiTp: r[6],
      uuidTpRow4: r[7],
      kolomExcel: r[8],
      bobotPersen: Number(r[9] || 0),
      masukPts: String(r[10] || 'YA').trim().toUpperCase() === 'YA'
    }));
}

function saveMasterTpBatch_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(payload.kelas);
  const mapel = String(payload.mapel || '').trim();

  assertEditMapel_(user, kelas, mapel);
  assertPeriodeUnlocked_(tp, sem, kelas, mapel, user);

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_master_tp');
  const cols = PN_SCHEMAS.pn_master_tp.length;
  const lastRow = sh.getLastRow();

  const kept = [];
  if (lastRow >= 2) {
    const existing = sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
    existing.forEach(r => {
      const sameScope =
        normalizeTahunPelajaran_(r[1]) === tp &&
        String(r[2] || '').trim().toUpperCase() === sem &&
        normalizeKelas_(r[3]) === kelas &&
        isSameMapel_(r[4], mapel);
      if (!sameScope && r[0]) kept.push(r);
    });
  }

  const incoming = Array.isArray(payload.items) ? payload.items : [];
  incoming.forEach((it, idx) => {
    const deskripsi = String(it.deskripsiTp || '').trim();
    const kode = String(it.kodeTp || ('TP-' + (idx + 1))).trim();
    if (!deskripsi && !it.uuidTpRow4) return;
    const idTp = String(it.idTp || '').trim() || makeId_('TP');
    const masukPts = (it.masukPts === false || String(it.masukPts || '').toUpperCase() === 'TIDAK') ? 'TIDAK' : 'YA';
    kept.push([
      idTp,
      tp,
      sem,
      kelas,
      mapel,
      kode,
      deskripsi,
      String(it.uuidTpRow4 || '').trim(),
      String(it.kolomExcel || '').trim(),
      Number(it.bobotPersen || 0),
      masukPts
    ]);
  });

  if (lastRow >= 2) {
    sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (kept.length > 0) {
    sh.getRange(2, 1, kept.length, cols).setValues(kept);
  }
  return getMasterTp_(kelas, mapel, tp, sem);
}

function getEraporMap_(kelasRaw, mapelRaw) {
  const kelas = normalizeKelas_(kelasRaw);
  const mapelKey = normalizeMapelKey_(mapelRaw);
  const compKey = kelas + '|' + mapelKey;

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_siswa_erapor_map');
  if (!sh || sh.getLastRow() < 2) return [];

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_siswa_erapor_map.length).getDisplayValues();
  return rows
    .filter(r => String(r[0] || '').trim().toUpperCase() === compKey.toUpperCase())
    .map(r => ({
      kelasMapelKey: r[0],
      nisn: normalizeNisn_(r[1]) || r[1],
      uuidSiswaB: r[2],
      uuidAnggotaC: r[3],
      kodeD: r[4],
      barisExcel: Number(r[5] || 0)
    }));
}

function saveEraporMapBatch_(payload, user) {
  const kelas = normalizeKelas_(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  assertEditMapel_(user, kelas, mapel);

  const compKey = kelas + '|' + normalizeMapelKey_(mapel);
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_siswa_erapor_map');
  const cols = PN_SCHEMAS.pn_siswa_erapor_map.length;
  const lastRow = sh.getLastRow();

  const kept = [];
  if (lastRow >= 2) {
    const existing = sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
    existing.forEach(r => {
      if (String(r[0] || '').trim().toUpperCase() !== compKey.toUpperCase() && r[0]) {
        kept.push(r);
      }
    });
  }

  (payload.items || []).forEach(it => {
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!sKey) return;
    kept.push([
      compKey,
      sKey,
      String(it.uuidSiswaB || '').trim(),
      String(it.uuidAnggotaC || '').trim(),
      String(it.kodeD || '').trim(),
      Number(it.barisExcel || 0)
    ]);
  });

  if (lastRow >= 2) {
    sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (kept.length > 0) {
    sh.getRange(2, 1, kept.length, cols).setValues(kept);
  }
  return { saved: (payload.items || []).length, kelasMapelKey: compKey };
}

/* ==========================================================================
 * 3. ASESMEN FORMATIF (pn_formatif) — TERPISAH TOTAL DARI NILAI RAPOR
 * ========================================================================== */

function getFormatif_(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);
  const mapel = String(mapelRaw || '').trim();

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_formatif');
  if (!sh || sh.getLastRow() < 2) return [];

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_formatif.length).getDisplayValues();
  return rows
    .filter(r =>
      r[0] &&
      normalizeTahunPelajaran_(r[2]) === tp &&
      String(r[3] || '').trim().toUpperCase() === sem &&
      normalizeKelas_(r[4]) === kelas &&
      (!mapel || isSameMapel_(r[5], mapel))
    )
    .map(r => ({
      id: r[0],
      tanggal: parseTanggalID_(r[1]) || r[1],
      tahunPelajaran: r[2],
      semester: r[3],
      kelas: normalizeKelas_(r[4]),
      mapel: r[5],
      nisn: getStudentStorageKey_(r[6]),
      idTp: r[7],
      jenis: r[8], // FORMATIF_PROSES / ASESMEN_AWAL_FONDASI
      levelKktp: r[9],
      catatan: r[10],
      tindakLanjut: r[11],
      inputBy: r[12]
    }));
}

function saveFormatifBatch_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(payload.kelas);
  const mapel = String(payload.mapel || '').trim();

  assertEditMapel_(user, kelas, mapel);

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_formatif');
  const cols = PN_SCHEMAS.pn_formatif.length;
  const lastRow = sh.getLastRow();
  const actor = String(user.nip !== '-' ? user.nip : user.idGtk);

  const existing = lastRow >= 2
    ? sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues().filter(r => r[0])
    : [];
  const idxById = {};
  existing.forEach((r, i) => { idxById[String(r[0]).trim()] = i; });

  let upserted = 0;
  (payload.items || []).forEach(it => {
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!sKey) return;
    const id = String(it.id || '').trim() || makeId_('FMT');
    const tgl = parseTanggalID_(it.tanggal) || todayWib_();
    const rec = [
      id,
      tgl,
      tp,
      sem,
      kelas,
      mapel,
      sKey,
      String(it.idTp || '').trim(),
      String(it.jenis || 'FORMATIF_PROSES').trim().toUpperCase(),
      String(it.levelKktp || '').trim(),
      String(it.catatan || '').trim(),
      String(it.tindakLanjut || '').trim(),
      actor
    ];
    if (idxById[id] !== undefined) {
      existing[idxById[id]] = rec;
    } else {
      idxById[id] = existing.length;
      existing.push(rec);
    }
    upserted++;
  });

  if (lastRow >= 2) {
    sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (existing.length > 0) {
    sh.getRange(2, 1, existing.length, cols).setValues(existing);
  }
  return { upserted: upserted };
}

function deleteFormatif_(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new Error('ID asesmen formatif wajib diisi.');

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_formatif');
  const cols = PN_SCHEMAS.pn_formatif.length;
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
    if (kept.length > 0) sh.getRange(2, 1, kept.length, cols).setValues(kept);
  }
  return { deleted: deleted };
}

/* ==========================================================================
 * 4. SUMATIF HARIAN (pn_nilai_harian_header & pn_nilai_harian_detail)
 * ========================================================================== */

function parseNullableScore_(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().replace(',', '.');
  if (!s || s === '-') return null;
  const n = Number(s);
  if (!isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

function getNilaiHarianMapel_(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);
  const mapel = String(mapelRaw || '').trim();

  const ss = getSpreadsheet_();
  const shHead = ss.getSheetByName('pn_nilai_harian_header');
  const headers = [];
  const headerIds = new Set();

  if (shHead && shHead.getLastRow() >= 2) {
    const hRows = shHead.getRange(2, 1, shHead.getLastRow() - 1, PN_SCHEMAS.pn_nilai_harian_header.length).getDisplayValues();
    hRows.forEach(r => {
      if (!r[0]) return;
      if (normalizeTahunPelajaran_(r[1]) !== tp) return;
      if (String(r[2] || '').trim().toUpperCase() !== sem) return;
      if (normalizeKelas_(r[3]) !== kelas) return;
      if (!isSameMapel_(r[4], mapel)) return;

      headerIds.add(r[0]);
      headers.push({
        idPenilaian: r[0],
        tahunPelajaran: r[1],
        semester: r[2],
        kelas: kelas,
        mapel: r[4],
        idTp: r[5],
        namaKolom: r[6],
        teknik: r[7],
        tanggal: parseTanggalID_(r[8]) || r[8],
        bobot: Math.max(0, Number(r[9] !== '' ? r[9] : 1)),
        masukPts: String(r[10] || 'YA').trim().toUpperCase() === 'YA',
        createdBy: r[11]
      });
    });
  }

  const detailsByPenilaian = {};
  const shDet = ss.getSheetByName('pn_nilai_harian_detail');
  if (headerIds.size > 0 && shDet && shDet.getLastRow() >= 2) {
    const dRows = shDet.getRange(2, 1, shDet.getLastRow() - 1, PN_SCHEMAS.pn_nilai_harian_detail.length).getDisplayValues();
    dRows.forEach(r => {
      const idP = String(r[0] || '').trim();
      if (!headerIds.has(idP)) return;
      const sKey = getStudentStorageKey_(r[1]);
      if (!sKey) return;

      const awal = parseNullableScore_(r[2]);
      const rem = parseNullableScore_(r[3]);
      let dipakai = parseNullableScore_(r[4]);
      if (dipakai === null) {
        dipakai = rem !== null ? rem : awal;
      }

      if (!detailsByPenilaian[idP]) detailsByPenilaian[idP] = {};
      detailsByPenilaian[idP][sKey] = {
        nilaiAwal: awal,
        nilaiRemedial: rem,
        nilaiDipakai: dipakai,
        updatedAt: r[6] || ''
      };
    });
  }

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas: kelas,
    mapel: mapel,
    headers: headers,
    details: detailsByPenilaian
  };
}

function saveNilaiHarianHeader_(item, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(item.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(item.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(item.kelas);
  const mapel = String(item.mapel || '').trim();

  assertEditMapel_(user, kelas, mapel);
  assertPeriodeUnlocked_(tp, sem, kelas, mapel, user);

  const idPenilaian = String(item.idPenilaian || '').trim() || makeId_('NH');
  const namaKolom = String(item.namaKolom || '').trim();
  if (!namaKolom) throw new Error('Nama kolom penilaian harian wajib diisi.');

  const masukPts = (item.masukPts === false || String(item.masukPts || '').toUpperCase() === 'TIDAK') ? 'TIDAK' : 'YA';
  const rec = [
    idPenilaian,
    tp,
    sem,
    kelas,
    mapel,
    String(item.idTp || '').trim(),
    namaKolom,
    String(item.teknik || 'TES_TULIS').trim().toUpperCase(),
    parseTanggalID_(item.tanggal) || todayWib_(),
    Math.max(0.01, Number(item.bobot !== undefined && item.bobot !== '' ? item.bobot : 1)),
    masukPts,
    String(user.nip !== '-' ? user.nip : user.idGtk)
  ];

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_nilai_harian_header');
  const cols = PN_SCHEMAS.pn_nilai_harian_header.length;
  const lastRow = sh.getLastRow();

  if (lastRow >= 2) {
    const ids = sh.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === idPenilaian) {
        sh.getRange(i + 2, 1, 1, cols).setValues([rec]);
        return { idPenilaian: idPenilaian, status: 'updated' };
      }
    }
  }

  sh.appendRow(rec);
  return { idPenilaian: idPenilaian, status: 'created' };
}

function deleteNilaiHarianHeader_(idPenilaianRaw, user) {
  const idP = String(idPenilaianRaw || '').trim();
  if (!idP) throw new Error('idPenilaian wajib diisi.');

  const ss = getSpreadsheet_();
  const shHead = getWritablePnSheet_(ss, 'pn_nilai_harian_header');
  const colsHead = PN_SCHEMAS.pn_nilai_harian_header.length;
  const lastHead = shHead.getLastRow();
  if (lastHead < 2) return { deleted: 0 };

  const hRows = shHead.getRange(2, 1, lastHead - 1, colsHead).getDisplayValues();
  const keptHead = [];
  let deleted = 0;

  hRows.forEach(r => {
    if (String(r[0] || '').trim() === idP) {
      assertEditMapel_(user, r[3], r[4]);
      assertPeriodeUnlocked_(r[1], r[2], r[3], r[4], user);
      deleted++;
    } else if (r[0]) {
      keptHead.push(r);
    }
  });

  if (deleted === 0) return { deleted: 0 };

  shHead.getRange(2, 1, lastHead - 1, colsHead).clearContent();
  if (keptHead.length > 0) {
    shHead.getRange(2, 1, keptHead.length, colsHead).setValues(keptHead);
  }

  // Bersihkan detail nilai yang merujuk ke idPenilaian tersebut
  const shDet = getWritablePnSheet_(ss, 'pn_nilai_harian_detail');
  const colsDet = PN_SCHEMAS.pn_nilai_harian_detail.length;
  const lastDet = shDet.getLastRow();
  if (lastDet >= 2) {
    const dRows = shDet.getRange(2, 1, lastDet - 1, colsDet).getDisplayValues();
    const keptDet = dRows.filter(r => r[0] && String(r[0]).trim() !== idP);
    shDet.getRange(2, 1, lastDet - 1, colsDet).clearContent();
    if (keptDet.length > 0) {
      shDet.getRange(2, 1, keptDet.length, colsDet).setValues(keptDet);
    }
  }

  return { deleted: deleted, idPenilaian: idP };
}

function saveNilaiHarianDetailBatch_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(payload.kelas);
  const mapel = String(payload.mapel || '').trim();

  assertEditMapel_(user, kelas, mapel);
  assertPeriodeUnlocked_(tp, sem, kelas, mapel, user);

  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) return { updated: 0 };

  // Validasi bahwa seluruh idPenilaian memang milik kelas+mapel ini
  const validGrid = getNilaiHarianMapel_(kelas, mapel, tp, sem);
  const allowedIds = new Set(validGrid.headers.map(h => h.idPenilaian));

  const ss = getSpreadsheet_();
  const shDet = getWritablePnSheet_(ss, 'pn_nilai_harian_detail');
  const cols = PN_SCHEMAS.pn_nilai_harian_detail.length;
  const lastRow = shDet.getLastRow();
  const existing = lastRow >= 2
    ? shDet.getRange(2, 1, lastRow - 1, cols).getDisplayValues().filter(r => r[0])
    : [];

  const idxMap = {};
  existing.forEach((r, idx) => {
    idxMap[String(r[0]).trim() + '|' + getStudentStorageKey_(r[1])] = idx;
  });

  const actor = String(user.nip !== '-' ? user.nip : user.idGtk);
  const now = nowWib_();
  const toRemove = new Set();
  let updated = 0;

  items.forEach(it => {
    const idP = String(it.idPenilaian || '').trim();
    if (!allowedIds.has(idP)) {
      throw new Error('idPenilaian "' + idP + '" tidak terdaftar pada ' + kelas + ' - ' + mapel + '.');
    }
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!sKey) return;

    const awal = parseNullableScore_(it.nilaiAwal);
    const rem = parseNullableScore_(it.nilaiRemedial);
    const compKey = idP + '|' + sKey;

    if (awal === null && rem === null) {
      if (idxMap[compKey] !== undefined) {
        toRemove.add(idxMap[compKey]);
        updated++;
      }
      return;
    }

    const dipakai = (it.nilaiDipakai !== undefined && parseNullableScore_(it.nilaiDipakai) !== null)
      ? parseNullableScore_(it.nilaiDipakai)
      : (rem !== null ? rem : awal);

    const rec = [
      idP,
      sKey,
      awal !== null ? awal : '',
      rem !== null ? rem : '',
      dipakai !== null ? dipakai : '',
      actor,
      now
    ];

    if (idxMap[compKey] !== undefined) {
      toRemove.delete(idxMap[compKey]);
      existing[idxMap[compKey]] = rec;
    } else {
      idxMap[compKey] = existing.length;
      existing.push(rec);
    }
    updated++;
  });

  const finalRows = existing.filter((_, idx) => !toRemove.has(idx));
  if (lastRow >= 2) {
    shDet.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (finalRows.length > 0) {
    shDet.getRange(2, 1, finalRows.length, cols).setValues(finalRows);
  }
  return { updated: updated };
}

/* ==========================================================================
 * 5. UJIAN PERIODE (PTS / SAS), DUAL-MODE PTS & VALIDASI T/R E-RAPOR
 * ========================================================================== */

function getUjianPeriodeMap_(kelas, mapel, tp, sem) {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_ujian_periode');
  const map = {};
  if (!sh || sh.getLastRow() < 2) return map;

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_ujian_periode.length).getDisplayValues();
  rows.forEach(r => {
    if (normalizeTahunPelajaran_(r[0]) !== tp) return;
    if (String(r[1] || '').trim().toUpperCase() !== sem) return;
    if (normalizeKelas_(r[2]) !== kelas) return;
    if (!isSameMapel_(r[3], mapel)) return;

    const sKey = getStudentStorageKey_(r[4]);
    if (!sKey) return;
    let overrideTr = {};
    if (r[7]) {
      try { overrideTr = JSON.parse(r[7]); } catch (e) { overrideTr = {}; }
    }
    map[sKey] = {
      nilaiPts: parseNullableScore_(r[5]),
      nilaiSas: parseNullableScore_(r[6]),
      overrideTr: overrideTr || {},
      updatedBy: r[8] || '',
      updatedAt: r[9] || ''
    };
  });
  return map;
}

function saveUjianPeriodeBatch_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(payload.kelas);
  const mapel = String(payload.mapel || '').trim();

  assertEditMapel_(user, kelas, mapel);
  assertPeriodeUnlocked_(tp, sem, kelas, mapel, user);

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_ujian_periode');
  const cols = PN_SCHEMAS.pn_ujian_periode.length;
  const lastRow = sh.getLastRow();
  const existing = lastRow >= 2
    ? sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues().filter(r => r[0])
    : [];

  const idxMap = {};
  existing.forEach((r, idx) => {
    if (
      normalizeTahunPelajaran_(r[0]) === tp &&
      String(r[1] || '').trim().toUpperCase() === sem &&
      normalizeKelas_(r[2]) === kelas &&
      isSameMapel_(r[3], mapel)
    ) {
      idxMap[getStudentStorageKey_(r[4])] = idx;
    }
  });

  const actor = String(user.nip !== '-' ? user.nip : user.idGtk);
  const now = nowWib_();
  let upserted = 0;

  (payload.items || []).forEach(it => {
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!sKey) return;

    const prevIdx = idxMap[sKey];
    const prevRow = prevIdx !== undefined ? existing[prevIdx] : null;

    const pts = it.nilaiPts !== undefined
      ? parseNullableScore_(it.nilaiPts)
      : (prevRow ? parseNullableScore_(prevRow[5]) : null);

    const sas = it.nilaiSas !== undefined
      ? parseNullableScore_(it.nilaiSas)
      : (prevRow ? parseNullableScore_(prevRow[6]) : null);

    let trJson = prevRow ? String(prevRow[7] || '') : '';
    if (it.overrideTr !== undefined) {
      trJson = (typeof it.overrideTr === 'string')
        ? it.overrideTr
        : JSON.stringify(it.overrideTr || {});
    }

    const rec = [
      tp,
      sem,
      kelas,
      mapel,
      sKey,
      pts !== null ? pts : '',
      sas !== null ? sas : '',
      trJson,
      actor,
      now
    ];

    if (prevIdx !== undefined) {
      existing[prevIdx] = rec;
    } else {
      idxMap[sKey] = existing.length;
      existing.push(rec);
    }
    upserted++;
  });

  if (lastRow >= 2) {
    sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (existing.length > 0) {
    sh.getRange(2, 1, existing.length, cols).setValues(existing);
  }
  return { upserted: upserted };
}

/**
 * Validasi rumus kolom L asli e-Rapor Kemendikdasmen:
 * - Jika G === 100: jumlah R === 0 dan jumlah T >= 1 => "Valid"
 * - Jika G < 100:   jumlah R >= 1 dan jumlah T >= 1 => "Valid"
 */
function buildAutoTrErapor_(nilaiRaporInt, tpList, nilaiPerTpMap, overrideTrMap) {
  if (nilaiRaporInt === null || !tpList || tpList.length === 0) {
    return { trByTp: {}, jmlT: 0, jmlR: 0, statusValidasiL: '' };
  }

  const trByTp = {};
  const override = overrideTrMap || {};

  // Urutkan TP berdasarkan skor aktual siswa (tertinggi ke terendah)
  const scoredTps = tpList.map((tpObj, idx) => {
    const val = nilaiPerTpMap[tpObj.idTp];
    return {
      idTp: tpObj.idTp,
      idx: idx,
      score: (val !== undefined && val !== null) ? Number(val) : null
    };
  });

  if (nilaiRaporInt === 100) {
    // Aturan G=100: jumlah R wajib 0, minimal 1 TP berisi "T"
    const sortedDesc = scoredTps.slice().sort((a, b) =>
      ((b.score !== null ? b.score : -1) - (a.score !== null ? a.score : -1)) || (a.idx - b.idx)
    );
    if (sortedDesc.length > 0) {
      trByTp[sortedDesc[0].idTp] = 'T';
    }
  } else {
    // Aturan G<100: minimal 1 TP = "T" (tertinggi) dan minimal 1 TP = "R" (terendah)
    if (scoredTps.length >= 2) {
      const withScore = scoredTps.filter(x => x.score !== null);
      const pool = withScore.length >= 2 ? withScore : scoredTps;
      const sortedDesc = pool.slice().sort((a, b) =>
        ((b.score !== null ? b.score : 50) - (a.score !== null ? a.score : 50)) || (a.idx - b.idx)
      );
      const highest = sortedDesc[0];
      const lowest = sortedDesc[sortedDesc.length - 1];
      trByTp[highest.idTp] = 'T';
      if (lowest.idTp !== highest.idTp) {
        trByTp[lowest.idTp] = 'R';
      }
    }
  }

  // Terapkan override manual guru jika ada ("T", "R", atau "" untuk kosong)
  Object.keys(override).forEach(idTp => {
    const v = String(override[idTp] || '').trim().toUpperCase();
    if (v === 'T' || v === 'R') trByTp[idTp] = v;
    else if (v === '' || v === '-') delete trByTp[idTp];
  });

  let jmlT = 0;
  let jmlR = 0;
  tpList.forEach(tpObj => {
    if (trByTp[tpObj.idTp] === 'T') jmlT++;
    else if (trByTp[tpObj.idTp] === 'R') jmlR++;
  });

  // Evaluasi persis rumus Excel kolom L e-Rapor (J = jmlR, K = jmlT)
  let statusL = 'Tidak Valid';
  if (nilaiRaporInt === 100) {
    statusL = (jmlR > 0) ? 'Tidak Valid' : ((jmlR + jmlT) > 0 ? 'Valid' : 'Tidak Valid');
  } else {
    statusL = (jmlR === 0) ? 'Tidak Valid' : ((jmlR + jmlT) > 0 ? 'Valid' : 'Tidak Valid');
  }

  return {
    trByTp: trByTp,
    jmlT: jmlT,
    jmlR: jmlR,
    statusValidasiL: statusL
  };
}

/**
 * Menghitung Nilai Rapor PTS (Dual-Mode) & Nilai Akhir Semester (3 Opsi + e-Rapor T/R)
 * untuk 1 Kelas dan 1 Mata Pelajaran. Formatif TIDAK PERNAH ikut dihitung.
 */
function getRekapPenilaianKelasMapel_(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);
  const mapel = String(mapelRaw || '').trim();

  const rosterData = getRosterKelasFiltered_(kelas, 0, 0);
  const setting = getPeriodeSetting_(kelas, mapel, tp, sem);
  const masterTp = getMasterTp_(kelas, mapel, tp, sem);
  const harian = getNilaiHarianMapel_(kelas, mapel, tp, sem);
  const ujianMap = getUjianPeriodeMap_(kelas, mapel, tp, sem);
  const eraporMap = getEraporMap_(kelas, mapel);

  const metaObj = getMapelMeta_().find(m => isSameMapel_(m.mapel_db_gtk || m.nama_cetak_pts, mapel));
  const kktpMin = metaObj ? Number(metaObj.kktp_min || 70) : 70;

  const headersPts = harian.headers.filter(h => h.masukPts);
  const allHeaders = harian.headers;

  const hasilSiswa = rosterData.siswa.map(s => {
    const sKey = getStudentStorageKey_(s);
    const ujian = ujianMap[sKey] || { nilaiPts: null, nilaiSas: null, overrideTr: {} };

    // A. Rerata Sumatif Harian bertanda masuk_pts = YA (tertimbang bobot kolom)
    let sumPts = 0;
    let weightPts = 0;
    headersPts.forEach(h => {
      const cell = (harian.details[h.idPenilaian] || {})[sKey];
      if (cell && cell.nilaiDipakai !== null) {
        const w = h.bobot > 0 ? h.bobot : 1;
        sumPts += cell.nilaiDipakai * w;
        weightPts += w;
      }
    });
    const rerataHarianPts = weightPts > 0 ? (sumPts / weightPts) : null;

    // B. Dual-Mode Rumus Nilai Rapor PTS (pembulatan integer half-up)
    let nilaiRaporPts = null;
    if (setting.modePts === 'MODE_1_MURNI_PTS') {
      if (ujian.nilaiPts !== null) {
        nilaiRaporPts = roundHalfUp_(ujian.nilaiPts);
      }
    } else {
      // MODE_2_GABUNGAN: (bobot_harian * rerataHarianPts + bobot_pts * nilaiPts) / totalBobot
      const bH = setting.bobotHarianPts;
      const bU = setting.bobotUjianPts;
      if (bU === 0 && rerataHarianPts !== null) {
        nilaiRaporPts = roundHalfUp_(rerataHarianPts);
      } else if (bH === 0 && ujian.nilaiPts !== null) {
        nilaiRaporPts = roundHalfUp_(ujian.nilaiPts);
      } else if (rerataHarianPts !== null && ujian.nilaiPts !== null && (bH + bU) > 0) {
        nilaiRaporPts = roundHalfUp_(((bH * rerataHarianPts) + (bU * ujian.nilaiPts)) / (bH + bU));
      } else if (rerataHarianPts !== null && bH > 0 && ujian.nilaiPts === null) {
        // Preview sementara jika ujian PTS belum diinput
        nilaiRaporPts = null;
      }
    }

    // C. Skor per TP & Rerata Sumatif Semester
    const nilaiPerTp = {};
    masterTp.forEach(tpObj => {
      const colsTp = allHeaders.filter(h => h.idTp === tpObj.idTp);
      let sTp = 0;
      let wTp = 0;
      colsTp.forEach(h => {
        const cell = (harian.details[h.idPenilaian] || {})[sKey];
        if (cell && cell.nilaiDipakai !== null) {
          const w = h.bobot > 0 ? h.bobot : 1;
          sTp += cell.nilaiDipakai * w;
          wTp += w;
        }
      });
      nilaiPerTp[tpObj.idTp] = wTp > 0 ? (sTp / wTp) : null;
    });

    let sumAll = 0;
    let weightAll = 0;
    allHeaders.forEach(h => {
      const cell = (harian.details[h.idPenilaian] || {})[sKey];
      if (cell && cell.nilaiDipakai !== null) {
        const w = h.bobot > 0 ? h.bobot : 1;
        sumAll += cell.nilaiDipakai * w;
        weightAll += w;
      }
    });
    const rerataHarianSemester = weightAll > 0 ? (sumAll / weightAll) : null;

    // D. Nilai Akhir Semester (3 Opsi PPA 2025: RATA_RATA, BOBOT_TP, PERSEN_TUNTAS_TP)
    let baseSumatif = rerataHarianSemester;
    if (setting.metodeSas === 'BOBOT_TP' && masterTp.length > 0) {
      let sBobot = 0;
      let wBobot = 0;
      masterTp.forEach(tpObj => {
        const sc = nilaiPerTp[tpObj.idTp];
        if (sc !== null && sc !== undefined) {
          const bw = tpObj.bobotPersen > 0 ? tpObj.bobotPersen : 1;
          sBobot += sc * bw;
          wBobot += bw;
        }
      });
      if (wBobot > 0) baseSumatif = sBobot / wBobot;
    } else if (setting.metodeSas === 'PERSEN_TUNTAS_TP' && masterTp.length > 0) {
      const dinilai = masterTp.filter(tpObj => nilaiPerTp[tpObj.idTp] !== null);
      if (dinilai.length > 0) {
        const tuntas = dinilai.filter(tpObj => nilaiPerTp[tpObj.idTp] >= kktpMin).length;
        baseSumatif = (tuntas / dinilai.length) * 100;
      }
    }

    const nilaiAkhirRaw = weightedSemester_([baseSumatif, ujian.nilaiPts, ujian.nilaiSas], setting.bobotSas);

    // e-Rapor kolom G wajib bilangan bulat 1..100
    const nilaiAkhirErapor = nilaiAkhirRaw !== null
      ? Math.min(100, Math.max(1, roundHalfUp_(nilaiAkhirRaw)))
      : null;

    const trResult = buildAutoTrErapor_(nilaiAkhirErapor, masterTp, nilaiPerTp, ujian.overrideTr);

    return {
      kunci: s.kunci,
      nisn: s.nisn,
      nis: s.nis,
      nama: s.nama,
      jk: s.jk,
      statusRoster: s.statusRoster,
      adaDiDapodik: s.adaDiDapodik,
      badge: s.badge,
      rerataHarianPts: rerataHarianPts !== null ? Math.round(rerataHarianPts * 100) / 100 : null,
      nilaiUjianPts: ujian.nilaiPts,
      nilaiRaporPts: nilaiRaporPts,
      rerataHarianSemester: rerataHarianSemester !== null ? Math.round(rerataHarianSemester * 100) / 100 : null,
      rerataSemesterRaw: rerataHarianSemester,
      nilaiUjianSas: ujian.nilaiSas,
      nilaiAkhirSemester: nilaiAkhirErapor,
      nilaiPerTp: nilaiPerTp,
      trByTp: trResult.trByTp,
      jmlT: trResult.jmlT,
      jmlR: trResult.jmlR,
      statusValidasiErapor: trResult.statusValidasiL
    };
  });

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas: kelas,
    fase: rosterData.fase,
    mapel: mapel,
    kktpMin: kktpMin,
    setting: setting,
    masterTp: masterTp,
    harian: harian,
    eraporMap: eraporMap,
    peringatanNonDapodikCount: rosterData.statistik.belumDapodik,
    siswa: hasilSiswa
  };
}

/* ==========================================================================
 * 6. LEGER & CETAK RAPOR PTS A4 PORTRAIT (8 WAJIB + 2 MULOK + TOTAL NILAI)
 * ========================================================================== */

function getRaporPtsKelas_(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);
  const fase = getFaseByKelas_(kelas);

  const rosterData = getRosterKelasFiltered_(kelas, 0, 0);
  const refGtk = getReferensiGtk_();
  const metaAll = getMapelMeta_().slice().sort((a, b) => {
    const katA = String(a.kategori_pts || 'WAJIB').toUpperCase() === 'WAJIB' ? 1 : 2;
    const katB = String(b.kategori_pts || 'WAJIB').toUpperCase() === 'WAJIB' ? 1 : 2;
    if (katA !== katB) return katA - katB;
    return Number(a.urutan_pts || 99) - Number(b.urutan_pts || 99);
  });

  // Hitung nilai rapor PTS untuk tiap mapel di pn_mapel_meta
  const nilaiPtsByMapel = {};
  metaAll.forEach(m => {
    const namaMapel = m.mapel_db_gtk || m.nama_cetak_pts;
    const rekap = getRekapPenilaianKelasMapel_(kelas, namaMapel, tp, sem);
    const perSiswa = {};
    rekap.siswa.forEach(st => {
      perSiswa[getStudentStorageKey_(st)] = st.nilaiRaporPts;
    });
    nilaiPtsByMapel[m.id_mapel] = perSiswa;
  });

  // Ambil rekap ketidakhadiran (pn_ekskul_wali override manual jika diisi, fallback akumulasi pn_absen_rekap)
  const ss = getSpreadsheet_();
  const absenSemMap = {};
  const shRekapAbs = ss.getSheetByName('pn_absen_rekap');
  if (shRekapAbs && shRekapAbs.getLastRow() >= 2) {
    const rows = shRekapAbs.getRange(2, 1, shRekapAbs.getLastRow() - 1, PN_SCHEMAS.pn_absen_rekap.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[0]) !== tp) return;
      if (String(r[1] || '').trim().toUpperCase() !== sem) return;
      if (normalizeKelas_(r[3]) !== kelas) return;
      const sKey = getStudentStorageKey_(r[4]);
      if (!absenSemMap[sKey]) absenSemMap[sKey] = { sakit: 0, izin: 0, alpa: 0, catatanWali: '' };
      absenSemMap[sKey].sakit += (parseInt(r[5] || 0, 10) || 0);
      absenSemMap[sKey].izin += (parseInt(r[6] || 0, 10) || 0);
      absenSemMap[sKey].alpa += (parseInt(r[7] || 0, 10) || 0);
    });
  }

  const shWali = ss.getSheetByName('pn_ekskul_wali');
  if (shWali && shWali.getLastRow() >= 2) {
    const rows = shWali.getRange(2, 1, shWali.getLastRow() - 1, PN_SCHEMAS.pn_ekskul_wali.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[0]) !== tp) return;
      if (String(r[1] || '').trim().toUpperCase() !== sem) return;
      if (normalizeKelas_(r[2]) !== kelas) return;
      const sKey = getStudentStorageKey_(r[3]);
      if (!absenSemMap[sKey]) absenSemMap[sKey] = { sakit: 0, izin: 0, alpa: 0, catatanWali: '' };
      if (r[5] !== '') absenSemMap[sKey].sakit = parseInt(r[5], 10) || 0;
      if (r[6] !== '') absenSemMap[sKey].izin = parseInt(r[6], 10) || 0;
      if (r[7] !== '') absenSemMap[sKey].alpa = parseInt(r[7], 10) || 0;
      absenSemMap[sKey].catatanWali = String(r[8] || '').trim();
    });
  }

  const siswaRapor = rosterData.siswa.map(s => {
    const sKey = getStudentStorageKey_(s);
    let totalNilai = 0;
    let mapelTerisi = 0;
    const nilaiMapel = {};

    metaAll.forEach(m => {
      const val = (nilaiPtsByMapel[m.id_mapel] || {})[sKey];
      nilaiMapel[m.id_mapel] = (val !== undefined ? val : null);
      if (val !== null && val !== undefined) {
        totalNilai += val;
        mapelTerisi++;
      }
    });

    const abs = absenSemMap[sKey] || { sakit: 0, izin: 0, alpa: 0, catatanWali: '' };

    return {
      kunci: s.kunci,
      nisn: s.nisn,
      nis: s.nis,
      nama: s.nama,
      jk: s.jk,
      statusRoster: s.statusRoster,
      badge: s.badge,
      nilaiMapel: nilaiMapel,
      totalNilai: mapelTerisi > 0 ? totalNilai : null,
      rataRata: mapelTerisi > 0 ? Math.round((totalNilai / mapelTerisi) * 100) / 100 : null,
      mapelTerisi: mapelTerisi,
      ketidakhadiran: {
        sakit: abs.sakit,
        izin: abs.izin,
        alpa: abs.alpa
      },
      catatanWali: abs.catatanWali
    };
  });

  return {
    sekolah: {
      nama: cfg.nama_sekolah || 'SDN 15 BUNGA PASANG',
      alamat: cfg.alamat_sekolah || 'JL. BUNGA PASANG I',
      npsn: cfg.npsn || '10302160'
    },
    tahunPelajaran: tp,
    semester: sem,
    kelas: kelas,
    fase: fase,
    opsiRaporFaseA: cfg.opsi_rapor_fase_a || 'DENGAN_ANGKA',
    tempatTanggalPts: cfg.tempat_tanggal_pts || 'Bunga Pasang, 10 Oktober 2026',
    waliKelas: refGtk.waliKelas[kelas] || { nama: '.........................', nip: '-' },
    kepsek: refGtk.kepsek || { nama: '.........................', nip: '-', jabatan: 'Plt. Kepala Sekolah' },
    mapelWajib: metaAll.filter(m => String(m.kategori_pts || 'WAJIB').toUpperCase() === 'WAJIB'),
    mapelMulok: metaAll.filter(m => String(m.kategori_pts || '').toUpperCase() === 'MULOK'),
    siswa: siswaRapor
  };
}

/**
 * Matriks Progres Setor Nilai (Kelas x Mapel) untuk Dashboard Kepsek / Operator / Guru.
 */
function getProgresSetorNilai_(tahunPelajaranRaw, semesterRaw, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();

  const roster = getRosterRekonsiliasi_();
  const metaList = getMapelMeta_();
  const kelasList = roster.kelasList.filter(kls => canViewKelas_(user, kls));

  // Hitung siswa aktif per kelas sekali jalan
  const activeCountByKelas = {};
  const activeKeysByKelas = {};
  kelasList.forEach(kls => {
    const active = roster.siswa.filter(s => s.kelas === kls && s.statusRoster !== 'PINDAH_KELUAR');
    activeCountByKelas[kls] = active.length;
    activeKeysByKelas[kls] = new Set(active.map(getStudentStorageKey_));
  });

  // Baca tabel pn_ujian_periode & pn_periode_setting dalam 1x baca sheet (hemat kuota GAS!)
  const ss = getSpreadsheet_();
  const lockMap = {};
  const shSet = ss.getSheetByName('pn_periode_setting');
  if (shSet && shSet.getLastRow() >= 2) {
    const rows = shSet.getRange(2, 1, shSet.getLastRow() - 1, PN_SCHEMAS.pn_periode_setting.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[0]) !== tp || String(r[1]).trim().toUpperCase() !== sem) return;
      lockMap[normalizeKelas_(r[2]) + '|' + normalizeMapelKey_(r[3])] = {
        modePts: r[4] || 'MODE_2_GABUNGAN',
        dikunciAdmin: String(r[8] || '').toUpperCase() === 'YA'
      };
    });
  }

  const ptsFilledCount = {};
  const sasFilledCount = {};
  const shUj = ss.getSheetByName('pn_ujian_periode');
  if (shUj && shUj.getLastRow() >= 2) {
    const rows = shUj.getRange(2, 1, shUj.getLastRow() - 1, PN_SCHEMAS.pn_ujian_periode.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[0]) !== tp || String(r[1]).trim().toUpperCase() !== sem) return;
      const kls = normalizeKelas_(r[2]);
      const setKeys = activeKeysByKelas[kls];
      if (!setKeys) return;
      const sKey = getStudentStorageKey_(r[4]);
      if (!setKeys.has(sKey)) return;

      const meta = metaList.find(m => isSameMapel_(m.mapel_db_gtk || m.nama_cetak_pts, r[3]));
      const idM = meta ? meta.id_mapel : normalizeMapelKey_(r[3]);
      const comp = kls + '|' + idM;

      if (parseNullableScore_(r[5]) !== null) {
        ptsFilledCount[comp] = (ptsFilledCount[comp] || 0) + 1;
      }
      if (parseNullableScore_(r[6]) !== null) {
        sasFilledCount[comp] = (sasFilledCount[comp] || 0) + 1;
      }
    });
  }

  const harianColCount = {};
  const shNh = ss.getSheetByName('pn_nilai_harian_header');
  if (shNh && shNh.getLastRow() >= 2) {
    const rows = shNh.getRange(2, 1, shNh.getLastRow() - 1, PN_SCHEMAS.pn_nilai_harian_header.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[1]) !== tp || String(r[2]).trim().toUpperCase() !== sem) return;
      const kls = normalizeKelas_(r[3]);
      if (!activeKeysByKelas[kls]) return;
      const meta = metaList.find(m => isSameMapel_(m.mapel_db_gtk || m.nama_cetak_pts, r[4]));
      const idM = meta ? meta.id_mapel : normalizeMapelKey_(r[4]);
      const comp = kls + '|' + idM;
      harianColCount[comp] = (harianColCount[comp] || 0) + 1;
    });
  }

  const matrix = kelasList.map(kls => {
    const totalSiswa = activeCountByKelas[kls] || 0;
    const perMapel = metaList.map(m => {
      const comp = kls + '|' + m.id_mapel;
      const lockInfo = lockMap[kls + '|' + normalizeMapelKey_(m.mapel_db_gtk)] || {};
      const jmlPts = ptsFilledCount[comp] || 0;
      const jmlSas = sasFilledCount[comp] || 0;
      const jmlKolomHarian = harianColCount[comp] || 0;

      return {
        idMapel: m.id_mapel,
        namaMapel: m.nama_cetak_pts,
        kategori: m.kategori_pts,
        totalSiswa: totalSiswa,
        kolomHarian: jmlKolomHarian,
        ptsTerisi: jmlPts,
        persenPts: totalSiswa > 0 ? Math.round((jmlPts / totalSiswa) * 100) : 0,
        sasTerisi: jmlSas,
        persenSas: totalSiswa > 0 ? Math.round((jmlSas / totalSiswa) * 100) : 0,
        dikunciAdmin: Boolean(lockInfo.dikunciAdmin)
      };
    });

    return {
      kelas: kls,
      totalSiswa: totalSiswa,
      mapel: perMapel
    };
  });

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelasList: kelasList,
    mapelMeta: metaList,
    matrix: matrix
  };
}
