import {
  ApiError,
  dbDelete,
  dbSelect,
  dbSelectOne,
  dbUpdate,
  dbUpsert,
  eq,
  inList
} from './db.js';
import {
  getFaseByKelas,
  getStudentStorageKey,
  isMapelApplicableForKelas,
  isSameMapel,
  makeId,
  normalizeKelas,
  normalizeMapelKey,
  normalizeNisn,
  normalizeTahunPelajaran,
  parseTanggalID,
  resolveMapelKey,
  roundHalfUp,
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
  assertViewKelas,
  canViewKelas
} from './authKalender.js';

// Referensi assertViewKelas agar konsisten dengan kontrak ekspor/impor modul hybrid
void assertViewKelas;

/* ==========================================================================
 * HELPER INTERNAL
 * ========================================================================== */

function studentKey(s) {
  if (s && typeof s === 'object') {
    return getStudentStorageKey(s.nisn || s.kunci || '');
  }
  return getStudentStorageKey(s);
}

function actorId(user) {
  return String(user && user.nip && user.nip !== '-' ? user.nip : (user?.idGtk || ''));
}

function resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg) {
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  return { tp, sem };
}

function parseNullableScore(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return null;
    return Math.max(0, Math.min(100, Math.round(val * 100) / 100));
  }
  const s = String(val).trim().replace(',', '.');
  if (!s || s === '-') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

function parseOverrideTr(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function validateBobotSas(weights) {
  if (
    !Array.isArray(weights) ||
    weights.length !== 3 ||
    !weights.every(w => Number.isInteger(w) && w >= 0 && w <= 100) ||
    weights.reduce((a, b) => a + b, 0) !== 100
  ) {
    throw new ApiError(
      'Bobot harian, PTS, dan SAS harus berupa bilangan bulat 0 sampai 100 dengan total 100%.',
      'INVALID_INPUT',
      400
    );
  }
  return weights;
}

function normalizeBobotSasFromDb(raw) {
  let arr = raw;
  if (typeof arr === 'string') {
    try {
      arr = JSON.parse(arr);
    } catch {
      arr = null;
    }
  }
  if (Array.isArray(arr) && arr.length === 3) {
    const nums = arr.map(Number);
    if (
      nums.every(w => Number.isInteger(w) && w >= 0 && w <= 100) &&
      nums.reduce((a, b) => a + b, 0) === 100
    ) {
      return nums;
    }
  }
  return [50, 0, 50];
}

function weightedSemester(values, weights) {
  let total = 0;
  let divisor = 0;
  values.forEach((value, i) => {
    if (value == null || !weights[i]) return;
    total += value * weights[i];
    divisor += weights[i];
  });
  return divisor ? total / divisor : null;
}

function getDefaultPeriodeSetting(tp, sem, kelas, mapel) {
  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    mapel,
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

function mapPeriodeSettingRow(row, tp, sem, kelas, mapel) {
  if (!row) return getDefaultPeriodeSetting(tp, sem, kelas, mapel);
  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    mapel: row.mapel || mapel,
    modePts: String(row.mode_pts || 'MODE_2_GABUNGAN').trim().toUpperCase(),
    bobotHarianPts:
      row.bobot_harian_pts !== null && row.bobot_harian_pts !== undefined
        ? Number(row.bobot_harian_pts)
        : 50,
    bobotUjianPts:
      row.bobot_ujian_pts !== null && row.bobot_ujian_pts !== undefined
        ? Number(row.bobot_ujian_pts)
        : 50,
    metodeSas: String(row.metode_sas || 'RATA_RATA').trim().toUpperCase(),
    bobotSas: normalizeBobotSasFromDb(row.bobot_sas),
    dikunciAdmin: Boolean(row.dikunci_admin),
    updatedBy: row.updated_by || '',
    updatedAt: row.updated_at || ''
  };
}

function mapMasterTpRow(r) {
  return {
    idTp: r.id_tp,
    tahunPelajaran: r.tahun_pelajaran,
    semester: r.semester,
    kelas: normalizeKelas(r.kelas),
    mapel: r.mapel,
    kodeTp: r.kode_tp,
    deskripsiTp: r.deskripsi_tp || '',
    uuidTpRow4: r.uuid_tp_row4 || '',
    kolomExcel: r.kolom_excel || '',
    bobotPersen: Number(r.bobot_persen || 0),
    masukPts: r.masuk_pts !== false
  };
}

function mapNilaiHarianHeaderRow(r, kelasFallback) {
  return {
    idPenilaian: r.id_penilaian,
    tahunPelajaran: r.tahun_pelajaran,
    semester: r.semester,
    kelas: normalizeKelas(r.kelas) || kelasFallback,
    mapel: r.mapel,
    idTp: r.id_tp || '',
    namaKolom: r.nama_kolom,
    teknik: r.teknik || 'TES_TULIS',
    tanggal: parseTanggalID(r.tanggal) || String(r.tanggal || ''),
    bobot: Math.max(0, Number(r.bobot !== null && r.bobot !== undefined ? r.bobot : 1)),
    masukPts: r.masuk_pts !== false,
    createdBy: r.created_by || ''
  };
}

function mapDetailRowsToGrid(detailRows) {
  const detailsByPenilaian = {};
  (detailRows || []).forEach(r => {
    const idP = String(r.id_penilaian || '').trim();
    const sKey = getStudentStorageKey(r.nisn);
    if (!idP || !sKey) return;

    const awal = parseNullableScore(r.nilai_awal);
    const rem = parseNullableScore(r.nilai_remedial);
    let dipakai = parseNullableScore(r.nilai_dipakai);
    if (dipakai === null) {
      dipakai = rem !== null ? rem : awal;
    }

    if (!detailsByPenilaian[idP]) detailsByPenilaian[idP] = {};
    detailsByPenilaian[idP][sKey] = {
      nilaiAwal: awal,
      nilaiRemedial: rem,
      nilaiDipakai: dipakai,
      updatedAt: r.updated_at || ''
    };
  });
  return detailsByPenilaian;
}

function computeNilaiRaporPts(setting, rerataHarianPts, nilaiPts) {
  if (setting.modePts === 'MODE_1_MURNI_PTS') {
    return nilaiPts !== null ? roundHalfUp(nilaiPts) : null;
  }
  const bH = setting.bobotHarianPts;
  const bU = setting.bobotUjianPts;
  if (bU === 0 && rerataHarianPts !== null) {
    return roundHalfUp(rerataHarianPts);
  }
  if (bH === 0 && nilaiPts !== null) {
    return roundHalfUp(nilaiPts);
  }
  if (rerataHarianPts !== null && nilaiPts !== null && (bH + bU) > 0) {
    return roundHalfUp(((bH * rerataHarianPts) + (bU * nilaiPts)) / (bH + bU));
  }
  return null;
}

/**
 * Validasi rumus kolom L asli e-Rapor Kemendikdasmen:
 * - Jika G === 100: jumlah R === 0 dan jumlah T >= 1 => "Valid"
 * - Jika G < 100:   jumlah R >= 1 dan jumlah T >= 1 => "Valid"
 */
function buildAutoTrErapor(nilaiRaporInt, tpList, nilaiPerTpMap, overrideTrMap) {
  if (nilaiRaporInt === null || !tpList || tpList.length === 0) {
    return { trByTp: {}, jmlT: 0, jmlR: 0, statusValidasiL: '' };
  }

  const trByTp = {};
  const override = overrideTrMap || {};

  const scoredTps = tpList.map((tpObj, idx) => {
    const val = nilaiPerTpMap[tpObj.idTp];
    return {
      idTp: tpObj.idTp,
      idx,
      score: val !== undefined && val !== null ? Number(val) : null
    };
  });

  const measured = scoredTps.filter(t => t.score !== null);
  const needsChoice =
    nilaiRaporInt < 100 &&
    (measured.length < 2 || measured.every(t => Math.abs(t.score - measured[0].score) < 1e-9));

  if (nilaiRaporInt === 100) {
    const sortedDesc = scoredTps
      .slice()
      .sort(
        (a, b) =>
          ((b.score !== null ? b.score : -1) - (a.score !== null ? a.score : -1)) ||
          (a.idx - b.idx)
      );
    if (sortedDesc.length > 0) {
      trByTp[sortedDesc[0].idTp] = 'T';
    }
  } else if (!needsChoice) {
    const sortedDesc = measured.slice().sort((a, b) => b.score - a.score);
    const highest = sortedDesc[0];
    const lowest = sortedDesc[sortedDesc.length - 1];
    trByTp[highest.idTp] = 'T';
    if (lowest.idTp !== highest.idTp) {
      trByTp[lowest.idTp] = 'R';
    }
  }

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

  let statusL = 'Tidak Valid';
  if (nilaiRaporInt === 100) {
    statusL = jmlR > 0 ? 'Tidak Valid' : ((jmlR + jmlT) > 0 ? 'Valid' : 'Tidak Valid');
  } else {
    statusL = jmlR === 0 ? 'Tidak Valid' : ((jmlR + jmlT) > 0 ? 'Valid' : 'Tidak Valid');
  }

  return {
    trByTp,
    jmlT,
    jmlR,
    statusValidasiL: needsChoice && !jmlR ? 'Pilih capaian' : statusL
  };
}

/* ==========================================================================
 * 1. PENGATURAN PERIODE & KUNCI OPERATOR (pn_periode_setting)
 * ========================================================================== */

export async function getPeriodeSetting(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg);
  const kelas = normalizeKelas(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  const row = await dbSelectOne('pn_periode_setting', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey)
  });

  return mapPeriodeSettingRow(row, tp, sem, kelas, mapel);
}

export async function assertPeriodeUnlocked(kelasRaw, mapelRaw, tpRaw, semRaw, user) {
  if (user && user.role === 'ADMIN') return;
  const setting = await getPeriodeSetting(kelasRaw, mapelRaw, tpRaw, semRaw);
  if (setting.dikunciAdmin) {
    throw new ApiError(
      `FORBIDDEN: Periode penilaian ${setting.mapel || mapelRaw} (${setting.kelas || kelasRaw}) telah dikunci oleh Operator.`,
      'FORBIDDEN',
      403
    );
  }
}

export async function savePeriodeSetting(payload, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(payload.tahunPelajaran, payload.semester, cfg);
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  await assertEditMapel(user, kelas, mapel);
  await assertPeriodeUnlocked(kelas, mapel, tp, sem, user);

  const currentRow = await dbSelectOne('pn_periode_setting', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey)
  });
  const current = mapPeriodeSettingRow(currentRow, tp, sem, kelas, mapel);

  const modePts = String(payload.modePts || current.modePts || 'MODE_2_GABUNGAN').trim().toUpperCase();
  if (modePts !== 'MODE_1_MURNI_PTS' && modePts !== 'MODE_2_GABUNGAN') {
    throw new ApiError('modePts harus MODE_1_MURNI_PTS atau MODE_2_GABUNGAN.', 'INVALID_INPUT', 400);
  }

  const rawHarian = Number(
    payload.bobotHarianPts !== undefined ? payload.bobotHarianPts : current.bobotHarianPts
  );
  const rawUjian = Number(
    payload.bobotUjianPts !== undefined ? payload.bobotUjianPts : current.bobotUjianPts
  );
  if (!Number.isFinite(rawHarian) || !Number.isFinite(rawUjian)) {
    throw new ApiError('Bobot harian dan bobot PTS harus berupa angka yang valid.', 'INVALID_INPUT', 400);
  }
  const bobotHarian = Math.max(0, rawHarian);
  const bobotUjian = Math.max(0, rawUjian);
  if (modePts === 'MODE_2_GABUNGAN' && (bobotHarian + bobotUjian) <= 0) {
    throw new ApiError('Total bobot harian + bobot PTS harus lebih dari 0.', 'INVALID_INPUT', 400);
  }

  const metodeSas = String(payload.metodeSas || current.metodeSas || 'RATA_RATA').trim().toUpperCase();
  if (!['RATA_RATA', 'BOBOT_TP', 'PERSEN_TUNTAS_TP'].includes(metodeSas)) {
    throw new ApiError('Metode SAS tidak dikenal.', 'INVALID_INPUT', 400);
  }

  const weights = validateBobotSas(payload.bobotSas === undefined ? current.bobotSas : payload.bobotSas);
  const dikunciAdmin =
    user && user.role === 'ADMIN' && payload.dikunciAdmin !== undefined
      ? (payload.dikunciAdmin === true || String(payload.dikunciAdmin).toUpperCase() === 'YA')
      : Boolean(current.dikunciAdmin);

  const row = {
    tahun_pelajaran: tp,
    semester: sem,
    kelas,
    mapel_key: mapelKey,
    mapel,
    mode_pts: modePts,
    bobot_harian_pts: bobotHarian,
    bobot_ujian_pts: bobotUjian,
    metode_sas: metodeSas,
    bobot_sas: weights,
    dikunci_admin: dikunciAdmin,
    updated_by: actorId(user),
    updated_at: new Date().toISOString()
  };

  const saved = await dbUpsert('pn_periode_setting', row, {
    onConflict: 'tahun_pelajaran,semester,kelas,mapel_key',
    returning: true
  });
  const savedRow = Array.isArray(saved) && saved[0] ? saved[0] : row;
  return mapPeriodeSettingRow(savedRow, tp, sem, kelas, mapel);
}

export async function setKunciPeriodeAdmin(payload, user) {
  if (!user || user.role !== 'ADMIN') {
    throw new ApiError('FORBIDDEN: Hanya Operator (ADMIN) yang dapat mengunci periode.', 'FORBIDDEN', 403);
  }

  const [cfg, metaList] = await Promise.all([
    getConfig(),
    getMapelMeta()
  ]);
  const { tp, sem } = resolveTpSem(payload.tahunPelajaran, payload.semester, cfg);
  const roster = await getRosterRekonsiliasi(tp);
  const dikunci = payload.dikunci === true || String(payload.dikunci || '').toUpperCase() === 'YA';
  const kelasTarget = payload.kelas ? normalizeKelas(payload.kelas) : '';
  const mapelTarget = payload.mapel ? String(payload.mapel).trim() : '';

  const kelasList = kelasTarget ? [kelasTarget] : roster.kelasList;
  const mapelList = mapelTarget
    ? [mapelTarget]
    : metaList.map(m => m.mapel_db_gtk || m.nama_cetak_pts);

  const existingRows = await dbSelect('pn_periode_setting', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    ...(kelasTarget ? { kelas: eq(kelasTarget) } : {})
  });
  const existingMap = new Map();
  existingRows.forEach(r => {
    existingMap.set(`${normalizeKelas(r.kelas)}|${r.mapel_key}`, r);
  });

  const actor = actorId(user);
  const nowIso = new Date().toISOString();
  const upsertMap = new Map();

  kelasList.forEach(kls => {
    mapelList.forEach(mpl => {
      const mKey = resolveMapelKey(mpl, metaList);
      const compKey = `${kls}|${mKey}`;
      const prev = existingMap.get(compKey);
      const cur = mapPeriodeSettingRow(prev, tp, sem, kls, mpl);

      upsertMap.set(compKey, {
        tahun_pelajaran: tp,
        semester: sem,
        kelas: kls,
        mapel_key: mKey,
        mapel: cur.mapel || mpl,
        mode_pts: cur.modePts,
        bobot_harian_pts: cur.bobotHarianPts,
        bobot_ujian_pts: cur.bobotUjianPts,
        metode_sas: cur.metodeSas,
        bobot_sas: cur.bobotSas,
        dikunci_admin: dikunci,
        updated_by: actor,
        updated_at: nowIso
      });
    });
  });

  const rowsToUpsert = Array.from(upsertMap.values());
  if (rowsToUpsert.length > 0) {
    await dbUpsert('pn_periode_setting', rowsToUpsert, {
      onConflict: 'tahun_pelajaran,semester,kelas,mapel_key'
    });
  }

  return {
    tahunPelajaran: tp,
    semester: sem,
    dikunciAdmin: dikunci,
    totalUpdated: rowsToUpsert.length
  };
}

/* ==========================================================================
 * 2. MASTER TUJUAN PEMBELAJARAN (pn_master_tp) & MAP UUID E-RAPOR (pn_siswa_erapor_map)
 * ========================================================================== */

export async function getMasterTp(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg);
  const kelas = normalizeKelas(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  const rows = await dbSelect('pn_master_tp', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey),
    order: 'urutan.asc,id_tp.asc'
  });

  return rows.map(mapMasterTpRow);
}

export async function saveMasterTpBatch(payload, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(payload.tahunPelajaran, payload.semester, cfg);
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  await assertEditMapel(user, kelas, mapel);
  await assertPeriodeUnlocked(kelas, mapel, tp, sem, user);

  const incoming = Array.isArray(payload.items) ? payload.items : [];
  const rows = [];
  incoming.forEach((it, idx) => {
    const deskripsi = String(it.deskripsiTp || '').trim();
    const kode = String(it.kodeTp || `TP-${idx + 1}`).trim();
    if (!deskripsi && !it.uuidTpRow4) return;
    const idTp = String(it.idTp || '').trim() || makeId('TP');
    const masukPts = !(it.masukPts === false || String(it.masukPts || '').toUpperCase() === 'TIDAK');
    rows.push({
      id_tp: idTp,
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      mapel_key: mapelKey,
      mapel,
      kode_tp: kode,
      deskripsi_tp: deskripsi,
      uuid_tp_row4: String(it.uuidTpRow4 || '').trim(),
      kolom_excel: String(it.kolomExcel || '').trim(),
      bobot_persen: Number(it.bobotPersen || 0),
      masuk_pts: masukPts,
      urutan: rows.length
    });
  });

  await dbDelete('pn_master_tp', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey)
  });

  if (rows.length > 0) {
    await dbUpsert('pn_master_tp', rows, { onConflict: 'id_tp' });
  }

  return rows.map(mapMasterTpRow);
}

export async function getEraporMap(kelasRaw, mapelRaw) {
  const mapelMeta = await getMapelMeta();
  const kelas = normalizeKelas(kelasRaw);
  const compKey = `${kelas}|${resolveMapelKey(mapelRaw, mapelMeta)}`;

  const rows = await dbSelect('pn_siswa_erapor_map', {
    kelas_mapel_key: eq(compKey),
    order: 'baris_excel.asc,nisn.asc'
  });

  return rows.map(r => ({
    kelasMapelKey: r.kelas_mapel_key,
    nisn: normalizeNisn(r.nisn) || r.nisn,
    uuidSiswaB: r.uuid_siswa_b || '',
    uuidAnggotaC: r.uuid_anggota_c || '',
    kodeD: r.kode_d || '',
    barisExcel: Number(r.baris_excel || 0)
  }));
}

export async function saveEraporMapBatch(payload, user) {
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  await assertEditMapel(user, kelas, mapel);

  const mapelMeta = await getMapelMeta();
  const compKey = `${kelas}|${resolveMapelKey(mapel, mapelMeta)}`;

  const items = Array.isArray(payload.items) ? payload.items : [];
  const byNisn = new Map();
  items.forEach(it => {
    const sKey = getStudentStorageKey(it.nisn || it.kunci);
    if (!sKey) return;
    byNisn.set(sKey, {
      kelas_mapel_key: compKey,
      nisn: sKey,
      uuid_siswa_b: String(it.uuidSiswaB || '').trim(),
      uuid_anggota_c: String(it.uuidAnggotaC || '').trim(),
      kode_d: String(it.kodeD || '').trim(),
      baris_excel: Number(it.barisExcel || 0)
    });
  });

  await dbDelete('pn_siswa_erapor_map', { kelas_mapel_key: eq(compKey) });
  if (byNisn.size > 0) {
    await dbUpsert('pn_siswa_erapor_map', Array.from(byNisn.values()), {
      onConflict: 'kelas_mapel_key,nisn'
    });
  }

  return { saved: items.length, kelasMapelKey: compKey };
}

/* ==========================================================================
 * 3. ASESMEN FORMATIF (pn_formatif) — TERPISAH TOTAL DARI NILAI RAPOR
 * ========================================================================== */

export async function getFormatif(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg);
  const kelas = normalizeKelas(kelasRaw);
  const mapel = String(mapelRaw || '').trim();

  const query = {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    order: 'tanggal.asc,id.asc'
  };
  if (mapel) {
    query.mapel_key = eq(resolveMapelKey(mapel, mapelMeta));
  }

  const rows = await dbSelect('pn_formatif', query);
  return rows.map(r => ({
    id: r.id,
    tanggal: parseTanggalID(r.tanggal) || String(r.tanggal || ''),
    tahunPelajaran: r.tahun_pelajaran,
    semester: r.semester,
    kelas: normalizeKelas(r.kelas),
    mapel: r.mapel,
    nisn: getStudentStorageKey(r.nisn),
    idTp: r.id_tp || '',
    jenis: r.jenis || 'FORMATIF_PROSES',
    levelKktp: r.level_kktp || '',
    catatan: r.catatan || '',
    tindakLanjut: r.tindak_lanjut || '',
    inputBy: r.input_by || ''
  }));
}

export async function saveFormatifBatch(payload, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(payload.tahunPelajaran, payload.semester, cfg);
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  await assertEditMapel(user, kelas, mapel);

  const actor = actorId(user);
  const nowIso = new Date().toISOString();
  const byId = new Map();
  let upserted = 0;

  (payload.items || []).forEach(it => {
    const sKey = getStudentStorageKey(it.nisn || it.kunci);
    if (!sKey) return;
    const id = String(it.id || '').trim() || makeId('FMT');
    const tgl = parseTanggalID(it.tanggal) || todayWib();
    byId.set(id, {
      id,
      tanggal: tgl,
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      mapel_key: mapelKey,
      mapel,
      nisn: sKey,
      id_tp: String(it.idTp || '').trim(),
      jenis: String(it.jenis || 'FORMATIF_PROSES').trim().toUpperCase(),
      level_kktp: String(it.levelKktp || '').trim(),
      catatan: String(it.catatan || '').trim(),
      tindak_lanjut: String(it.tindakLanjut || '').trim(),
      input_by: actor,
      updated_at: nowIso
    });
    upserted++;
  });

  if (byId.size > 0) {
    await dbUpsert('pn_formatif', Array.from(byId.values()), { onConflict: 'id' });
  }
  return { upserted };
}

export async function deleteFormatif(id, user) {
  const cleanId = String(id || '').trim();
  if (!cleanId) throw new ApiError('ID asesmen formatif wajib diisi.', 'INVALID_INPUT', 400);

  const existing = await dbSelectOne('pn_formatif', { id: eq(cleanId) });
  if (!existing) return { deleted: 0 };

  await assertEditMapel(user, existing.kelas, existing.mapel);
  await dbDelete('pn_formatif', { id: eq(cleanId) });
  return { deleted: 1 };
}

/* ==========================================================================
 * 4. SUMATIF HARIAN (pn_nilai_harian_header & pn_nilai_harian_detail)
 * ========================================================================== */

export async function getNilaiHarianMapel(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg);
  const kelas = normalizeKelas(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  const headerRows = await dbSelect('pn_nilai_harian_header', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey),
    order: 'urutan.asc,created_at.asc,id_penilaian.asc'
  });

  const headers = headerRows.map(r => mapNilaiHarianHeaderRow(r, kelas));
  let details = {};
  if (headers.length > 0) {
    const detailRows = await dbSelect('pn_nilai_harian_detail', {
      id_penilaian: inList(headers.map(h => h.idPenilaian))
    });
    details = mapDetailRowsToGrid(detailRows);
  }

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    mapel,
    headers,
    details
  };
}

export async function saveNilaiHarianHeader(item, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(item.tahunPelajaran, item.semester, cfg);
  const kelas = normalizeKelas(item.kelas);
  const mapel = String(item.mapel || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  await assertEditMapel(user, kelas, mapel);
  await assertPeriodeUnlocked(kelas, mapel, tp, sem, user);

  const namaKolom = String(item.namaKolom || '').trim();
  if (!namaKolom) {
    throw new ApiError('Nama kolom penilaian harian wajib diisi.', 'INVALID_INPUT', 400);
  }

  const incomingId = String(item.idPenilaian || '').trim();
  const idPenilaian = incomingId || makeId('NH');
  const masukPts = !(item.masukPts === false || String(item.masukPts || '').toUpperCase() === 'TIDAK');
  const bobotVal = Math.max(
    0.01,
    Number(item.bobot !== undefined && item.bobot !== '' ? item.bobot : 1)
  );
  const tanggal = parseTanggalID(item.tanggal) || todayWib();
  const teknik = String(item.teknik || 'TES_TULIS').trim().toUpperCase();
  const idTp = String(item.idTp || '').trim();
  const createdBy = actorId(user);

  const existing = incomingId
    ? await dbSelectOne('pn_nilai_harian_header', { id_penilaian: eq(incomingId) })
    : null;

  if (existing) {
    await dbUpdate(
      'pn_nilai_harian_header',
      { id_penilaian: eq(idPenilaian) },
      {
        tahun_pelajaran: tp,
        semester: sem,
        kelas,
        mapel_key: mapelKey,
        mapel,
        id_tp: idTp,
        nama_kolom: namaKolom,
        teknik,
        tanggal,
        bobot: bobotVal,
        masuk_pts: masukPts,
        created_by: createdBy
      }
    );
    return { idPenilaian, status: 'updated' };
  }

  const currentHeaders = await dbSelect('pn_nilai_harian_header', {
    select: 'urutan',
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey)
  });
  const nextUrutan =
    currentHeaders.reduce((max, r) => Math.max(max, Number(r.urutan || 0)), -1) + 1;

  await dbUpsert(
    'pn_nilai_harian_header',
    {
      id_penilaian: idPenilaian,
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      mapel_key: mapelKey,
      mapel,
      id_tp: idTp,
      nama_kolom: namaKolom,
      teknik,
      tanggal,
      bobot: bobotVal,
      masuk_pts: masukPts,
      urutan: nextUrutan,
      created_by: createdBy
    },
    { onConflict: 'id_penilaian' }
  );

  return { idPenilaian, status: 'created' };
}

export async function deleteNilaiHarianHeader(idPenilaian, user) {
  const idP = String(idPenilaian || '').trim();
  if (!idP) throw new ApiError('idPenilaian wajib diisi.', 'INVALID_INPUT', 400);

  const existing = await dbSelectOne('pn_nilai_harian_header', { id_penilaian: eq(idP) });
  if (!existing) return { deleted: 0 };

  await assertEditMapel(user, existing.kelas, existing.mapel);
  await assertPeriodeUnlocked(
    existing.kelas,
    existing.mapel,
    existing.tahun_pelajaran,
    existing.semester,
    user
  );

  // FK ON DELETE CASCADE menghapus pn_nilai_harian_detail terkait secara otomatis
  await dbDelete('pn_nilai_harian_header', { id_penilaian: eq(idP) });
  return { deleted: 1, idPenilaian: idP };
}

export async function saveNilaiHarianDetailBatch(payload, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(payload.tahunPelajaran, payload.semester, cfg);
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  await assertEditMapel(user, kelas, mapel);
  await assertPeriodeUnlocked(kelas, mapel, tp, sem, user);

  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) return { updated: 0 };

  const headers = await dbSelect('pn_nilai_harian_header', {
    select: 'id_penilaian',
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey)
  });
  const allowedIds = new Set(headers.map(h => h.id_penilaian));

  const actor = actorId(user);
  const nowIso = new Date().toISOString();
  const toUpsert = new Map();
  const toDelete = new Map();
  let updated = 0;

  items.forEach(it => {
    const idP = String(it.idPenilaian || '').trim();
    if (!allowedIds.has(idP)) {
      throw new ApiError(
        `idPenilaian "${idP}" tidak terdaftar pada ${kelas} - ${mapel}.`,
        'INVALID_INPUT',
        400
      );
    }
    const sKey = getStudentStorageKey(it.nisn || it.kunci);
    if (!sKey) return;

    const awal = parseNullableScore(it.nilaiAwal);
    const rem = parseNullableScore(it.nilaiRemedial);
    const compKey = `${idP}|${sKey}`;

    if (awal === null && rem === null) {
      toUpsert.delete(compKey);
      if (!toDelete.has(idP)) toDelete.set(idP, new Set());
      toDelete.get(idP).add(sKey);
      updated++;
      return;
    }

    const explicitDipakai =
      it.nilaiDipakai !== undefined ? parseNullableScore(it.nilaiDipakai) : null;
    const dipakai = explicitDipakai !== null ? explicitDipakai : (rem !== null ? rem : awal);

    if (toDelete.has(idP)) toDelete.get(idP).delete(sKey);
    toUpsert.set(compKey, {
      id_penilaian: idP,
      nisn: sKey,
      nilai_awal: awal,
      nilai_remedial: rem,
      nilai_dipakai: dipakai,
      updated_by: actor,
      updated_at: nowIso
    });
    updated++;
  });

  const ops = [];
  if (toUpsert.size > 0) {
    ops.push(
      dbUpsert('pn_nilai_harian_detail', Array.from(toUpsert.values()), {
        onConflict: 'id_penilaian,nisn'
      })
    );
  }
  for (const [idP, nisnSet] of toDelete.entries()) {
    if (nisnSet.size > 0) {
      ops.push(
        dbDelete('pn_nilai_harian_detail', {
          id_penilaian: eq(idP),
          nisn: inList(Array.from(nisnSet))
        })
      );
    }
  }
  await Promise.all(ops);

  return { updated };
}

/* ==========================================================================
 * 5. UJIAN PERIODE (PTS / SAS), DUAL-MODE PTS & VALIDASI T/R E-RAPOR
 * ========================================================================== */

export async function saveUjianPeriodeBatch(payload, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(payload.tahunPelajaran, payload.semester, cfg);
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);

  await assertEditMapel(user, kelas, mapel);
  await assertPeriodeUnlocked(kelas, mapel, tp, sem, user);

  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) return { upserted: 0 };

  // Baca nilai eksisting agar penyimpanan parsial tidak menimpa kolom yang tidak dikirim
  const existingRows = await dbSelect('pn_ujian_periode', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey)
  });
  const existingByNisn = new Map();
  existingRows.forEach(r => {
    const sKey = getStudentStorageKey(r.nisn);
    if (sKey) existingByNisn.set(sKey, r);
  });

  const actor = actorId(user);
  const nowIso = new Date().toISOString();
  const upsertsByNisn = new Map();
  let upserted = 0;

  items.forEach(it => {
    const sKey = getStudentStorageKey(it.nisn || it.kunci);
    if (!sKey) return;

    const prev = upsertsByNisn.get(sKey) || existingByNisn.get(sKey) || null;

    const pts =
      it.nilaiPts !== undefined
        ? parseNullableScore(it.nilaiPts)
        : (prev ? parseNullableScore(prev.nilai_pts) : null);

    const sas =
      it.nilaiSas !== undefined
        ? parseNullableScore(it.nilaiSas)
        : (prev ? parseNullableScore(prev.nilai_sas) : null);

    let overrideTr = prev ? parseOverrideTr(prev.override_tr) : {};
    if (it.overrideTr !== undefined) {
      overrideTr = parseOverrideTr(it.overrideTr);
    }

    upsertsByNisn.set(sKey, {
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      mapel_key: mapelKey,
      mapel,
      nisn: sKey,
      nilai_pts: pts,
      nilai_sas: sas,
      override_tr: overrideTr,
      updated_by: actor,
      updated_at: nowIso
    });
    upserted++;
  });

  if (upsertsByNisn.size > 0) {
    await dbUpsert('pn_ujian_periode', Array.from(upsertsByNisn.values()), {
      onConflict: 'tahun_pelajaran,semester,kelas,mapel_key,nisn'
    });
  }

  return { upserted };
}

/**
 * Menghitung Nilai Rapor PTS (Dual-Mode) & Nilai Akhir Semester (3 Opsi + e-Rapor T/R)
 * untuk 1 Kelas dan 1 Mata Pelajaran. Formatif TIDAK PERNAH ikut dihitung.
 */
export async function getRekapPenilaianKelasMapel(
  kelasRaw,
  mapelRaw,
  tahunPelajaranRaw,
  semesterRaw
) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const { tp, sem } = resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg);
  const kelas = normalizeKelas(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  const mapelKey = resolveMapelKey(mapel, mapelMeta);
  const compEraporKey = `${kelas}|${mapelKey}`;

  const [rosterData, settingRow, tpRows, headerRows, ujianRows, eraporRows] = await Promise.all([
    getRosterKelasFiltered(kelas, 0, 0, tp),
    dbSelectOne('pn_periode_setting', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas),
      mapel_key: eq(mapelKey)
    }),
    dbSelect('pn_master_tp', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas),
      mapel_key: eq(mapelKey),
      order: 'urutan.asc,id_tp.asc'
    }),
    dbSelect('pn_nilai_harian_header', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas),
      mapel_key: eq(mapelKey),
      order: 'urutan.asc,created_at.asc,id_penilaian.asc'
    }),
    dbSelect('pn_ujian_periode', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas),
      mapel_key: eq(mapelKey)
    }),
    dbSelect('pn_siswa_erapor_map', {
      kelas_mapel_key: eq(compEraporKey),
      order: 'baris_excel.asc,nisn.asc'
    })
  ]);

  const setting = mapPeriodeSettingRow(settingRow, tp, sem, kelas, mapel);
  const masterTp = tpRows.map(mapMasterTpRow);
  const headers = headerRows.map(r => mapNilaiHarianHeaderRow(r, kelas));
  const detailRows =
    headers.length > 0
      ? await dbSelect('pn_nilai_harian_detail', {
          id_penilaian: inList(headers.map(h => h.idPenilaian))
        })
      : [];
  const details = mapDetailRowsToGrid(detailRows);
  const harian = {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    mapel,
    headers,
    details
  };

  const ujianMap = {};
  ujianRows.forEach(r => {
    const sKey = getStudentStorageKey(r.nisn);
    if (!sKey) return;
    ujianMap[sKey] = {
      nilaiPts: parseNullableScore(r.nilai_pts),
      nilaiSas: parseNullableScore(r.nilai_sas),
      overrideTr: parseOverrideTr(r.override_tr),
      updatedBy: r.updated_by || '',
      updatedAt: r.updated_at || ''
    };
  });

  const eraporMap = eraporRows.map(r => ({
    kelasMapelKey: r.kelas_mapel_key,
    nisn: normalizeNisn(r.nisn) || r.nisn,
    uuidSiswaB: r.uuid_siswa_b || '',
    uuidAnggotaC: r.uuid_anggota_c || '',
    kodeD: r.kode_d || '',
    barisExcel: Number(r.baris_excel || 0)
  }));

  const metaObj = mapelMeta.find(m =>
    isSameMapel(m.mapel_db_gtk || m.nama_cetak_pts, mapel, mapelMeta)
  );
  const kktpMin = metaObj ? Number(metaObj.kktp_min || 70) : 70;

  const headersPts = headers.filter(h => h.masukPts);
  const allHeaders = headers;

  const hasilSiswa = rosterData.siswa.map(s => {
    const sKey = studentKey(s);
    const ujian = ujianMap[sKey] || { nilaiPts: null, nilaiSas: null, overrideTr: {} };

    // A. Rerata Sumatif Harian bertanda masuk_pts = YA (tertimbang bobot kolom)
    let sumPts = 0;
    let weightPts = 0;
    headersPts.forEach(h => {
      const cell = (details[h.idPenilaian] || {})[sKey];
      if (cell && cell.nilaiDipakai !== null) {
        const w = h.bobot > 0 ? h.bobot : 1;
        sumPts += cell.nilaiDipakai * w;
        weightPts += w;
      }
    });
    const rerataHarianPts = weightPts > 0 ? sumPts / weightPts : null;

    // B. Dual-Mode Rumus Nilai Rapor PTS (pembulatan integer half-up)
    const nilaiRaporPts = computeNilaiRaporPts(setting, rerataHarianPts, ujian.nilaiPts);

    // C. Skor per TP & Rerata Sumatif Semester
    const nilaiPerTp = {};
    masterTp.forEach(tpObj => {
      const colsTp = allHeaders.filter(h => h.idTp === tpObj.idTp);
      let sTp = 0;
      let wTp = 0;
      colsTp.forEach(h => {
        const cell = (details[h.idPenilaian] || {})[sKey];
        if (cell && cell.nilaiDipakai !== null) {
          const w = h.bobot > 0 ? h.bobot : 1;
          sTp += cell.nilaiDipakai * w;
          wTp += w;
        }
      });
      nilaiPerTp[tpObj.idTp] = wTp > 0 ? sTp / wTp : null;
    });

    let sumAll = 0;
    let weightAll = 0;
    allHeaders.forEach(h => {
      const cell = (details[h.idPenilaian] || {})[sKey];
      if (cell && cell.nilaiDipakai !== null) {
        const w = h.bobot > 0 ? h.bobot : 1;
        sumAll += cell.nilaiDipakai * w;
        weightAll += w;
      }
    });
    const rerataHarianSemester = weightAll > 0 ? sumAll / weightAll : null;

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

    const nilaiAkhirRaw = weightedSemester(
      [baseSumatif, ujian.nilaiPts, ujian.nilaiSas],
      setting.bobotSas
    );

    // e-Rapor kolom G wajib bilangan bulat 1..100
    const nilaiAkhirErapor =
      nilaiAkhirRaw !== null ? Math.min(100, Math.max(1, roundHalfUp(nilaiAkhirRaw))) : null;

    const trResult = buildAutoTrErapor(nilaiAkhirErapor, masterTp, nilaiPerTp, ujian.overrideTr);

    return {
      kunci: s.kunci,
      nisn: s.nisn,
      nis: s.nis,
      nama: s.nama,
      jk: s.jk,
      statusRoster: s.statusRoster,
      adaDiDapodik: s.adaDiDapodik,
      badge: s.badge,
      rerataHarianPts:
        rerataHarianPts !== null ? Math.round(rerataHarianPts * 100) / 100 : null,
      nilaiUjianPts: ujian.nilaiPts,
      nilaiRaporPts,
      rerataHarianSemester:
        rerataHarianSemester !== null ? Math.round(rerataHarianSemester * 100) / 100 : null,
      rerataSemesterRaw: rerataHarianSemester,
      nilaiUjianSas: ujian.nilaiSas,
      nilaiAkhirSemester: nilaiAkhirErapor,
      nilaiPerTp,
      overrideTr: ujian.overrideTr,
      trByTp: trResult.trByTp,
      jmlT: trResult.jmlT,
      jmlR: trResult.jmlR,
      statusValidasiErapor: trResult.statusValidasiL
    };
  });

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    fase: rosterData.fase,
    mapel,
    kktpMin,
    setting,
    masterTp,
    harian,
    eraporMap,
    peringatanNonDapodikCount: rosterData.statistik.belumDapodik,
    siswa: hasilSiswa
  };
}

/* ==========================================================================
 * 6. LEGER & CETAK RAPOR PTS A4 PORTRAIT (8 WAJIB + 2 MULOK + TOTAL NILAI)
 * ========================================================================== */

export async function getRaporPtsKelas(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const kelas = normalizeKelas(kelasRaw);
  const fase = getFaseByKelas(kelas);

  const [cfg, mapelMeta, refGtk] = await Promise.all([
    getConfig(),
    getMapelMeta(),
    getReferensiGtk()
  ]);
  const { tp, sem } = resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg);
  const rosterData = await getRosterKelasFiltered(kelas, 0, 0, tp);

  const katRank = (k) => {
    const u = String(k || 'WAJIB').toUpperCase();
    if (u === 'WAJIB') return 1;
    if (u === 'PILIHAN') return 2;
    return 3;
  };
  const metaAll = mapelMeta.filter(m => isMapelApplicableForKelas(m, kelas)).sort((a, b) => {
    const katA = katRank(a.kategori_pts);
    const katB = katRank(b.kategori_pts);
    if (katA !== katB) return katA - katB;
    return Number(a.urutan_pts || 99) - Number(b.urutan_pts || 99);
  });

  // Ambil seluruh tabel periode kelas sekaligus dalam 1 batch paralel (hemat round-trip)
  const [settingRows, headerRows, ujianRows, absenRekapRows, ekskulWaliRows] = await Promise.all([
    dbSelect('pn_periode_setting', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas)
    }),
    dbSelect('pn_nilai_harian_header', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas),
      masuk_pts: eq(true)
    }),
    dbSelect('pn_ujian_periode', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas)
    }),
    dbSelect('pn_absen_rekap', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas)
    }),
    dbSelect('pn_ekskul_wali', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas)
    })
  ]);

  const detailRows =
    headerRows.length > 0
      ? await dbSelect('pn_nilai_harian_detail', {
          id_penilaian: inList(headerRows.map(h => h.id_penilaian))
        })
      : [];
  const detailsByPenilaian = mapDetailRowsToGrid(detailRows);

  const settingByMapelKey = {};
  settingRows.forEach(r => {
    settingByMapelKey[r.mapel_key] = r;
  });

  const headersPtsByMapelKey = {};
  headerRows.forEach(r => {
    const h = mapNilaiHarianHeaderRow(r, kelas);
    if (!headersPtsByMapelKey[r.mapel_key]) headersPtsByMapelKey[r.mapel_key] = [];
    headersPtsByMapelKey[r.mapel_key].push(h);
  });

  const ujianByMapelKey = {};
  ujianRows.forEach(r => {
    const sKey = getStudentStorageKey(r.nisn);
    if (!sKey) return;
    if (!ujianByMapelKey[r.mapel_key]) ujianByMapelKey[r.mapel_key] = {};
    ujianByMapelKey[r.mapel_key][sKey] = parseNullableScore(r.nilai_pts);
  });

  const nilaiPtsByMapel = {};
  metaAll.forEach(m => {
    const namaMapel = m.mapel_db_gtk || m.nama_cetak_pts;
    const mKey = resolveMapelKey(namaMapel, mapelMeta);
    const setting = mapPeriodeSettingRow(settingByMapelKey[mKey], tp, sem, kelas, namaMapel);
    const headersPts = headersPtsByMapelKey[mKey] || [];
    const ujianPtsMap = ujianByMapelKey[mKey] || {};
    const perSiswa = {};

    rosterData.siswa.forEach(s => {
      const sKey = studentKey(s);
      let sumPts = 0;
      let weightPts = 0;
      headersPts.forEach(h => {
        const cell = (detailsByPenilaian[h.idPenilaian] || {})[sKey];
        if (cell && cell.nilaiDipakai !== null) {
          const w = h.bobot > 0 ? h.bobot : 1;
          sumPts += cell.nilaiDipakai * w;
          weightPts += w;
        }
      });
      const rerataHarianPts = weightPts > 0 ? sumPts / weightPts : null;
      const nilaiPts = ujianPtsMap[sKey] !== undefined ? ujianPtsMap[sKey] : null;
      perSiswa[sKey] = computeNilaiRaporPts(setting, rerataHarianPts, nilaiPts);
    });

    nilaiPtsByMapel[m.id_mapel] = perSiswa;
  });

  // Rekap ketidakhadiran (akumulasi pn_absen_rekap, dioverride manual pn_ekskul_wali jika diisi)
  const absenSemMap = {};
  absenRekapRows.forEach(r => {
    const sKey = getStudentStorageKey(r.nisn);
    if (!sKey) return;
    if (!absenSemMap[sKey]) absenSemMap[sKey] = { sakit: 0, izin: 0, alpa: 0, catatanWali: '' };
    absenSemMap[sKey].sakit += parseInt(r.sakit || 0, 10) || 0;
    absenSemMap[sKey].izin += parseInt(r.izin || 0, 10) || 0;
    absenSemMap[sKey].alpa += parseInt(r.alpa || 0, 10) || 0;
  });

  ekskulWaliRows.forEach(r => {
    const sKey = getStudentStorageKey(r.nisn);
    if (!sKey) return;
    if (!absenSemMap[sKey]) absenSemMap[sKey] = { sakit: 0, izin: 0, alpa: 0, catatanWali: '' };
    if (r.sakit_manual !== null && r.sakit_manual !== undefined) {
      absenSemMap[sKey].sakit = parseInt(r.sakit_manual, 10) || 0;
    }
    if (r.izin_manual !== null && r.izin_manual !== undefined) {
      absenSemMap[sKey].izin = parseInt(r.izin_manual, 10) || 0;
    }
    if (r.alpa_manual !== null && r.alpa_manual !== undefined) {
      absenSemMap[sKey].alpa = parseInt(r.alpa_manual, 10) || 0;
    }
    absenSemMap[sKey].catatanWali = String(r.catatan_wali || '').trim();
  });

  const siswaRapor = rosterData.siswa.map(s => {
    const sKey = studentKey(s);
    let totalNilai = 0;
    let mapelTerisi = 0;
    const nilaiMapel = {};

    metaAll.forEach(m => {
      const val = (nilaiPtsByMapel[m.id_mapel] || {})[sKey];
      nilaiMapel[m.id_mapel] = val !== undefined ? val : null;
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
      nilaiMapel,
      totalNilai: mapelTerisi > 0 ? totalNilai : null,
      rataRata: mapelTerisi > 0 ? Math.round((totalNilai / mapelTerisi) * 100) / 100 : null,
      mapelTerisi,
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
    kelas,
    fase,
    opsiRaporFaseA: cfg.opsi_rapor_fase_a || 'DENGAN_ANGKA',
    tempatTanggalPts: cfg.tempat_tanggal_pts || 'Bunga Pasang, 10 Oktober 2026',
    waliKelas: (refGtk.waliKelas && refGtk.waliKelas[kelas]) || {
      nama: '.........................',
      nip: '-'
    },
    kepsek: refGtk.kepsek || {
      nama: '.........................',
      nip: '-',
      jabatan: 'Plt. Kepala Sekolah'
    },
    mapelWajib: metaAll.filter(m => String(m.kategori_pts || 'WAJIB').toUpperCase() === 'WAJIB'),
    mapelPilihan: metaAll.filter(m => String(m.kategori_pts || '').toUpperCase() === 'PILIHAN'),
    mapelMulok: metaAll.filter(m => String(m.kategori_pts || '').toUpperCase() === 'MULOK'),
    siswa: siswaRapor
  };
}

/**
 * Matriks Progres Setor Nilai (Kelas x Mapel) untuk Dashboard Kepsek / Operator / Guru.
 */
export async function getProgresSetorNilai(tahunPelajaranRaw, semesterRaw, user) {
  const [cfg, metaList] = await Promise.all([
    getConfig(),
    getMapelMeta()
  ]);
  const { tp, sem } = resolveTpSem(tahunPelajaranRaw, semesterRaw, cfg);
  const roster = await getRosterRekonsiliasi(tp);
  const kelasList = roster.kelasList.filter(kls => canViewKelas(user, kls));

  const activeCountByKelas = {};
  const activeKeysByKelas = {};
  kelasList.forEach(kls => {
    const active = roster.siswa.filter(s => s.kelas === kls && s.statusRoster !== 'PINDAH_KELUAR');
    activeCountByKelas[kls] = active.length;
    activeKeysByKelas[kls] = new Set(active.map(studentKey));
  });

  // Bulk fetch per tabel untuk satu periode (3 query paralel)
  const [settingRows, ujianRows, headerRows] = await Promise.all([
    dbSelect('pn_periode_setting', {
      select: 'kelas,mapel_key,mapel,mode_pts,dikunci_admin',
      tahun_pelajaran: eq(tp),
      semester: eq(sem)
    }),
    dbSelect('pn_ujian_periode', {
      select: 'kelas,mapel_key,mapel,nisn,nilai_pts,nilai_sas',
      tahun_pelajaran: eq(tp),
      semester: eq(sem)
    }),
    dbSelect('pn_nilai_harian_header', {
      select: 'kelas,mapel_key,mapel',
      tahun_pelajaran: eq(tp),
      semester: eq(sem)
    })
  ]);

  const idMapelByKey = new Map();
  metaList.forEach(m => {
    const mKey = resolveMapelKey(m.mapel_db_gtk || m.nama_cetak_pts, metaList);
    idMapelByKey.set(mKey, m.id_mapel);
  });

  const resolveIdMapel = (mapelKey, mapelName) => {
    if (mapelKey && idMapelByKey.has(mapelKey)) return idMapelByKey.get(mapelKey);
    const resolved = resolveMapelKey(mapelName || mapelKey, metaList);
    if (idMapelByKey.has(resolved)) return idMapelByKey.get(resolved);
    return mapelKey || normalizeMapelKey(mapelName);
  };

  const lockMap = {};
  settingRows.forEach(r => {
    const kls = normalizeKelas(r.kelas);
    const mKey = r.mapel_key || resolveMapelKey(r.mapel, metaList);
    lockMap[`${kls}|${mKey}`] = {
      modePts: r.mode_pts || 'MODE_2_GABUNGAN',
      dikunciAdmin: Boolean(r.dikunci_admin)
    };
  });

  const ptsFilledCount = {};
  const sasFilledCount = {};
  ujianRows.forEach(r => {
    const kls = normalizeKelas(r.kelas);
    const setKeys = activeKeysByKelas[kls];
    if (!setKeys) return;
    const sKey = getStudentStorageKey(r.nisn);
    if (!setKeys.has(sKey)) return;

    const idM = resolveIdMapel(r.mapel_key, r.mapel);
    const comp = `${kls}|${idM}`;

    if (parseNullableScore(r.nilai_pts) !== null) {
      ptsFilledCount[comp] = (ptsFilledCount[comp] || 0) + 1;
    }
    if (parseNullableScore(r.nilai_sas) !== null) {
      sasFilledCount[comp] = (sasFilledCount[comp] || 0) + 1;
    }
  });

  const harianColCount = {};
  headerRows.forEach(r => {
    const kls = normalizeKelas(r.kelas);
    if (!activeKeysByKelas[kls]) return;
    const idM = resolveIdMapel(r.mapel_key, r.mapel);
    const comp = `${kls}|${idM}`;
    harianColCount[comp] = (harianColCount[comp] || 0) + 1;
  });

  const matrix = kelasList.map(kls => {
    const totalSiswa = activeCountByKelas[kls] || 0;
    const perMapel = metaList.map(m => {
      const comp = `${kls}|${m.id_mapel}`;
      const mKey = resolveMapelKey(m.mapel_db_gtk || m.nama_cetak_pts, metaList);
      const lockInfo = lockMap[`${kls}|${mKey}`] || {};
      const jmlPts = ptsFilledCount[comp] || 0;
      const jmlSas = sasFilledCount[comp] || 0;
      const jmlKolomHarian = harianColCount[comp] || 0;

      return {
        idMapel: m.id_mapel,
        namaMapel: m.nama_cetak_pts,
        kategori: m.kategori_pts,
        totalSiswa,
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
      totalSiswa,
      mapel: perMapel
    };
  });

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelasList,
    mapelMeta: metaList,
    matrix
  };
}
