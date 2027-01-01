import { ApiError, dbSelect, dbSelectOne, dbUpsert, eq } from './db.js';
import { expandKelasList, inferMapelFromRoleText } from '../mapelAccess.js';
import {
  getDaysInMonth,
  getDefaultTingkatMapel,
  getFaseByKelas,
  getTahunAwal,
  normalizeKelas,
  normalizeNamaKey,
  normalizeNip,
  normalizeNisn,
  normalizeTahunPelajaran,
  parseTanggalID,
  sortKelas,
  splitConfigList,
  splitMapel
} from './utils.js';

const SISWA_HEADER_NOISE = Object.freeze([
  'NAMA', 'NAMA SISWA', 'NAMA PESERTA DIDIK', 'NAMA LENGKAP', '(2)', '(4)', '2', '4'
]);

const GTK_HEADER_NOISE = Object.freeze([
  'NAMA', 'NAMA LENGKAP', 'NAMA GTK', 'NAMA GURU', 'NAMA PTK', '(2)', '2'
]);

function splitKelas(str) {
  return String(str || '')
    .split(/[\n,;/|]+/)
    .map(s => s.trim())
    .filter(s => s && s !== '-');
}

function slugIdentifier(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export async function getConfig() {
  const rows = await dbSelect('pn_config', { select: 'key,value' });
  const cfg = {};
  for (const r of rows) {
    const k = String(r.key || '').trim();
    if (!k || k.startsWith('ai_key_') || k === 'gas_bridge_url') continue;
    cfg[k] = String(r.value ?? '').trim();
  }
  return cfg;
}

export async function saveConfigBatch(updates) {
  const list = Array.isArray(updates) ? updates : [];
  if (list.length === 0) return getConfig();

  const [existingRows, currentCfg] = await Promise.all([
    dbSelect('pn_config', { select: 'key,keterangan' }),
    getConfig()
  ]);
  const existingKet = new Map();
  for (const r of existingRows) {
    const k = String(r.key || '').trim();
    if (k) existingKet.set(k, String(r.keterangan ?? ''));
  }

  const now = new Date().toISOString();
  const byKey = new Map();
  for (const it of list) {
    const key = String(it?.key || '').trim();
    if (!key || key === 'gas_bridge_url' || key.startsWith('ai_key_')) continue;
    const value = String(it.value !== undefined && it.value !== null ? it.value : '').trim();
    const ket = String(it.keterangan || '').trim();
    byKey.set(key, {
      key,
      value,
      keterangan: ket || existingKet.get(key) || '',
      updated_at: now
    });
  }

  // Jika Tahun Pelajaran berubah, arsipkan snapshot roster TP lama otomatis sebelum berpindah.
  const oldTp = normalizeTahunPelajaran(currentCfg.tahun_pelajaran || '');
  const nextTpEntry = byKey.get('tahun_pelajaran');
  const nextTp = nextTpEntry ? normalizeTahunPelajaran(nextTpEntry.value) : '';
  if (oldTp && nextTp && oldTp !== nextTp) {
    try {
      await archiveSisfoSnapshotForTp(oldTp);
    } catch {
      // Tetap lanjutkan simpan konfigurasi bila snapshot belum tersedia
    }
  }

  const rows = Array.from(byKey.values());
  if (rows.length > 0) {
    await dbUpsert('pn_config', rows, { onConflict: 'key' });
  }
  return getConfig();
}

function parseMapelTingkatMap(rawJson) {
  if (!rawJson) return {};
  try {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeTingkatArray(arr) {
  if (!Array.isArray(arr)) return null;
  return Array.from(
    new Set(arr.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 6))
  ).sort((a, b) => a - b);
}

export async function getMapelMeta() {
  const [rows, tingkatRow] = await Promise.all([
    dbSelect('pn_mapel_meta', { select: '*', order: 'id_mapel.asc' }),
    dbSelectOne('pn_config', { select: 'value', key: eq('mapel_tingkat_json') }).catch(() => null)
  ]);
  const tingkatMap = parseMapelTingkatMap(tingkatRow?.value);

  return rows
    .filter(r => String(r.id_mapel || '').trim())
    .map(r => {
      const id = String(r.id_mapel || '').trim();
      const base = {
        id_mapel: id,
        mapel_db_gtk: String(r.mapel_db_gtk || '').trim(),
        nama_cetak_pts: String(r.nama_cetak_pts || '').trim(),
        kode_nilai_akademik: String(r.kode_nilai_akademik || '').trim(),
        kategori_pts: String(r.kategori_pts || 'WAJIB').trim(),
        urutan_pts: Number(r.urutan_pts ?? 99),
        kode_mapel_d2: String(r.kode_mapel_d2 || '').trim(),
        metode_hitung_default: String(r.metode_hitung_default || 'RATA_RATA').trim(),
        kktp_min: Number(r.kktp_min ?? 70)
      };
      const custom = normalizeTingkatArray(tingkatMap[id]);
      return {
        ...base,
        tingkat_berlaku: custom !== null ? custom : getDefaultTingkatMapel(base)
      };
    });
}

export async function saveMapelMetaBatch(items) {
  const byId = new Map();
  const tingkatMap = {};
  let hasTingkatPayload = false;

  for (const it of items || []) {
    const idMapel = String(it?.id_mapel || '').trim();
    if (!idMapel) continue;
    const urutanNum = Number(it.urutan_pts);
    const kktpNum = Number(it.kktp_min);
    byId.set(idMapel, {
      id_mapel: idMapel,
      mapel_db_gtk: String(it.mapel_db_gtk || '').trim(),
      nama_cetak_pts: String(it.nama_cetak_pts || '').trim(),
      kode_nilai_akademik: String(it.kode_nilai_akademik || '').trim(),
      kategori_pts: String(it.kategori_pts || 'WAJIB').trim() || 'WAJIB',
      urutan_pts: it.urutan_pts !== '' && it.urutan_pts !== null && it.urutan_pts !== undefined && Number.isFinite(urutanNum)
        ? urutanNum
        : 99,
      kode_mapel_d2: String(it.kode_mapel_d2 || '').trim(),
      metode_hitung_default: String(it.metode_hitung_default || 'RATA_RATA').trim() || 'RATA_RATA',
      kktp_min: it.kktp_min !== '' && it.kktp_min !== null && it.kktp_min !== undefined && Number.isFinite(kktpNum)
        ? kktpNum
        : 70
    });
    const normTingkat = normalizeTingkatArray(it.tingkat_berlaku);
    if (normTingkat !== null) {
      tingkatMap[idMapel] = normTingkat;
      hasTingkatPayload = true;
    }
  }

  const rows = Array.from(byId.values());
  if (rows.length > 0) {
    await dbUpsert('pn_mapel_meta', rows, { onConflict: 'id_mapel' });
  }
  if (hasTingkatPayload) {
    await dbUpsert('pn_config', [{
      key: 'mapel_tingkat_json',
      value: JSON.stringify(tingkatMap),
      keterangan: 'Pemetaan tingkat kelas berlaku (1-6) per mata pelajaran',
      updated_at: new Date().toISOString()
    }], { onConflict: 'key' });
  }
  return getMapelMeta();
}

export async function archiveSisfoSnapshotForTp(tahunPelajaranRaw, payloadOverride = null, syncedBy = 'auto-archive') {
  const tpNorm = normalizeTahunPelajaran(tahunPelajaranRaw);
  if (!tpNorm) return null;

  let payload = payloadOverride;
  let actor = syncedBy;
  if (!payload) {
    const latest = await dbSelectOne('sisfo_snapshot', {
      select: 'payload,synced_by',
      key: 'like.master:v1:*',
      order: 'synced_at.desc'
    });
    if (!latest || !latest.payload) return null;
    payload = latest.payload;
    actor = latest.synced_by || syncedBy;
  }

  const archiveKey = `archive:tp:${tpNorm}`;
  await dbUpsert('sisfo_snapshot', [{
    key: archiveKey,
    payload,
    synced_by: actor,
    synced_at: new Date().toISOString()
  }], { onConflict: 'key' });
  return archiveKey;
}

export async function getAvailableTahunPelajaran(activeTpRaw = '') {
  const tpSet = new Set();
  const activeNorm = normalizeTahunPelajaran(activeTpRaw);
  if (activeNorm) tpSet.add(activeNorm);

  const [snapRows, kalRows, nilaiRows] = await Promise.all([
    dbSelect('sisfo_snapshot', { select: 'key', key: 'like.archive:tp:*' }).catch(() => []),
    dbSelect('pn_kalender', { select: 'tahun_pelajaran' }).catch(() => []),
    dbSelect('pn_nilai_harian_header', { select: 'tahun_pelajaran' }).catch(() => [])
  ]);

  for (const r of snapRows) {
    const raw = String(r.key || '').replace(/^archive:tp:/, '');
    const norm = normalizeTahunPelajaran(raw);
    if (norm) tpSet.add(norm);
  }
  for (const r of [...kalRows, ...nilaiRows]) {
    const norm = normalizeTahunPelajaran(r.tahun_pelajaran);
    if (norm) tpSet.add(norm);
  }

  return Array.from(tpSet).sort((a, b) => getTahunAwal(b) - getTahunAwal(a) || b.localeCompare(a));
}

export async function getLatestSisfoSnapshot(tahunPelajaranRaw = '') {
  const tpNorm = normalizeTahunPelajaran(tahunPelajaranRaw);
  if (tpNorm) {
    const archived = await dbSelectOne('sisfo_snapshot', {
      select: 'key,payload,synced_by,synced_at',
      key: eq(`archive:tp:${tpNorm}`)
    });
    if (archived && archived.payload) {
      return archived;
    }
  }

  const row = await dbSelectOne('sisfo_snapshot', {
    select: 'key,payload,synced_by,synced_at',
    key: 'like.master:v1:*',
    order: 'synced_at.desc'
  });
  if (!row || !row.payload) {
    throw new ApiError(
      'Snapshot master SISFO belum tersedia. Silakan lakukan sinkronisasi SISFO terlebih dahulu.',
      'SNAPSHOT_NOT_FOUND',
      503
    );
  }
  return row;
}

export async function getReferensiGtk() {
  const snapshot = await getLatestSisfoSnapshot();
  const rawGtk = Array.isArray(snapshot.payload?.gtk) ? snapshot.payload.gtk : [];

  const guru = [];
  const mapelSet = new Set();
  const waliKelas = {};
  const guruMapelByKelas = {};
  const usedIdGtk = {};
  let kepsek = null;

  for (const g of rawGtk) {
    const nama = String(g?.nama || '').trim();
    if (!nama || GTK_HEADER_NOISE.includes(nama.toUpperCase())) continue;

    const nipRaw = String(g?.nip || '').trim();
    const nipNorm = normalizeNip(g?.nipNorm || nipRaw);
    const jabatan = String(g?.jabatan || '').trim();
    const tugas = String(g?.tugas || '').trim();

    let baseIdGtk = String(g?.idGtk || '').trim() || nipNorm || (`GTK_${slugIdentifier(nama)}`);
    if (usedIdGtk[baseIdGtk]) {
      usedIdGtk[baseIdGtk] += 1;
      baseIdGtk = `${baseIdGtk}_${usedIdGtk[baseIdGtk]}`;
    } else {
      usedIdGtk[baseIdGtk] = 1;
    }

    const rawMapelList = Array.isArray(g?.mapel)
      ? g.mapel.map(m => String(m || '').trim()).filter(m => m && m !== '-')
      : splitMapel(g?.mapel);

    let kelasList = expandKelasList(Array.isArray(g?.kelas) ? g.kelas : splitKelas(g?.kelas));

    const roleText = `${jabatan} ${tugas}`.toUpperCase();
    const mapelList = rawMapelList.length > 0
      ? rawMapelList
      : (!roleText.includes('GURU KELAS') && !roleText.includes('WALI KELAS')
        ? inferMapelFromRoleText(roleText)
        : []);

    if (kelasList.length === 0 && (roleText.includes('WALI KELAS') || roleText.includes('GURU KELAS'))) {
      const mKls = roleText.match(/(?:WALI|GURU)\s+KELAS\s+((?:VI|IV|V|III|II|I|[1-6])(?:\s*[A-Z]\b)?)/i);
      if (mKls) {
        const extracted = normalizeKelas(mKls[1]);
        if (extracted) kelasList = [extracted];
      }
    }

    mapelList.forEach(m => {
      if (m.toUpperCase() !== 'GURU KELAS') mapelSet.add(m);
    });

    if (
      !kepsek &&
      (
        roleText.includes('KEPALA SEKOLAH') ||
        roleText.includes('PLT. KEPALA') ||
        roleText.includes('PLT KEPALA') ||
        roleText.includes('KEPSEK')
      )
    ) {
      kepsek = {
        idGtk: baseIdGtk,
        nama,
        nip: nipRaw || '-',
        jabatan: roleText.includes('PLT') ? 'Plt. Kepala Sekolah' : 'Kepala Sekolah'
      };
    }

    const isWaliCandidate = roleText.includes('GURU KELAS') || roleText.includes('WALI KELAS');
    const isWaliFromSnap = typeof g?.isWali === 'boolean' ? g.isWali : (isWaliCandidate && kelasList.length === 1);
    const waliKelasOf = normalizeKelas(g?.waliKelasOf || (isWaliFromSnap && kelasList.length === 1 ? kelasList[0] : ''));
    const isWali = Boolean(isWaliFromSnap && waliKelasOf);

    if (isWali && !waliKelas[waliKelasOf]) {
      waliKelas[waliKelasOf] = {
        idGtk: baseIdGtk,
        nama,
        nip: nipRaw || '-'
      };
    }

    const isGuruMapel =
      roleText.includes('MAPEL') ||
      roleText.includes('AGAMA') ||
      roleText.includes('PJOK') ||
      roleText.includes('MULOK') ||
      (!isWali && mapelList.length > 0);

    if (isGuruMapel) {
      kelasList.forEach(kls => {
        if (!guruMapelByKelas[kls]) guruMapelByKelas[kls] = [];
        mapelList.forEach(mpl => {
          guruMapelByKelas[kls].push({
            idGtk: baseIdGtk,
            mapel: mpl,
            nama,
            nip: nipRaw || '-'
          });
        });
      });
    }

    guru.push({
      idGtk: baseIdGtk,
      nama,
      nip: nipRaw || '-',
      nipNorm,
      jabatan,
      tugas,
      mapel: mapelList,
      kelas: kelasList.slice().sort(sortKelas),
      isWali,
      waliKelasOf
    });
  }

  return {
    guru,
    mapelUnik: Array.from(mapelSet).sort(),
    waliKelas,
    guruMapelByKelas,
    kepsek
  };
}

function normalizeMutasiEntry(m) {
  const nama = String(m?.nama || '').trim();
  const nisn = normalizeNisn(m?.nisn);
  const kelasBaku = normalizeKelas(m?.kelasBaku || m?.kelas);
  return {
    nama,
    nisn,
    kunci: nisn || (`NAMA|${normalizeNamaKey(nama)}|${kelasBaku}`),
    tglSurat: parseTanggalID(m?.tglSurat),
    noSurat: String(m?.noSurat || '').trim(),
    sekolahTerkait: String(m?.sekolahTerkait || '').trim(),
    kelasBaku,
    status: String(m?.status || '').trim().toUpperCase(),
    jk: String(m?.jk || '').trim().toUpperCase(),
    tahunPelajaran: normalizeTahunPelajaran(m?.tahunPelajaran)
  };
}

export async function getRosterRekonsiliasi(tahunPelajaranRaw = '') {
  const cfg = await getConfig();
  const taAktif = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const [snapshot, overrideRows] = await Promise.all([
    getLatestSisfoSnapshot(taAktif),
    dbSelect('pn_siswa_non_dapodik', { select: '*' })
  ]);
  const awalTa = `${getTahunAwal(taAktif)}-07-01`;
  const statusMasukValid = splitConfigList(cfg.status_masuk_diterima || 'SELESAI')
    .map(s => s.toUpperCase());

  const overrideMap = {};
  for (const r of overrideRows) {
    const key = String(r.kunci_siswa || '').trim();
    if (!key) continue;
    overrideMap[key] = {
      kunciSiswa: key,
      nisnOverride: normalizeNisn(r.nisn),
      namaOverride: String(r.nama || '').trim(),
      kelasOverride: normalizeKelas(r.kelas_baku),
      nisSementara: String(r.nis_sementara || '').trim(),
      jkOverride: String(r.jk_override || '').trim().toUpperCase(),
      aksiOperator: String(r.aksi_operator || '').trim().toUpperCase(),
      catatan: String(r.catatan || '').trim(),
      updatedAt: String(r.updated_at || '').trim()
    };
  }

  const rosterMap = {};
  const kelasSet = new Set();
  const diarsipkanList = [];

  // 1. Siswa Dapodik dari snapshot payload.siswa
  const siswaRows = Array.isArray(snapshot.payload?.siswa) ? snapshot.payload.siswa : [];
  for (const row of siswaRows) {
    const nama = String(row?.nama || '').trim();
    if (!nama || SISWA_HEADER_NOISE.includes(nama.toUpperCase())) continue;

    const nis = String(row?.nis || '').trim();
    const jkRaw = String(row?.jk || '').trim().toUpperCase();
    const nisn = normalizeNisn(row?.nisn);
    const kelas = normalizeKelas(row?.kelas);
    if (kelas) kelasSet.add(kelas);

    const jk = jkRaw.startsWith('L') ? 'L' : (jkRaw.startsWith('P') ? 'P' : '');
    const kunci = nisn || (`NAMA|${normalizeNamaKey(nama)}|${kelas}`);

    rosterMap[kunci] = {
      kunci,
      nisn,
      nis,
      nama,
      jk,
      kelas,
      fase: getFaseByKelas(kelas),
      adaDiDapodik: true,
      statusRoster: 'AKTIF_DAPODIK',
      badge: '',
      peringatanDapodik: '',
      tglMasuk: '',
      tglKeluar: '',
      noSuratMasuk: '',
      noSuratKeluar: '',
      sekolahAsal: '',
      sekolahTujuan: '',
      perluCekNisn: !nisn,
      perluVerifikasi: false,
      catatanOperator: ''
    };
  }

  const findExistingKey = entry => {
    if (entry.nisn && rosterMap[entry.nisn]) return entry.nisn;
    const targetName = normalizeNamaKey(entry.nama);
    const existingKeys = Object.keys(rosterMap);

    const exactKelasKey = existingKeys.find(k => {
      const s = rosterMap[k];
      return normalizeNamaKey(s.nama) === targetName &&
        (!entry.kelasBaku || !s.kelas || s.kelas === entry.kelasBaku);
    });
    if (exactKelasKey) return exactKelasKey;

    return entry.kunci;
  };

  // 2. Siswa masuk dari snapshot payload.masuk
  const masukRows = (Array.isArray(snapshot.payload?.masuk) ? snapshot.payload.masuk : [])
    .map(normalizeMutasiEntry)
    .filter(m => m.nama && !SISWA_HEADER_NOISE.includes(m.nama.toUpperCase()));

  const latestMasuk = {};
  for (const m of masukRows) {
    const kCandidate = findExistingKey(m);
    const ov = overrideMap[kCandidate] || overrideMap[m.kunci] || {};
    const forcedActive = ov.aksiOperator === 'AKTIFKAN';

    if (!forcedActive && statusMasukValid.length > 0 && !statusMasukValid.includes(m.status)) {
      continue;
    }

    if (!forcedActive && m.tahunPelajaran && taAktif && m.tahunPelajaran !== taAktif) {
      if (!rosterMap[kCandidate]) continue;
    }

    if (!latestMasuk[kCandidate] || (m.tglSurat || '') >= (latestMasuk[kCandidate].tglSurat || '')) {
      latestMasuk[kCandidate] = m;
    }
  }

  for (const k of Object.keys(latestMasuk)) {
    const m = latestMasuk[k];
    const ov = overrideMap[k] || overrideMap[m.kunci] || {};

    if (rosterMap[k]) {
      if (m.tglSurat && m.tglSurat >= awalTa) {
        rosterMap[k].tglMasuk = m.tglSurat;
      }
      rosterMap[k].noSuratMasuk = m.noSurat;
      rosterMap[k].sekolahAsal = m.sekolahTerkait;
      continue;
    }

    const kelasFinal = ov.kelasOverride || m.kelasBaku;
    const nisnFinal = ov.nisnOverride || m.nisn;
    const jkCandidate = ov.jkOverride || m.jk;
    const jkNorm = jkCandidate.startsWith('L') ? 'L' : (jkCandidate.startsWith('P') ? 'P' : '');

    if (ov.aksiOperator === 'ARSIPKAN') {
      diarsipkanList.push({
        kunci: k,
        nisn: nisnFinal,
        nama: ov.namaOverride || m.nama,
        kelas: kelasFinal,
        tglMasuk: m.tglSurat,
        sekolahAsal: m.sekolahTerkait,
        aksiOperator: 'ARSIPKAN',
        catatanOperator: ov.catatan || ''
      });
      continue;
    }

    if (kelasFinal) kelasSet.add(kelasFinal);

    rosterMap[k] = {
      kunci: k,
      nisn: nisnFinal,
      nis: ov.nisSementara || '',
      nama: ov.namaOverride || m.nama,
      jk: jkNorm,
      kelas: kelasFinal,
      fase: getFaseByKelas(kelasFinal),
      adaDiDapodik: false,
      statusRoster: 'AKTIF_NON_DAPODIK',
      badge: 'Belum Dapodik',
      peringatanDapodik: '',
      tglMasuk: m.tglSurat,
      tglKeluar: '',
      noSuratMasuk: m.noSurat,
      noSuratKeluar: '',
      sekolahAsal: m.sekolahTerkait,
      sekolahTujuan: '',
      perluCekNisn: !nisnFinal,
      perluVerifikasi: (!m.tahunPelajaran && (!m.tglSurat || m.tglSurat < awalTa)) && ov.aksiOperator !== 'AKTIFKAN',
      catatanOperator: ov.catatan || ''
    };
  }

  // 3. Siswa keluar dari snapshot payload.keluar
  const keluarRows = (Array.isArray(snapshot.payload?.keluar) ? snapshot.payload.keluar : [])
    .map(normalizeMutasiEntry)
    .filter(kl => kl.nama && !SISWA_HEADER_NOISE.includes(kl.nama.toUpperCase()));

  const latestKeluar = {};
  for (const kl of keluarRows) {
    if (kl.status === 'BATAL' || kl.status === 'DITOLAK' || kl.status === 'DRAFT') continue;
    const k = findExistingKey(kl);
    if (!latestKeluar[k] || (kl.tglSurat || '') >= (latestKeluar[k].tglSurat || '')) {
      latestKeluar[k] = kl;
    }
  }

  for (const k of Object.keys(latestKeluar)) {
    const kl = latestKeluar[k];
    if (rosterMap[k]) {
      const s = rosterMap[k];
      if (!s.tglMasuk || !kl.tglSurat || kl.tglSurat >= s.tglMasuk) {
        s.statusRoster = 'PINDAH_KELUAR';
        s.tglKeluar = kl.tglSurat;
        s.noSuratKeluar = kl.noSurat;
        s.sekolahTujuan = kl.sekolahTerkait;
        if (s.adaDiDapodik) {
          s.peringatanDapodik = 'Perlu Update Dapodik';
          s.badge = 'Perlu Update Dapodik';
        }
      }
    } else if (kl.tglSurat && kl.tglSurat >= awalTa && kl.kelasBaku) {
      const jkNorm = kl.jk.startsWith('L') ? 'L' : (kl.jk.startsWith('P') ? 'P' : '');
      kelasSet.add(kl.kelasBaku);
      rosterMap[k] = {
        kunci: k,
        nisn: kl.nisn,
        nis: '',
        nama: kl.nama,
        jk: jkNorm,
        kelas: kl.kelasBaku,
        fase: getFaseByKelas(kl.kelasBaku),
        adaDiDapodik: false,
        statusRoster: 'PINDAH_KELUAR',
        badge: 'Pindah Keluar',
        peringatanDapodik: '',
        tglMasuk: '',
        tglKeluar: kl.tglSurat,
        noSuratMasuk: '',
        noSuratKeluar: kl.noSurat,
        sekolahAsal: '',
        sekolahTujuan: kl.sekolahTerkait,
        perluCekNisn: !kl.nisn,
        perluVerifikasi: false,
        catatanOperator: ''
      };
    }
  }

  const allStudents = Object.values(rosterMap).sort((a, b) =>
    a.nama.toLowerCase().localeCompare(b.nama.toLowerCase(), 'id')
  );

  const belumDapodik = allStudents.filter(s => s.statusRoster === 'AKTIF_NON_DAPODIK');
  const perluUpdateDapodik = allStudents.filter(s => s.statusRoster === 'PINDAH_KELUAR' && s.adaDiDapodik);

  return {
    kelasList: Array.from(kelasSet).sort(sortKelas),
    siswa: allStudents,
    rekonsiliasi: {
      belumDapodik,
      perluUpdateDapodik,
      perluHapusDapodik: perluUpdateDapodik,
      diarsipkan: diarsipkanList,
      overrides: Object.values(overrideMap)
    }
  };
}

export async function getRosterKelasFiltered(kelasRaw, tahun, bulan, tahunPelajaranRaw = '') {
  const kelas = normalizeKelas(kelasRaw);
  const roster = await getRosterRekonsiliasi(tahunPelajaranRaw);
  const y = Number(tahun || 0);
  const m = Number(bulan || 0);

  let list = roster.siswa.filter(s => s.kelas === kelas);

  if (y && m >= 1 && m <= 12) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    const lastDay = getDaysInMonth(y, m);
    const awalBulan = `${ym}-01`;
    const akhirBulan = `${ym}-${String(lastDay).padStart(2, '0')}`;

    list = list
      .filter(s => {
        if (s.tglMasuk && s.tglMasuk > akhirBulan) return false;
        if (s.statusRoster === 'PINDAH_KELUAR') {
          if (!s.tglKeluar || s.tglKeluar < awalBulan) return false;
        }
        return true;
      })
      .map(s => {
        let arsirSebelumHari = 0;
        let arsirSetelahHari = 0;

        if (s.tglMasuk && s.tglMasuk >= awalBulan && s.tglMasuk <= akhirBulan) {
          arsirSebelumHari = parseInt(s.tglMasuk.slice(8, 10), 10);
        }
        if (s.statusRoster === 'PINDAH_KELUAR' && s.tglKeluar && s.tglKeluar >= awalBulan && s.tglKeluar <= akhirBulan) {
          arsirSetelahHari = parseInt(s.tglKeluar.slice(8, 10), 10);
        }

        return {
          ...s,
          arsirSebelumHari,
          arsirSetelahHari
        };
      });
  } else {
    list = list.filter(s => s.statusRoster !== 'PINDAH_KELUAR');
  }

  let jmlL = 0;
  let jmlP = 0;
  let jmlBelumJk = 0;
  let jmlBelumDapodik = 0;

  for (const s of list) {
    if (s.jk === 'L') jmlL++;
    else if (s.jk === 'P') jmlP++;
    else jmlBelumJk++;
    if (s.statusRoster === 'AKTIF_NON_DAPODIK') jmlBelumDapodik++;
  }

  return {
    kelas,
    fase: getFaseByKelas(kelas),
    siswa: list,
    statistik: {
      L: jmlL,
      P: jmlP,
      belumDiisi: jmlBelumJk,
      total: list.length,
      belumDapodik: jmlBelumDapodik
    }
  };
}

export async function saveOverrideNonDapodik(item) {
  const key = String(item?.kunciSiswa || '').trim();
  if (!key) throw new ApiError('kunciSiswa wajib diisi.', 'INVALID_INPUT', 400);

  const jkClean = String(item.jkOverride || '').trim().toUpperCase();
  if (jkClean && jkClean !== 'L' && jkClean !== 'P') {
    throw new ApiError('Jenis kelamin override harus L, P, atau kosong.', 'INVALID_INPUT', 400);
  }

  const existing = await dbSelectOne('pn_siswa_non_dapodik', {
    select: 'kunci_siswa',
    kunci_siswa: eq(key)
  });

  await dbUpsert('pn_siswa_non_dapodik', {
    kunci_siswa: key,
    nisn: normalizeNisn(item.nisn),
    nama: String(item.nama || '').trim(),
    kelas_baku: normalizeKelas(item.kelasBaku),
    nis_sementara: String(item.nisSementara || '').trim(),
    jk_override: jkClean,
    aksi_operator: String(item.aksiOperator || '').trim().toUpperCase(),
    catatan: String(item.catatan || '').trim(),
    updated_at: new Date().toISOString()
  }, { onConflict: 'kunci_siswa' });

  return { kunciSiswa: key, status: existing ? 'updated' : 'created' };
}
