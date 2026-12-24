/**
 * 07_Pelengkap_Administrasi.gs
 * Modul Pelengkap Rapor & Administrasi Kelas/Pembelajaran:
 * - Kokurikuler 8 Dimensi Profil Lulusan (pn_kokurikuler)
 * - Ekstrakurikuler skor 1-4 + generator deskripsi otomatis & Catatan Wali Kelas (pn_ekskul_wali)
 * - Portofolio Karya Siswa + upload opsional ke Google Drive (pn_portofolio)
 * - Rak Administrasi Guru: Prota, Promes, Modul Ajar Pembelajaran Mendalam
 *   (Memahami, Mengaplikasi, Merefleksi), Remedial/Pengayaan, Refleksi (pn_rpp_prota_promes)
 * - Jadwal Pelajaran & Jadwal Piket 6 Hari (pn_jadwal_piket)
 * - Inventaris Ruang Kelas (pn_inventaris_kelas)
 */

const DIMENSI_PROFIL_LULUSAN_ = Object.freeze([
  'Keimanan dan Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi'
]);

/* ==========================================================================
 * 1. KOKURIKULER — 8 DIMENSI PROFIL LULUSAN (pn_kokurikuler)
 * ========================================================================== */

function generateDeskripsiKokurikuler_(namaSiswa, dimensiKuat, dimensiPenguatan) {
  const nama = String(namaSiswa || 'Peserta didik').trim();
  const kuat = String(dimensiKuat || '').trim();
  const penguatan = String(dimensiPenguatan || '').trim();
  if (!kuat && !penguatan) return '';
  if (kuat && penguatan) {
    return 'Dalam kegiatan kokurikuler, ' + nama + ' menunjukkan perkembangan sangat baik pada dimensi ' +
      kuat + ', serta perlu penguatan berkelanjutan pada dimensi ' + penguatan + '.';
  }
  if (kuat) {
    return 'Dalam kegiatan kokurikuler, ' + nama + ' menunjukkan perkembangan sangat baik dan konsisten pada dimensi ' + kuat + '.';
  }
  return 'Dalam kegiatan kokurikuler, ' + nama + ' terus dibimbing untuk memperkuat dimensi ' + penguatan + '.';
}

function getKokurikuler_(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_kokurikuler');
  const dataMap = {};

  if (sh && sh.getLastRow() >= 2) {
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_kokurikuler.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[0]) !== tp) return;
      if (String(r[1] || '').trim().toUpperCase() !== sem) return;
      if (normalizeKelas_(r[2]) !== kelas) return;
      const sKey = getStudentStorageKey_(r[3]);
      if (!sKey) return;
      dataMap[sKey] = {
        dimensiKuat: r[4],
        dimensiPenguatan: r[5],
        deskripsiFinal: r[6],
        updatedAt: r[7] || ''
      };
    });
  }

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas: kelas,
    daftarDimensi: DIMENSI_PROFIL_LULUSAN_,
    items: dataMap
  };
}

function saveKokurikulerBatch_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = assertWaliOrAdmin_(user, payload.kelas);

  const rosterData = getRosterKelasFiltered_(kelas, 0, 0);
  const namaByKey = {};
  rosterData.siswa.forEach(s => { namaByKey[getStudentStorageKey_(s)] = s.nama; });

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_kokurikuler');
  const cols = PN_SCHEMAS.pn_kokurikuler.length;
  const lastRow = sh.getLastRow();
  const existing = lastRow >= 2
    ? sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues().filter(r => r[0])
    : [];

  const idxMap = {};
  existing.forEach((r, idx) => {
    if (
      normalizeTahunPelajaran_(r[0]) === tp &&
      String(r[1] || '').trim().toUpperCase() === sem &&
      normalizeKelas_(r[2]) === kelas
    ) {
      idxMap[getStudentStorageKey_(r[3])] = idx;
    }
  });

  const now = nowWib_();
  let saved = 0;

  (payload.items || []).forEach(it => {
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!sKey) return;
    const kuat = String(it.dimensiKuat || '').trim();
    const penguatan = String(it.dimensiPenguatan || '').trim();
    let deskripsi = String(it.deskripsiFinal || '').trim();
    if (!deskripsi && (kuat || penguatan)) {
      deskripsi = generateDeskripsiKokurikuler_(namaByKey[sKey] || it.nama, kuat, penguatan);
    }

    const rec = [tp, sem, kelas, sKey, kuat, penguatan, deskripsi, now];
    if (idxMap[sKey] !== undefined) {
      existing[idxMap[sKey]] = rec;
    } else {
      idxMap[sKey] = existing.length;
      existing.push(rec);
    }
    saved++;
  });

  if (lastRow >= 2) sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  if (existing.length > 0) sh.getRange(2, 1, existing.length, cols).setValues(existing);
  return { saved: saved };
}

/* ==========================================================================
 * 2. EKSTRAKURIKULER (SKOR 1-4 + AUTO DESKRIPSI) & CATATAN WALI (pn_ekskul_wali)
 * ========================================================================== */

function generateDeskripsiEkskul_(namaEkskul, skor) {
  const eks = String(namaEkskul || 'Ekstrakurikuler').trim();
  const n = Number(skor || 0);
  const mapPredikat = {
    4: { predikat: 'Sangat Baik', teks: 'Sangat aktif, disiplin, dan mampu menjadi teladan dalam kegiatan ' + eks + '.' },
    3: { predikat: 'Baik', teks: 'Aktif mengikuti dan menguasai keterampilan dasar dengan baik dalam kegiatan ' + eks + '.' },
    2: { predikat: 'Cukup', teks: 'Cukup aktif mengikuti kegiatan ' + eks + ', namun masih perlu meningkatkan konsistensi latihan.' },
    1: { predikat: 'Perlu Bimbingan', teks: 'Perlu motivasi dan bimbingan lebih lanjut agar aktif berpartisipasi dalam kegiatan ' + eks + '.' }
  };
  return mapPredikat[n] || { predikat: '-', teks: '' };
}

function getEkskulWali_(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_ekskul_wali');
  const items = {};

  if (sh && sh.getLastRow() >= 2) {
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_ekskul_wali.length).getDisplayValues();
    rows.forEach(r => {
      if (normalizeTahunPelajaran_(r[0]) !== tp) return;
      if (String(r[1] || '').trim().toUpperCase() !== sem) return;
      if (normalizeKelas_(r[2]) !== kelas) return;
      const sKey = getStudentStorageKey_(r[3]);
      if (!sKey) return;

      let ekskulList = [];
      if (r[4]) {
        try { ekskulList = JSON.parse(r[4]); } catch (e) { ekskulList = []; }
      }
      items[sKey] = {
        ekskul: Array.isArray(ekskulList) ? ekskulList : [],
        sakitManual: r[5] !== '' ? Number(r[5]) : null,
        izinManual: r[6] !== '' ? Number(r[6]) : null,
        alpaManual: r[7] !== '' ? Number(r[7]) : null,
        catatanWali: r[8] || '',
        updatedAt: r[9] || ''
      };
    });
  }

  return { tahunPelajaran: tp, semester: sem, kelas: kelas, items: items };
}

function saveEkskulWaliBatch_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = assertWaliOrAdmin_(user, payload.kelas);

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_ekskul_wali');
  const cols = PN_SCHEMAS.pn_ekskul_wali.length;
  const lastRow = sh.getLastRow();
  const existing = lastRow >= 2
    ? sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues().filter(r => r[0])
    : [];

  const idxMap = {};
  existing.forEach((r, idx) => {
    if (
      normalizeTahunPelajaran_(r[0]) === tp &&
      String(r[1] || '').trim().toUpperCase() === sem &&
      normalizeKelas_(r[2]) === kelas
    ) {
      idxMap[getStudentStorageKey_(r[3])] = idx;
    }
  });

  const now = nowWib_();
  let saved = 0;

  (payload.items || []).forEach(it => {
    const sKey = getStudentStorageKey_(it.nisn || it.kunci);
    if (!sKey) return;

    const rawEkskul = Array.isArray(it.ekskul) ? it.ekskul : [];
    const normalizedEkskul = rawEkskul
      .filter(e => e && String(e.nama || '').trim())
      .map(e => {
        const skor = Math.min(4, Math.max(1, parseInt(e.skor || 3, 10) || 3));
        const gen = generateDeskripsiEkskul_(e.nama, skor);
        return {
          nama: String(e.nama).trim(),
          skor: skor,
          predikat: gen.predikat,
          deskripsi: String(e.deskripsi || '').trim() || gen.teks
        };
      });

    const sMan = (it.sakitManual !== undefined && it.sakitManual !== null && it.sakitManual !== '')
      ? Math.max(0, parseInt(it.sakitManual, 10) || 0) : '';
    const iMan = (it.izinManual !== undefined && it.izinManual !== null && it.izinManual !== '')
      ? Math.max(0, parseInt(it.izinManual, 10) || 0) : '';
    const aMan = (it.alpaManual !== undefined && it.alpaManual !== null && it.alpaManual !== '')
      ? Math.max(0, parseInt(it.alpaManual, 10) || 0) : '';

    const rec = [
      tp,
      sem,
      kelas,
      sKey,
      JSON.stringify(normalizedEkskul),
      sMan,
      iMan,
      aMan,
      String(it.catatanWali || '').trim(),
      now
    ];

    if (idxMap[sKey] !== undefined) {
      existing[idxMap[sKey]] = rec;
    } else {
      idxMap[sKey] = existing.length;
      existing.push(rec);
    }
    saved++;
  });

  if (lastRow >= 2) sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  if (existing.length > 0) sh.getRange(2, 1, existing.length, cols).setValues(existing);
  return { saved: saved };
}

/* ==========================================================================
 * 3. PORTOFOLIO KARYA SISWA + UPLOAD GOOGLE DRIVE (pn_portofolio)
 * ========================================================================== */

function uploadPortofolioFileToDrive_(base64Data, fileName, mimeType) {
  const cfg = getConfig_();
  let folder = null;
  const folderId = String(cfg.drive_folder_portofolio_id || '').trim();

  if (folderId) {
    folder = DriveApp.getFolderById(folderId);
  } else {
    const iter = DriveApp.getFoldersByName('Portofolio_SDN15_Bunga_Pasang');
    folder = iter.hasNext() ? iter.next() : DriveApp.createFolder('Portofolio_SDN15_Bunga_Pasang');
  }

  const cleanBase64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
  const bytes = Utilities.base64Decode(cleanBase64);
  const blob = Utilities.newBlob(
    bytes,
    mimeType || 'application/octet-stream',
    fileName || ('karya_' + Date.now())
  );
  const file = folder.createFile(blob);
  return { fileId: file.getId(), url: file.getUrl() };
}

function getPortofolio_(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(kelasRaw);
  const mapel = mapelRaw ? String(mapelRaw).trim() : '';

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_portofolio');
  if (!sh || sh.getLastRow() < 2) return [];

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_portofolio.length).getDisplayValues();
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
      judulKarya: r[7],
      fileIdDrive: r[8],
      refleksiGuru: r[9]
    }));
}

function savePortofolio_(item, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(item.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(item.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(item.kelas);
  const mapel = String(item.mapel || '').trim();

  if (mapel) {
    assertEditMapel_(user, kelas, mapel);
  } else {
    assertWaliOrAdmin_(user, kelas);
  }

  let fileIdDrive = String(item.fileIdDrive || '').trim();
  if (item.base64Data) {
    const uploaded = uploadPortofolioFileToDrive_(item.base64Data, item.fileName, item.mimeType);
    fileIdDrive = uploaded.fileId;
  }

  const id = String(item.id || '').trim() || makeId_('PRT');
  const rec = [
    id,
    parseTanggalID_(item.tanggal) || todayWib_(),
    tp,
    sem,
    kelas,
    mapel,
    getStudentStorageKey_(item.nisn || item.kunci),
    String(item.judulKarya || '').trim(),
    fileIdDrive,
    String(item.refleksiGuru || '').trim()
  ];

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_portofolio');
  const cols = PN_SCHEMAS.pn_portofolio.length;
  const lastRow = sh.getLastRow();

  if (lastRow >= 2) {
    const ids = sh.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === id) {
        sh.getRange(i + 2, 1, 1, cols).setValues([rec]);
        return { id: id, fileIdDrive: fileIdDrive, status: 'updated' };
      }
    }
  }

  sh.appendRow(rec);
  return { id: id, fileIdDrive: fileIdDrive, status: 'created' };
}

function deletePortofolio_(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new Error('ID portofolio wajib diisi.');

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_portofolio');
  const cols = PN_SCHEMAS.pn_portofolio.length;
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return { deleted: 0 };

  const rows = sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
  const kept = [];
  let deleted = 0;

  rows.forEach(r => {
    if (String(r[0] || '').trim() === id) {
      if (r[5]) assertEditMapel_(user, r[4], r[5]);
      else assertWaliOrAdmin_(user, r[4]);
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
 * 4. RAK ADMINISTRASI PEMBELAJARAN (pn_rpp_prota_promes)
 *    jenis_dok: PROTA | PROMES | MODUL_AJAR | REMEDIAL_PENGAYAAN | REFLEKSI
 * ========================================================================== */

function getDokumenPembelajaran_(filters, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_((filters && filters.tahunPelajaran) || cfg.tahun_pelajaran || '2026/2027');
  const sem = filters && filters.semester ? String(filters.semester).trim().toUpperCase() : '';
  const jenis = filters && filters.jenisDok ? String(filters.jenisDok).trim().toUpperCase() : '';
  const kelas = filters && filters.kelas ? normalizeKelas_(filters.kelas) : '';
  const mapel = filters && filters.mapel ? String(filters.mapel).trim() : '';

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_rpp_prota_promes');
  if (!sh || sh.getLastRow() < 2) return [];

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_rpp_prota_promes.length).getDisplayValues();
  return rows
    .filter(r => {
      if (!r[0]) return false;
      if (tp && normalizeTahunPelajaran_(r[2]) !== tp) return false;
      if (sem && String(r[3] || '').trim().toUpperCase() !== sem) return false;
      if (jenis && String(r[1] || '').trim().toUpperCase() !== jenis) return false;
      const klsRow = normalizeKelas_(r[4]);
      if (kelas && klsRow !== kelas) return false;
      if (!canViewKelas_(user, klsRow)) return false;
      if (mapel && !isSameMapel_(r[5], mapel)) return false;
      return true;
    })
    .map(r => {
      let payloadObj = {};
      if (r[8]) {
        try { payloadObj = JSON.parse(r[8]); } catch (e) { payloadObj = { raw: r[8] }; }
      }
      return {
        id: r[0],
        jenisDok: r[1],
        tahunPelajaran: r[2],
        semester: r[3],
        kelas: normalizeKelas_(r[4]),
        mapel: r[5],
        nipGuru: r[6],
        judul: r[7],
        payload: payloadObj,
        updatedAt: r[9]
      };
    });
}

function saveDokumenPembelajaran_(item, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(item.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(item.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas_(item.kelas);
  const mapel = String(item.mapel || '').trim();
  const jenisDok = String(item.jenisDok || 'MODUL_AJAR').trim().toUpperCase();

  assertEditMapel_(user, kelas, mapel);

  const id = String(item.id || '').trim() || makeId_('DOK');
  const payloadStr = typeof item.payload === 'string'
    ? item.payload
    : JSON.stringify(item.payload || {});

  const rec = [
    id,
    jenisDok,
    tp,
    sem,
    kelas,
    mapel,
    String(item.nipGuru || (user.nip !== '-' ? user.nip : user.idGtk)),
    String(item.judul || jenisDok).trim(),
    payloadStr,
    nowWib_()
  ];

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_rpp_prota_promes');
  const cols = PN_SCHEMAS.pn_rpp_prota_promes.length;
  const lastRow = sh.getLastRow();

  if (lastRow >= 2) {
    const ids = sh.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === id) {
        sh.getRange(i + 2, 1, 1, cols).setValues([rec]);
        return { id: id, status: 'updated' };
      }
    }
  }

  sh.appendRow(rec);
  return { id: id, status: 'created' };
}

function deleteDokumenPembelajaran_(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new Error('ID dokumen wajib diisi.');

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_rpp_prota_promes');
  const cols = PN_SCHEMAS.pn_rpp_prota_promes.length;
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
 * 5. JADWAL PELAJARAN & JADWAL PIKET 6 HARI (pn_jadwal_piket)
 * ========================================================================== */

function getJadwalPiket_(kelasRaw, tahunPelajaranRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const kelas = normalizeKelas_(kelasRaw);

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_jadwal_piket');
  const out = { JADWAL_PELAJARAN: null, JADWAL_PIKET: null };
  if (!sh || sh.getLastRow() < 2) return out;

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_jadwal_piket.length).getDisplayValues();
  rows.forEach(r => {
    if (normalizeTahunPelajaran_(r[0]) !== tp) return;
    if (normalizeKelas_(r[1]) !== kelas) return;
    const jenis = String(r[2] || '').trim().toUpperCase();
    let parsed = null;
    try { parsed = JSON.parse(r[3] || '{}'); } catch (e) { parsed = {}; }
    out[jenis] = { jenis: jenis, payload: parsed, updatedAt: r[4] || '' };
  });

  return out;
}

function saveJadwalPiket_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const kelas = assertWaliOrAdmin_(user, payload.kelas);
  const jenis = String(payload.jenis || 'JADWAL_PELAJARAN').trim().toUpperCase();
  const jsonStr = typeof payload.payload === 'string'
    ? payload.payload
    : JSON.stringify(payload.payload || {});
  const rec = [tp, kelas, jenis, jsonStr, nowWib_()];

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_jadwal_piket');
  const cols = PN_SCHEMAS.pn_jadwal_piket.length;
  const lastRow = sh.getLastRow();

  if (lastRow >= 2) {
    const rows = sh.getRange(2, 1, lastRow - 1, 3).getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      if (
        normalizeTahunPelajaran_(rows[i][0]) === tp &&
        normalizeKelas_(rows[i][1]) === kelas &&
        String(rows[i][2] || '').trim().toUpperCase() === jenis
      ) {
        sh.getRange(i + 2, 1, 1, cols).setValues([rec]);
        return { kelas: kelas, jenis: jenis, status: 'updated' };
      }
    }
  }

  sh.appendRow(rec);
  return { kelas: kelas, jenis: jenis, status: 'created' };
}

/* ==========================================================================
 * 6. INVENTARIS RUANG KELAS (pn_inventaris_kelas)
 * ========================================================================== */

function getInventarisKelas_(kelasRaw, tahunPelajaranRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const kelas = normalizeKelas_(kelasRaw);

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_inventaris_kelas');
  if (!sh || sh.getLastRow() < 2) return [];

  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_inventaris_kelas.length).getDisplayValues();
  return rows
    .filter(r => r[0] && normalizeTahunPelajaran_(r[1]) === tp && normalizeKelas_(r[2]) === kelas)
    .map(r => ({
      id: r[0],
      tahunPelajaran: r[1],
      kelas: normalizeKelas_(r[2]),
      namaBarang: r[3],
      jumlah: Number(r[4] || 0),
      kondisiBaik: Number(r[5] || 0),
      kondisiRusakRingan: Number(r[6] || 0),
      kondisiRusakBerat: Number(r[7] || 0),
      keterangan: r[8] || ''
    }));
}

function saveInventarisBatch_(payload, user) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const kelas = assertWaliOrAdmin_(user, payload.kelas);

  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_inventaris_kelas');
  const cols = PN_SCHEMAS.pn_inventaris_kelas.length;
  const lastRow = sh.getLastRow();

  const kept = [];
  if (lastRow >= 2) {
    const existing = sh.getRange(2, 1, lastRow - 1, cols).getDisplayValues();
    existing.forEach(r => {
      if (!(normalizeTahunPelajaran_(r[1]) === tp && normalizeKelas_(r[2]) === kelas) && r[0]) {
        kept.push(r);
      }
    });
  }

  let saved = 0;
  (payload.items || []).forEach(it => {
    const nama = String(it.namaBarang || '').trim();
    if (!nama) return;
    const baik = Math.max(0, parseInt(it.kondisiBaik || 0, 10) || 0);
    const ringan = Math.max(0, parseInt(it.kondisiRusakRingan || 0, 10) || 0);
    const berat = Math.max(0, parseInt(it.kondisiRusakBerat || 0, 10) || 0);
    const jml = it.jumlah !== undefined && it.jumlah !== ''
      ? Math.max(0, parseInt(it.jumlah, 10) || 0)
      : (baik + ringan + berat);

    kept.push([
      String(it.id || '').trim() || makeId_('INV'),
      tp,
      kelas,
      nama,
      jml,
      baik,
      ringan,
      berat,
      String(it.keterangan || '').trim()
    ]);
    saved++;
  });

  if (lastRow >= 2) sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  if (kept.length > 0) sh.getRange(2, 1, kept.length, cols).setValues(kept);
  return { saved: saved };
}
