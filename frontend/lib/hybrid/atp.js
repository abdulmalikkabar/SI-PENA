import { ApiError, dbDelete, dbSelect, dbSelectOne, dbUpsert, eq } from './db.js';
import { getConfig, getMapelMeta } from './roster.js';
import { assertEditMapel, assertViewKelas } from './authKalender.js';
import { getJadwalAcuanMapel } from './administrasi.js';
import {
  getFaseByKelas,
  isSameMapel,
  makeId,
  normalizeKelas,
  normalizeTahunPelajaran,
  resolveMapelKey
} from './utils.js';
import {
  applySafeTypoFix,
  auditAtpVsJadwal,
  deduplicateAtpForMasterTp,
  findDuplicateMasterTpIds,
  naturalCompareNoAtp,
  normalizeNoAtp,
  normalizeSemesterRoman,
  rebalanceAtpJpToTarget
} from '../atpEngine.js';
import { extractTingkatKelas } from '../jadwalEngine.js';

const JENIS_ATP = 'MASTER_ATP';

function parsePayload(val) {
  if (val && typeof val === 'object') return val;
  try { return JSON.parse(String(val || '{}')); } catch { return {}; }
}

function rowToAtp(r) {
  const p = parsePayload(r.payload);
  return {
    id: r.id,
    tahunPelajaran: r.tahun_pelajaran,
    semester: normalizeSemesterRoman(r.semester),
    kelas: normalizeKelas(r.kelas),
    fase: p.fase || getFaseByKelas(r.kelas),
    mapel: r.mapel || '',
    mapelKey: r.mapel_key || '',
    noAtp: String(p.noAtp || '').trim(),
    tp: String(p.tp || '').trim(),
    kktp: String(p.kktp || '').trim(),
    materi: String(p.materi || '').trim(),
    subMateri: String(p.subMateri || '').trim(),
    alokasiJp: Math.max(1, parseInt(p.alokasiJp || 2, 10) || 2),
    dimensiProfil: String(p.dimensiProfil || '').trim(),
    memahami: String(p.memahami || '').trim(),
    mengaplikasi: String(p.mengaplikasi || '').trim(),
    merefleksi: String(p.merefleksi || '').trim(),
    asesmenAwal: String(p.asesmenAwal || '').trim(),
    asesmenFormatif: String(p.asesmenFormatif || '').trim(),
    asesmenSumatif: String(p.asesmenSumatif || '').trim(),
    sumberBelajar: String(p.sumberBelajar || '').trim(),
    capaianPembelajaran: String(p.capaianPembelajaran || '').trim(),
    cpId: String(p.cpId || '').trim(),
    statusValidasi: String(p.statusValidasi || 'SIAP').trim().toUpperCase(),
    urutan: Number(p.urutan || 0),
    updatedAt: r.updated_at || ''
  };
}

export async function getAtpList(params = {}, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(params.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = params.semester ? normalizeSemesterRoman(params.semester) : '';
  const kelas = assertViewKelas(user, params.kelas);
  const mapel = String(params.mapel || '').trim();
  const mapelKey = mapel ? resolveMapelKey(mapel, mapelMeta) : '';

  const query = {
    jenis_dok: eq(JENIS_ATP),
    tahun_pelajaran: eq(tp),
    kelas: eq(kelas)
  };
  if (sem) query.semester = eq(sem);
  if (mapelKey) query.mapel_key = eq(mapelKey);

  const [rows, jadwalAcuan] = await Promise.all([
    dbSelect('pn_rpp_prota_promes', query),
    getJadwalAcuanMapel(kelas, tp)
  ]);

  const items = rows
    .map(rowToAtp)
    .filter(item => !mapel || isSameMapel(item.mapel, mapel, mapelMeta))
    .sort((a, b) => a.semester.localeCompare(b.semester) || naturalCompareNoAtp(a.noAtp, b.noAtp));

  const matchedMapelAcuan = (jadwalAcuan?.mapelAcuan || []).find(m =>
    mapel && isSameMapel(m.mapel, mapel, mapelMeta)
  ) || null;

  const audit = mapel && sem ? auditAtpVsJadwal(items, matchedMapelAcuan, sem) : null;

  return {
    tahunPelajaran: tp,
    semester: sem || 'ALL',
    kelas,
    fase: getFaseByKelas(kelas),
    mapel,
    items,
    jadwalMapelAcuan: matchedMapelAcuan,
    audit
  };
}

export async function saveAtpBatch(payload = {}, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const fallbackSem = normalizeSemesterRoman(payload.semester || cfg.semester_aktif || 'I');
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  if (!kelas || !mapel) throw new ApiError('Kelas dan mata pelajaran wajib dipilih.', 'INVALID_INPUT', 400);

  await assertEditMapel(user, kelas, mapel);

  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) throw new ApiError('Daftar ATP yang akan disimpan kosong.', 'INVALID_INPUT', 400);

  const mapelKey = resolveMapelKey(mapel, mapelMeta);
  const existingRows = await dbSelect('pn_rpp_prota_promes', {
    jenis_dok: eq(JENIS_ATP),
    tahun_pelajaran: eq(tp),
    kelas: eq(kelas),
    mapel_key: eq(mapelKey)
  });

  const existingBySemNo = new Map();
  existingRows.forEach(r => {
    const p = parsePayload(r.payload);
    const semKey = normalizeSemesterRoman(r.semester);
    const key = String(p.noAtp || '').trim().toUpperCase();
    if (key) existingBySemNo.set(`${semKey}::${key}`, r.id);
  });

  const nowIso = new Date().toISOString();
  const actor = String((user?.nip && user.nip !== '-' ? user.nip : user?.idGtk) || 'SYSTEM');
  const fase = getFaseByKelas(kelas);

  const toUpsert = [];
  const bySemester = { I: 0, II: 0 };
  items.forEach((it, idx) => {
    const noAtp = normalizeNoAtp(it.noAtp) || `TP-${idx + 1}`;
    const tpText = applySafeTypoFix(it.tp);
    if (!tpText) return;
    const itemSem = normalizeSemesterRoman(it.semester || fallbackSem);
    const materi = applySafeTypoFix(it.materi);
    const existingId = String(it.id || '').trim() || existingBySemNo.get(`${itemSem}::${noAtp.toUpperCase()}`) || makeId('ATP');

    bySemester[itemSem] = (bySemester[itemSem] || 0) + 1;
    toUpsert.push({
      id: existingId,
      jenis_dok: JENIS_ATP,
      tahun_pelajaran: tp,
      semester: itemSem,
      kelas,
      mapel_key: mapelKey,
      mapel,
      nip_guru: actor,
      judul: `${noAtp}${materi ? ' - ' + materi.slice(0, 80) : ''}`,
      payload: {
        noAtp,
        fase,
        tp: tpText,
        kktp: applySafeTypoFix(it.kktp),
        materi,
        subMateri: applySafeTypoFix(it.subMateri),
        alokasiJp: Math.max(1, parseInt(it.alokasiJp || 2, 10) || 2),
        dimensiProfil: applySafeTypoFix(it.dimensiProfil),
        memahami: applySafeTypoFix(it.memahami),
        mengaplikasi: applySafeTypoFix(it.mengaplikasi),
        merefleksi: applySafeTypoFix(it.merefleksi),
        asesmenAwal: applySafeTypoFix(it.asesmenAwal),
        asesmenFormatif: applySafeTypoFix(it.asesmenFormatif),
        asesmenSumatif: applySafeTypoFix(it.asesmenSumatif),
        sumberBelajar: applySafeTypoFix(it.sumberBelajar),
        capaianPembelajaran: applySafeTypoFix(it.capaianPembelajaran),
        cpId: String(it.cpId || '').trim(),
        statusValidasi: String(it.statusValidasi || 'SIAP').trim().toUpperCase(),
        urutan: Number(it.urutan || idx + 1)
      },
      updated_at: nowIso
    });
  });

  if (toUpsert.length > 0) {
    await dbUpsert('pn_rpp_prota_promes', toUpsert, { onConflict: 'id' });
  }

  return { saved: toUpsert.length, bySemester };
}

export async function deleteAtpItem(idRaw, user) {
  const id = String(idRaw || '').trim();
  if (!id) throw new ApiError('ID ATP wajib diisi.', 'INVALID_INPUT', 400);
  const row = await dbSelectOne('pn_rpp_prota_promes', { id: eq(id) });
  if (!row || row.jenis_dok !== JENIS_ATP) return { deleted: 0 };
  await assertEditMapel(user, row.kelas, row.mapel);
  await dbDelete('pn_rpp_prota_promes', { id: eq(id) });
  return { deleted: 1 };
}

export async function rebalanceAtpJpFromJadwal(payload = {}, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = normalizeSemesterRoman(payload.semester || cfg.semester_aktif || 'I');
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  await assertEditMapel(user, kelas, mapel);

  const data = await getAtpList({ tahunPelajaran: tp, semester: sem, kelas, mapel }, user);
  if (!data.items.length) throw new ApiError('Belum ada data ATP pada semester ini.', 'INVALID_INPUT', 400);
  if (!data.audit?.hasSchedule || data.audit.targetJp < 1) {
    throw new ApiError('Jadwal Pelajaran untuk mapel ini belum tersimpan atau target JP efektif bernilai 0.', 'INVALID_INPUT', 400);
  }

  const adjusted = rebalanceAtpJpToTarget(data.items, data.audit.targetJp, data.audit.polaPertemuan);
  await saveAtpBatch({ tahunPelajaran: tp, semester: sem, kelas, mapel, items: adjusted }, user);
  return { adjusted: adjusted.length, targetJp: data.audit.targetJp };
}

export async function copyAtpFromParallelClass(payload = {}, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sourceKelas = normalizeKelas(payload.sourceKelas);
  const targetKelas = normalizeKelas(payload.targetKelas);
  const mapel = String(payload.mapel || '').trim();
  const includeBothSemesters = payload.includeBothSemesters !== false;
  const semSingle = normalizeSemesterRoman(payload.semester || cfg.semester_aktif || 'I');

  if (!sourceKelas || !targetKelas || !mapel) {
    throw new ApiError('Kelas sumber, kelas tujuan, dan mata pelajaran wajib diisi.', 'INVALID_INPUT', 400);
  }
  if (sourceKelas === targetKelas) {
    throw new ApiError('Kelas sumber dan kelas tujuan tidak boleh sama.', 'INVALID_INPUT', 400);
  }
  const srcTingkat = extractTingkatKelas(sourceKelas);
  const tgtTingkat = extractTingkatKelas(targetKelas);
  if (!srcTingkat || srcTingkat !== tgtTingkat) {
    throw new ApiError('Salin ATP hanya diperbolehkan antar kelas paralel pada tingkat yang sama.', 'INVALID_INPUT', 400);
  }

  await assertEditMapel(user, targetKelas, mapel);

  const sems = includeBothSemesters ? ['I', 'II'] : [semSingle];
  const srcRows = await dbSelect('pn_rpp_prota_promes', {
    jenis_dok: eq(JENIS_ATP),
    tahun_pelajaran: eq(tp),
    kelas: eq(sourceKelas)
  });

  const matchedRows = srcRows.filter(
    r => isSameMapel(r.mapel, mapel, mapelMeta) && sems.includes(normalizeSemesterRoman(r.semester))
  );
  if (matchedRows.length === 0) {
    throw new ApiError(`Belum ada Data ATP ${mapel} pada ${sourceKelas} untuk disalin.`, 'NOT_FOUND', 404);
  }

  const bySem = { I: [], II: [] };
  for (const r of matchedRows) {
    const p = parsePayload(r.payload);
    const sem = normalizeSemesterRoman(r.semester);
    bySem[sem].push({
      noAtp: p.noAtp || '',
      semester: sem,
      tp: p.tp || r.judul || '',
      kktp: p.kktp || '',
      materi: p.materi || '',
      subMateri: p.subMateri || '',
      alokasiJp: Math.max(1, parseInt(p.alokasiJp || 2, 10) || 2),
      dimensiProfil: p.dimensiProfil || '',
      memahami: p.memahami || '',
      mengaplikasi: p.mengaplikasi || '',
      merefleksi: p.merefleksi || '',
      asesmenAwal: p.asesmenAwal || '',
      asesmenFormatif: p.asesmenFormatif || '',
      asesmenSumatif: p.asesmenSumatif || '',
      sumberBelajar: p.sumberBelajar || '',
      capaianPembelajaran: p.capaianPembelajaran || ''
    });
  }

  let copiedCount = 0;
  const semestersCopied = [];
  for (const sem of sems) {
    if (bySem[sem].length === 0) continue;
    await saveAtpBatch(
      {
        tahunPelajaran: tp,
        semester: sem,
        kelas: targetKelas,
        mapel,
        items: bySem[sem]
      },
      user
    );
    copiedCount += bySem[sem].length;
    semestersCopied.push(sem);
  }

  return {
    sourceKelas,
    targetKelas,
    mapel,
    copiedCount,
    semestersCopied
  };
}

/**
 * Menyinkronkan Master ATP ke pn_master_tp (menu Penilaian & e-Rapor)
 * TANPA menimpa uuid_tp_row4, kolom_excel, bobot_persen, atau masuk_pts yang sudah ada.
 */
export async function syncAtpToMasterTp(payload = {}, user) {
  const [cfg, mapelMeta] = await Promise.all([getConfig(), getMapelMeta()]);
  const tp = normalizeTahunPelajaran(payload.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = normalizeSemesterRoman(payload.semester || cfg.semester_aktif || 'I');
  const kelas = normalizeKelas(payload.kelas);
  const mapel = String(payload.mapel || '').trim();
  await assertEditMapel(user, kelas, mapel);

  const mapelKey = resolveMapelKey(mapel, mapelMeta);
  const [atpData, existingTpRows] = await Promise.all([
    getAtpList({ tahunPelajaran: tp, semester: sem, kelas, mapel }, user),
    dbSelect('pn_master_tp', {
      tahun_pelajaran: eq(tp),
      semester: eq(sem),
      kelas: eq(kelas),
      mapel_key: eq(mapelKey)
    })
  ]);

  const readyAtps = (atpData.items || []).filter(it => it.statusValidasi !== 'DITOLAK');
  if (readyAtps.length === 0) {
    throw new ApiError('Tidak ada data ATP berstatus SIAP untuk disinkronkan ke Master TP.', 'INVALID_INPUT', 400);
  }

  const uniqueAtps = deduplicateAtpForMasterTp(readyAtps);
  const { canonicalByKode, duplicateIds } = findDuplicateMasterTpIds(existingTpRows);

  const upsertRows = uniqueAtps.map((it, idx) => {
    const existing = canonicalByKode.get(it.noAtp.toUpperCase());
    return {
      id_tp: existing ? existing.id_tp : makeId('TP'),
      tahun_pelajaran: tp,
      semester: sem,
      kelas,
      mapel_key: mapelKey,
      mapel,
      kode_tp: it.noAtp,
      deskripsi_tp: it.tp,
      uuid_tp_row4: existing ? (existing.uuid_tp_row4 || '') : '',
      kolom_excel: existing ? (existing.kolom_excel || '') : '',
      bobot_persen: existing ? Number(existing.bobot_persen || 0) : 0,
      masuk_pts: existing ? Boolean(existing.masuk_pts) : true,
      urutan: idx + 1
    };
  });

  await dbUpsert('pn_master_tp', upsertRows, { onConflict: 'id_tp' });

  for (const dupId of duplicateIds) {
    await dbDelete('pn_master_tp', { id_tp: eq(dupId) });
  }

  return {
    synced: upsertRows.length,
    totalAtpRows: readyAtps.length,
    duplicatesRemoved: duplicateIds.length
  };
}
