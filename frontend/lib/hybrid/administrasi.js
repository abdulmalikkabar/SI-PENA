import { ApiError, dbDelete, dbSelect, dbSelectOne, dbUpsert, eq } from './db.js';
import {
  getStudentStorageKey,
  getTahunAwal,
  isSameMapel,
  makeId,
  normalizeKelas,
  normalizeTahunPelajaran,
  parseTanggalID,
  resolveMapelKey,
  todayWib
} from './utils.js';
import { callGasBridge } from './bridge.js';
import { getConfig, getMapelMeta } from './roster.js';
import { assertEditMapel, assertWaliOrAdmin, canViewKelas, getKalender, hitungEfektifBulan } from './authKalender.js';
import {
  DEFAULT_SHIFT1_SLOTS,
  buildJadwalSummary,
  convertLegacyRowsToGrid,
  extractTingkatKelas,
  gridToLegacyRows,
  hitungJpEfektifMapelDariKalender,
  normalizeJadwalGrid
} from '../jadwalEngine.js';

const DIMENSI_PROFIL_LULUSAN = Object.freeze([
  'Keimanan dan Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi'
]);

function generateDeskripsiKokurikuler(namaSiswa, dimensiKuat, dimensiPenguatan) {
  const nama = String(namaSiswa || 'Peserta didik').trim();
  const kuat = String(dimensiKuat || '').trim();
  const penguatan = String(dimensiPenguatan || '').trim();
  if (!kuat && !penguatan) return '';
  if (kuat && penguatan) {
    return (
      'Dalam kegiatan kokurikuler, ' +
      nama +
      ' menunjukkan perkembangan sangat baik pada dimensi ' +
      kuat +
      ', serta perlu penguatan berkelanjutan pada dimensi ' +
      penguatan +
      '.'
    );
  }
  if (kuat) {
    return (
      'Dalam kegiatan kokurikuler, ' +
      nama +
      ' menunjukkan perkembangan sangat baik dan konsisten pada dimensi ' +
      kuat +
      '.'
    );
  }
  return 'Dalam kegiatan kokurikuler, ' + nama + ' terus dibimbing untuk memperkuat dimensi ' + penguatan + '.';
}

function generateDeskripsiEkskul(namaEkskul, skor) {
  const eks = String(namaEkskul || 'Ekstrakurikuler').trim();
  const n = Number(skor || 0);
  const mapPredikat = {
    4: {
      predikat: 'Sangat Baik',
      teks: 'Sangat aktif, disiplin, dan mampu menjadi teladan dalam kegiatan ' + eks + '.'
    },
    3: {
      predikat: 'Baik',
      teks: 'Aktif mengikuti dan menguasai keterampilan dasar dengan baik dalam kegiatan ' + eks + '.'
    },
    2: {
      predikat: 'Cukup',
      teks: 'Cukup aktif mengikuti kegiatan ' + eks + ', namun masih perlu meningkatkan konsistensi latihan.'
    },
    1: {
      predikat: 'Perlu Bimbingan',
      teks: 'Perlu motivasi dan bimbingan lebih lanjut agar aktif berpartisipasi dalam kegiatan ' + eks + '.'
    }
  };
  return mapPredikat[n] || { predikat: '-', teks: '' };
}

function parseJsonPayload(raw, fallback = {}) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return { raw };
    }
  }
  return fallback;
}

/* ==========================================================================
 * 1. KOKURIKULER — 8 DIMENSI PROFIL LULUSAN (pn_kokurikuler)
 * ========================================================================== */

export async function getKokurikuler(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas(kelasRaw);

  const rows = await dbSelect('pn_kokurikuler', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas)
  });

  const dataMap = {};
  for (const r of rows) {
    const sKey = getStudentStorageKey(r.nisn);
    if (!sKey) continue;
    dataMap[sKey] = {
      dimensiKuat: r.dimensi_kuat || '',
      dimensiPenguatan: r.dimensi_penguatan || '',
      deskripsiFinal: r.deskripsi_final || '',
      updatedAt: r.updated_at || ''
    };
  }

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    daftarDimensi: DIMENSI_PROFIL_LULUSAN,
    items: dataMap
  };
}

export async function saveKokurikulerBatch(payload, user) {
  const body = payload || {};
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(body.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(body.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = await assertWaliOrAdmin(user, body.kelas);

  const now = new Date().toISOString();
  const byKey = new Map();
  let saved = 0;

  for (const it of body.items || []) {
    if (!it) continue;
    const sKey = getStudentStorageKey(it.nisn || it.kunci);
    if (!sKey) continue;
    const kuat = String(it.dimensiKuat || '').trim();
    const penguatan = String(it.dimensiPenguatan || '').trim();
    let deskripsi = String(it.deskripsiFinal || '').trim();
    if (!deskripsi && (kuat || penguatan)) {
      deskripsi = generateDeskripsiKokurikuler(it.nama || it.namaSiswa, kuat, penguatan);
    }

    byKey.set(sKey, {
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      nisn: sKey,
      dimensi_kuat: kuat,
      dimensi_penguatan: penguatan,
      deskripsi_final: deskripsi,
      updated_at: now
    });
    saved++;
  }

  const rows = [...byKey.values()];
  if (rows.length > 0) {
    await dbUpsert('pn_kokurikuler', rows, { onConflict: 'tahun_pelajaran,semester,kelas,nisn' });
  }
  return { saved };
}

/* ==========================================================================
 * 2. EKSTRAKURIKULER & CATATAN WALI KELAS (pn_ekskul_wali)
 * ========================================================================== */

export async function getEkskulWali(kelasRaw, tahunPelajaranRaw, semesterRaw) {
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas(kelasRaw);

  const rows = await dbSelect('pn_ekskul_wali', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas)
  });

  const items = {};
  for (const r of rows) {
    const sKey = getStudentStorageKey(r.nisn);
    if (!sKey) continue;

    let ekskulList = r.ekskul;
    if (typeof ekskulList === 'string') {
      try {
        ekskulList = JSON.parse(ekskulList);
      } catch {
        ekskulList = [];
      }
    }

    items[sKey] = {
      ekskul: Array.isArray(ekskulList) ? ekskulList : [],
      sakitManual:
        r.sakit_manual !== null && r.sakit_manual !== undefined && r.sakit_manual !== ''
          ? Number(r.sakit_manual)
          : null,
      izinManual:
        r.izin_manual !== null && r.izin_manual !== undefined && r.izin_manual !== ''
          ? Number(r.izin_manual)
          : null,
      alpaManual:
        r.alpa_manual !== null && r.alpa_manual !== undefined && r.alpa_manual !== ''
          ? Number(r.alpa_manual)
          : null,
      catatanWali: r.catatan_wali || '',
      updatedAt: r.updated_at || ''
    };
  }

  return { tahunPelajaran: tp, semester: sem, kelas, items };
}

export async function saveEkskulWaliBatch(payload, user) {
  const body = payload || {};
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(body.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(body.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = await assertWaliOrAdmin(user, body.kelas);

  const now = new Date().toISOString();
  const byKey = new Map();
  let saved = 0;

  for (const it of body.items || []) {
    if (!it) continue;
    const sKey = getStudentStorageKey(it.nisn || it.kunci);
    if (!sKey) continue;

    const rawEkskul = Array.isArray(it.ekskul) ? it.ekskul : [];
    const normalizedEkskul = rawEkskul
      .filter(e => e && String(e.nama || '').trim())
      .map(e => {
        const skor = Math.min(4, Math.max(1, parseInt(e.skor || 3, 10) || 3));
        const gen = generateDeskripsiEkskul(e.nama, skor);
        return {
          nama: String(e.nama).trim(),
          skor,
          predikat: gen.predikat,
          deskripsi: String(e.deskripsi || '').trim() || gen.teks
        };
      });

    const sMan =
      it.sakitManual !== undefined && it.sakitManual !== null && it.sakitManual !== ''
        ? Math.max(0, parseInt(it.sakitManual, 10) || 0)
        : null;
    const iMan =
      it.izinManual !== undefined && it.izinManual !== null && it.izinManual !== ''
        ? Math.max(0, parseInt(it.izinManual, 10) || 0)
        : null;
    const aMan =
      it.alpaManual !== undefined && it.alpaManual !== null && it.alpaManual !== ''
        ? Math.max(0, parseInt(it.alpaManual, 10) || 0)
        : null;

    byKey.set(sKey, {
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      nisn: sKey,
      ekskul: normalizedEkskul,
      sakit_manual: sMan,
      izin_manual: iMan,
      alpa_manual: aMan,
      catatan_wali: String(it.catatanWali || '').trim(),
      updated_at: now
    });
    saved++;
  }

  const rows = [...byKey.values()];
  if (rows.length > 0) {
    await dbUpsert('pn_ekskul_wali', rows, { onConflict: 'tahun_pelajaran,semester,kelas,nisn' });
  }
  return { saved };
}

/* ==========================================================================
 * 3. PORTOFOLIO KARYA SISWA + UPLOAD GOOGLE DRIVE (pn_portofolio)
 * ========================================================================== */

export async function getPortofolio(kelasRaw, mapelRaw, tahunPelajaranRaw, semesterRaw) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas(kelasRaw);
  const mapel = mapelRaw ? String(mapelRaw).trim() : '';

  const rows = await dbSelect('pn_portofolio', {
    tahun_pelajaran: eq(tp),
    semester: eq(sem),
    kelas: eq(kelas)
  });

  return rows
    .filter(r => !mapel || isSameMapel(r.mapel, mapel, mapelMeta))
    .map(r => ({
      id: r.id,
      tanggal: parseTanggalID(r.tanggal) || String(r.tanggal || ''),
      tahunPelajaran: r.tahun_pelajaran,
      semester: r.semester,
      kelas: normalizeKelas(r.kelas),
      mapel: r.mapel || '',
      nisn: getStudentStorageKey(r.nisn),
      judulKarya: r.judul_karya || '',
      fileIdDrive: r.file_id_drive || '',
      refleksiGuru: r.refleksi_guru || ''
    }));
}

export async function savePortofolio(item, user) {
  const data = item || {};
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(data.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(data.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas(data.kelas);
  const mapel = String(data.mapel || '').trim();

  if (mapel) {
    await assertEditMapel(user, kelas, mapel);
  } else {
    await assertWaliOrAdmin(user, kelas);
  }

  let fileIdDrive = String(data.fileIdDrive || '').trim();
  const uploadBase64 = data.fileBase64 || data.base64Data;
  if (uploadBase64) {
    const uploaded = await callGasBridge(
      'uploadDriveFile',
      {
        base64Data: uploadBase64,
        fileName: data.fileName || '',
        mimeType: data.mimeType || 'application/octet-stream',
        folderId: cfg.drive_folder_portofolio_id || ''
      },
      30000
    );
    fileIdDrive = String(uploaded?.fileId || '').trim();
  }

  const rawId = String(data.id || '').trim();
  const existing = rawId ? await dbSelectOne('pn_portofolio', { id: eq(rawId), select: 'id' }) : null;
  const id = rawId || makeId('PRT');
  const mapelKey = mapel ? resolveMapelKey(mapel, mapelMeta) : '';

  await dbUpsert(
    'pn_portofolio',
    {
      id,
      tanggal: parseTanggalID(data.tanggal) || todayWib(),
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      mapel_key: mapelKey,
      mapel,
      nisn: getStudentStorageKey(data.nisn || data.kunci),
      judul_karya: String(data.judulKarya || '').trim(),
      file_id_drive: fileIdDrive,
      refleksi_guru: String(data.refleksiGuru || '').trim(),
      updated_at: new Date().toISOString()
    },
    { onConflict: 'id' }
  );

  return { id, fileIdDrive, status: existing ? 'updated' : 'created' };
}

export async function deletePortofolio(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new ApiError('ID portofolio wajib diisi.', 'INVALID_INPUT', 400);

  const row = await dbSelectOne('pn_portofolio', { id: eq(id) });
  if (!row) return { deleted: 0 };

  if (row.mapel) {
    await assertEditMapel(user, row.kelas, row.mapel);
  } else {
    await assertWaliOrAdmin(user, row.kelas);
  }

  await dbDelete('pn_portofolio', { id: eq(id) });
  return { deleted: 1 };
}

/* ==========================================================================
 * 4. RAK ADMINISTRASI PEMBELAJARAN (pn_rpp_prota_promes)
 * ========================================================================== */

export async function getDokumenPembelajaran(params, user) {
  const filters = params || {};
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(filters.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = filters.semester ? String(filters.semester).trim().toUpperCase() : '';
  const jenis = filters.jenisDok ? String(filters.jenisDok).trim().toUpperCase() : '';
  const kelas = filters.kelas ? normalizeKelas(filters.kelas) : '';
  const mapel = filters.mapel ? String(filters.mapel).trim() : '';

  const query = {};
  if (tp) query.tahun_pelajaran = eq(tp);
  if (sem) query.semester = eq(sem);
  if (jenis) query.jenis_dok = eq(jenis);
  if (kelas) query.kelas = eq(kelas);

  const rows = await dbSelect('pn_rpp_prota_promes', query);
  const out = [];

  for (const r of rows) {
    const klsRow = normalizeKelas(r.kelas);
    if (!(await canViewKelas(user, klsRow))) continue;
    if (r.jenis_dok === 'MASTER_ATP') continue;
    if (mapel && !isSameMapel(r.mapel, mapel, mapelMeta)) continue;

    out.push({
      id: r.id,
      jenisDok: r.jenis_dok,
      tahunPelajaran: r.tahun_pelajaran,
      semester: r.semester,
      kelas: klsRow,
      mapel: r.mapel || '',
      nipGuru: r.nip_guru || '',
      judul: r.judul || '',
      payload: parseJsonPayload(r.payload, {}),
      updatedAt: r.updated_at || ''
    });
  }

  return out;
}

export async function saveDokumenPembelajaran(item, user) {
  const data = item || {};
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(data.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(data.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const kelas = normalizeKelas(data.kelas);
  const mapel = String(data.mapel || '').trim();
  const jenisDok = String(data.jenisDok || 'MODUL_AJAR').trim().toUpperCase();

  await assertEditMapel(user, kelas, mapel);

  const rawId = String(data.id || '').trim();
  const existing = rawId ? await dbSelectOne('pn_rpp_prota_promes', { id: eq(rawId), select: 'id' }) : null;
  const id = rawId || makeId('DOK');

  await dbUpsert(
    'pn_rpp_prota_promes',
    {
      id,
      jenis_dok: jenisDok,
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      mapel_key: resolveMapelKey(mapel, mapelMeta),
      mapel,
      nip_guru: String(data.nipGuru || (user?.nip && user.nip !== '-' ? user.nip : user?.idGtk || '')),
      judul: String(data.judul || jenisDok).trim(),
      payload: parseJsonPayload(data.payload, {}),
      updated_at: new Date().toISOString()
    },
    { onConflict: 'id' }
  );

  return { id, status: existing ? 'updated' : 'created' };
}

export async function deleteDokumenPembelajaran(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new ApiError('ID dokumen wajib diisi.', 'INVALID_INPUT', 400);

  const row = await dbSelectOne('pn_rpp_prota_promes', { id: eq(id) });
  if (!row) return { deleted: 0 };

  await assertEditMapel(user, row.kelas, row.mapel);
  await dbDelete('pn_rpp_prota_promes', { id: eq(id) });
  return { deleted: 1 };
}

function replaceKelasInText(text, sourceKelas, targetKelas) {
  if (typeof text !== 'string' || !text) return text;
  const escaped = sourceKelas.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(escaped, 'gi'), targetKelas);
}

function clonePayloadForTargetClass(obj, sourceKelas, targetKelas, user) {
  if (typeof obj === 'string') return replaceKelasInText(obj, sourceKelas, targetKelas);
  if (Array.isArray(obj)) return obj.map(v => clonePayloadForTargetClass(v, sourceKelas, targetKelas, user));
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'penyusun' || k === 'namaGuru' || k === 'guruPengampu') {
      out[k] = user?.nama || v;
    } else if (k === 'nipPenyusun' || k === 'nipGuru') {
      out[k] = (user?.nip && user.nip !== '-' ? user.nip : (user?.idGtk || v));
    } else if (k === 'kelas') {
      out[k] = targetKelas;
    } else {
      out[k] = clonePayloadForTargetClass(v, sourceKelas, targetKelas, user);
    }
  }
  return out;
}

export async function copyDokumenFromParallelClass(payload = {}, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(payload.semester || cfg.semester_aktif || 'I').trim().toUpperCase();
  const sourceKelas = normalizeKelas(payload.sourceKelas);
  const targetKelas = normalizeKelas(payload.targetKelas);
  const mapelFilter = String(payload.mapel || '').trim();
  const jenisFilter = String(payload.jenisDok || '').trim().toUpperCase();

  if (!sourceKelas || !targetKelas) {
    throw new ApiError('Kelas sumber dan kelas tujuan wajib diisi.', 'INVALID_INPUT', 400);
  }
  if (sourceKelas === targetKelas) {
    throw new ApiError('Kelas sumber dan kelas tujuan tidak boleh sama.', 'INVALID_INPUT', 400);
  }
  const srcTingkat = extractTingkatKelas(sourceKelas);
  const tgtTingkat = extractTingkatKelas(targetKelas);
  if (!srcTingkat || srcTingkat !== tgtTingkat) {
    throw new ApiError('Salin perangkat ajar hanya diperbolehkan antar kelas paralel pada tingkat yang sama.', 'INVALID_INPUT', 400);
  }

  const [srcRows, existingTgtRows] = await Promise.all([
    dbSelect('pn_rpp_prota_promes', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(sourceKelas)
    }),
    dbSelect('pn_rpp_prota_promes', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(targetKelas)
    })
  ]);

  const candidates = srcRows.filter((r) => {
    if (r.jenis_dok === 'MASTER_ATP') return false;
    if (jenisFilter && String(r.jenis_dok || '').toUpperCase() !== jenisFilter) return false;
    if (mapelFilter && !isSameMapel(r.mapel, mapelFilter, mapelMeta)) return false;
    return true;
  });

  if (candidates.length === 0) {
    throw new ApiError(`Belum ada perangkat ajar pada ${sourceKelas} (Semester ${sem}) yang cocok untuk disalin.`, 'NOT_FOUND', 404);
  }

  const existingTitleSet = new Set(
    existingTgtRows
      .filter(r => r.jenis_dok !== 'MASTER_ATP')
      .map(r => `${String(r.jenis_dok || '').toUpperCase()}::${String(r.mapel || '').toLowerCase()}::${String(r.judul || '').trim().toLowerCase()}`)
  );

  const nipTarget = String(user?.nip && user.nip !== '-' ? user.nip : user?.idGtk || '');
  const now = new Date().toISOString();
  const toInsert = [];
  let skippedCount = 0;

  for (const r of candidates) {
    await assertEditMapel(user, targetKelas, r.mapel || mapelFilter);
    const newJudul = replaceKelasInText(String(r.judul || r.jenis_dok).trim(), sourceKelas, targetKelas);
    const dupKey = `${String(r.jenis_dok || '').toUpperCase()}::${String(r.mapel || '').toLowerCase()}::${newJudul.toLowerCase()}`;
    if (existingTitleSet.has(dupKey)) {
      skippedCount++;
      continue;
    }
    existingTitleSet.add(dupKey);
    const clonedPayload = clonePayloadForTargetClass(parseJsonPayload(r.payload, {}), sourceKelas, targetKelas, user);
    toInsert.push({
      id: makeId('DOK'),
      jenis_dok: r.jenis_dok,
      tahun_pelajaran: tp,
      semester: sem,
      kelas: targetKelas,
      mapel_key: r.mapel_key || resolveMapelKey(r.mapel, mapelMeta),
      mapel: r.mapel || '',
      nip_guru: nipTarget,
      judul: newJudul,
      payload: clonedPayload,
      updated_at: now
    });
  }

  if (toInsert.length > 0) {
    await dbUpsert('pn_rpp_prota_promes', toInsert, { onConflict: 'id' });
  }

  return {
    sourceKelas,
    targetKelas,
    semester: sem,
    copiedCount: toInsert.length,
    skippedCount
  };
}

/* ==========================================================================
 * 5. JADWAL PELAJARAN & JADWAL PIKET 6 HARI (pn_jadwal_piket)
 * ========================================================================== */

export async function getJadwalPiket(kelasRaw, tahunPelajaranRaw) {
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const kelas = normalizeKelas(kelasRaw);

  const out = { JADWAL_PELAJARAN: null, JADWAL_PIKET: null };
  const rows = await dbSelect('pn_jadwal_piket', {
    tahun_pelajaran: eq(tp),
    kelas: eq(kelas)
  });

  for (const r of rows) {
    const jenis = String(r.jenis || '').trim().toUpperCase();
    out[jenis] = {
      jenis,
      payload: parseJsonPayload(r.payload, {}),
      updatedAt: r.updated_at || ''
    };
  }

  return out;
}

export async function saveJadwalPiket(payload, user) {
  const body = payload || {};
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(body.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const kelas = await assertWaliOrAdmin(user, body.kelas);
  const jenis = String(body.jenis || 'JADWAL_PELAJARAN').trim().toUpperCase();

  const existing = await dbSelectOne('pn_jadwal_piket', {
    tahun_pelajaran: eq(tp),
    kelas: eq(kelas),
    jenis: eq(jenis),
    select: 'jenis'
  });

  let parsedPayload = parseJsonPayload(body.payload, {});
  if (jenis === 'JADWAL_PELAJARAN' && parsedPayload && parsedPayload.grid) {
    const slots = Array.isArray(parsedPayload.shift1Slots) && parsedPayload.shift1Slots.length
      ? parsedPayload.shift1Slots
      : DEFAULT_SHIFT1_SLOTS;
    const grid = normalizeJadwalGrid(parsedPayload.grid, slots);
    const rekap = buildJadwalSummary(grid, kelas, slots);
    parsedPayload = {
      ...parsedPayload,
      version: 2,
      shift1Slots: slots,
      grid,
      rows: gridToLegacyRows(grid, slots),
      rekap
    };
  }

  await dbUpsert(
    'pn_jadwal_piket',
    {
      tahun_pelajaran: tp,
      kelas,
      jenis,
      payload: parsedPayload,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'tahun_pelajaran,kelas,jenis' }
  );

  return { kelas, jenis, status: existing ? 'updated' : 'created', rekap: parsedPayload.rekap || null };
}

export async function getJadwalAcuanMapel(kelasRaw, tahunPelajaranRaw) {
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const kelas = normalizeKelas(kelasRaw);
  const tahunAwal = getTahunAwal(tp);

  const [jadwalRow, kalenderItems] = await Promise.all([
    dbSelectOne('pn_jadwal_piket', {
      tahun_pelajaran: eq(tp),
      kelas: eq(kelas),
      jenis: eq('JADWAL_PELAJARAN')
    }),
    getKalender(tp)
  ]);

  const detailHariSem1 = [];
  for (const m of [7, 8, 9, 10, 11, 12]) {
    const b = hitungEfektifBulan(tahunAwal, m, kalenderItems, kelas);
    detailHariSem1.push(...b.detailHari);
  }
  const detailHariSem2 = [];
  for (const m of [1, 2, 3, 4, 5, 6]) {
    const b = hitungEfektifBulan(tahunAwal + 1, m, kalenderItems, kelas);
    detailHariSem2.push(...b.detailHari);
  }

  if (!jadwalRow) {
    return { found: false, tahunPelajaran: tp, kelas, rekap: null, mapelAcuan: [], kokurikulerAcuan: null };
  }

  const payload = parseJsonPayload(jadwalRow.payload, {});
  const slots = Array.isArray(payload.shift1Slots) && payload.shift1Slots.length
    ? payload.shift1Slots
    : DEFAULT_SHIFT1_SLOTS;
  const grid = payload.grid
    ? normalizeJadwalGrid(payload.grid, slots)
    : convertLegacyRowsToGrid(payload.rows || [], slots);
  const rekap = buildJadwalSummary(grid, kelas, slots);

  const mapelAcuan = rekap.mapelList.map(mc => ({
    ...mc,
    ...hitungJpEfektifMapelDariKalender(mc, detailHariSem1, detailHariSem2)
  }));
  const kokurikulerAcuan = {
    ...rekap.kokurikuler,
    ...hitungJpEfektifMapelDariKalender(rekap.kokurikuler, detailHariSem1, detailHariSem2)
  };

  return {
    found: true,
    tahunPelajaran: tp,
    kelas,
    rekap,
    mapelAcuan,
    kokurikulerAcuan,
    updatedAt: jadwalRow.updated_at || ''
  };
}

/* ==========================================================================
 * 6. INVENTARIS RUANG KELAS (pn_inventaris_kelas)
 * ========================================================================== */

export async function getInventarisKelas(kelasRaw, tahunPelajaranRaw) {
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const kelas = normalizeKelas(kelasRaw);

  const rows = await dbSelect('pn_inventaris_kelas', {
    tahun_pelajaran: eq(tp),
    kelas: eq(kelas)
  });

  return rows.map(r => ({
    id: r.id,
    tahunPelajaran: r.tahun_pelajaran,
    kelas: normalizeKelas(r.kelas),
    namaBarang: r.nama_barang || '',
    jumlah: Number(r.jumlah || 0),
    kondisiBaik: Number(r.kondisi_baik || 0),
    kondisiRusakRingan: Number(r.kondisi_rusak_ringan || 0),
    kondisiRusakBerat: Number(r.kondisi_rusak_berat || 0),
    keterangan: r.keterangan || ''
  }));
}

export async function saveInventarisBatch(payload, user) {
  const body = payload || {};
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(body.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const kelas = await assertWaliOrAdmin(user, body.kelas);

  await dbDelete('pn_inventaris_kelas', {
    tahun_pelajaran: eq(tp),
    kelas: eq(kelas)
  });

  const now = new Date().toISOString();
  const byId = new Map();
  let saved = 0;

  for (const it of body.items || []) {
    if (!it) continue;
    const nama = String(it.namaBarang || '').trim();
    if (!nama) continue;

    const baik = Math.max(0, parseInt(it.kondisiBaik || 0, 10) || 0);
    const ringan = Math.max(0, parseInt(it.kondisiRusakRingan || 0, 10) || 0);
    const berat = Math.max(0, parseInt(it.kondisiRusakBerat || 0, 10) || 0);
    const jml =
      it.jumlah !== undefined && it.jumlah !== null && it.jumlah !== ''
        ? Math.max(0, parseInt(it.jumlah, 10) || 0)
        : baik + ringan + berat;
    const id = String(it.id || '').trim() || makeId('INV');

    byId.set(id, {
      id,
      tahun_pelajaran: tp,
      kelas,
      nama_barang: nama,
      jumlah: jml,
      kondisi_baik: baik,
      kondisi_rusak_ringan: ringan,
      kondisi_rusak_berat: berat,
      keterangan: String(it.keterangan || '').trim(),
      updated_at: now
    });
    saved++;
  }

  const rows = [...byId.values()];
  if (rows.length > 0) {
    await dbUpsert('pn_inventaris_kelas', rows, { onConflict: 'id' });
  }
  return { saved };
}
