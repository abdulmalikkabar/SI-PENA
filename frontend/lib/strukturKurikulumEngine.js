import { classifyJadwalCell, extractTingkatKelas } from './jadwalEngine.js';

export const DEFAULT_STRUKTUR_KURIKULUM_SD = Object.freeze({
  namaDokumen: 'Standar Struktur Kurikulum SD (Permendikbudristek 12/2024 & KKA 13/2025)',
  nomorSurat: 'Permendikbudristek No. 12/2024 & Permendikdasmen No. 13/2025',
  tahunBerlaku: '2026/2027',
  durasiJpMenit: 35,
  catatan: 'Acuan JP/minggu intrakurikuler, pilihan KKA (Kelas 5-6), muatan lokal, dan kokurikuler SD.',
  tingkat: {
    '1': {
      totalIN: 26,
      totalKO: 6,
      mapel: [
        { mapel: 'Pendidikan Agama Islam', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Pendidikan Pancasila', kategori: 'WAJIB', jp: 4 },
        { mapel: 'Bahasa Indonesia', kategori: 'WAJIB', jp: 6 },
        { mapel: 'Matematika', kategori: 'WAJIB', jp: 4 },
        { mapel: 'PJOK', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Seni Budaya', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Budaya Alam Minangkabau', kategori: 'MULOK', jp: 2 },
        { mapel: "Pendidikan Al-Qur'an", kategori: 'MULOK', jp: 1 }
      ]
    },
    '2': {
      totalIN: 28,
      totalKO: 6,
      mapel: [
        { mapel: 'Pendidikan Agama Islam', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Pendidikan Pancasila', kategori: 'WAJIB', jp: 4 },
        { mapel: 'Bahasa Indonesia', kategori: 'WAJIB', jp: 7 },
        { mapel: 'Matematika', kategori: 'WAJIB', jp: 5 },
        { mapel: 'PJOK', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Seni Budaya', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Budaya Alam Minangkabau', kategori: 'MULOK', jp: 2 },
        { mapel: "Pendidikan Al-Qur'an", kategori: 'MULOK', jp: 1 }
      ]
    },
    '3': {
      totalIN: 33,
      totalKO: 7,
      mapel: [
        { mapel: 'Pendidikan Agama Islam', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Pendidikan Pancasila', kategori: 'WAJIB', jp: 4 },
        { mapel: 'Bahasa Indonesia', kategori: 'WAJIB', jp: 6 },
        { mapel: 'Matematika', kategori: 'WAJIB', jp: 5 },
        { mapel: 'IPAS', kategori: 'WAJIB', jp: 5 },
        { mapel: 'PJOK', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Seni Budaya', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Bahasa Inggris', kategori: 'WAJIB', jp: 2 },
        { mapel: 'Budaya Alam Minangkabau', kategori: 'MULOK', jp: 1 },
        { mapel: "Pendidikan Al-Qur'an", kategori: 'MULOK', jp: 1 }
      ]
    },
    '4': {
      totalIN: 33,
      totalKO: 7,
      mapel: [
        { mapel: 'Pendidikan Agama Islam', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Pendidikan Pancasila', kategori: 'WAJIB', jp: 4 },
        { mapel: 'Bahasa Indonesia', kategori: 'WAJIB', jp: 6 },
        { mapel: 'Matematika', kategori: 'WAJIB', jp: 5 },
        { mapel: 'IPAS', kategori: 'WAJIB', jp: 5 },
        { mapel: 'PJOK', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Seni Budaya', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Bahasa Inggris', kategori: 'WAJIB', jp: 2 },
        { mapel: 'Budaya Alam Minangkabau', kategori: 'MULOK', jp: 1 },
        { mapel: "Pendidikan Al-Qur'an", kategori: 'MULOK', jp: 1 }
      ]
    },
    '5': {
      totalIN: 35,
      totalKO: 7,
      mapel: [
        { mapel: 'Pendidikan Agama Islam', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Pendidikan Pancasila', kategori: 'WAJIB', jp: 4 },
        { mapel: 'Bahasa Indonesia', kategori: 'WAJIB', jp: 6 },
        { mapel: 'Matematika', kategori: 'WAJIB', jp: 5 },
        { mapel: 'IPAS', kategori: 'WAJIB', jp: 5 },
        { mapel: 'PJOK', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Seni Budaya', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Bahasa Inggris', kategori: 'WAJIB', jp: 2 },
        { mapel: 'Koding dan Kecerdasan Artifisial', kategori: 'PILIHAN', jp: 2 },
        { mapel: 'Budaya Alam Minangkabau', kategori: 'MULOK', jp: 1 },
        { mapel: "Pendidikan Al-Qur'an", kategori: 'MULOK', jp: 1 }
      ]
    },
    '6': {
      totalIN: 35,
      totalKO: 7,
      mapel: [
        { mapel: 'Pendidikan Agama Islam', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Pendidikan Pancasila', kategori: 'WAJIB', jp: 4 },
        { mapel: 'Bahasa Indonesia', kategori: 'WAJIB', jp: 6 },
        { mapel: 'Matematika', kategori: 'WAJIB', jp: 5 },
        { mapel: 'IPAS', kategori: 'WAJIB', jp: 5 },
        { mapel: 'PJOK', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Seni Budaya', kategori: 'WAJIB', jp: 3 },
        { mapel: 'Bahasa Inggris', kategori: 'WAJIB', jp: 2 },
        { mapel: 'Koding dan Kecerdasan Artifisial', kategori: 'PILIHAN', jp: 2 },
        { mapel: 'Budaya Alam Minangkabau', kategori: 'MULOK', jp: 1 },
        { mapel: "Pendidikan Al-Qur'an", kategori: 'MULOK', jp: 1 }
      ]
    }
  }
});

export function canonicalizeKurikulumMapel(raw = '') {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  const cls = classifyJadwalCell(txt);
  if (cls && cls.kind === 'INTRA' && cls.canonical) {
    if (/^Seni\s+/i.test(cls.canonical)) return 'Seni Budaya';
    return cls.canonical;
  }
  const low = txt.toLowerCase();
  if (low.includes('seni')) return 'Seni Budaya';
  if (low.includes('koding') || low === 'kka') return 'Koding dan Kecerdasan Artifisial';
  if (low.includes('agama') || low.includes('paibp') || low === 'pai') return 'Pendidikan Agama Islam';
  if (low.includes('pancasila') || low.includes('ppkn')) return 'Pendidikan Pancasila';
  if (low.includes('indonesia') || low === 'bin') return 'Bahasa Indonesia';
  if (low.includes('matematika') || low === 'mtk') return 'Matematika';
  if (low.includes('ipas') || low === 'ipa') return 'IPAS';
  if (low.includes('pjok') || low.includes('penjas') || low.includes('olahraga')) return 'PJOK';
  if (low.includes('inggris')) return 'Bahasa Inggris';
  if (low.includes('minangkabau') || low === 'bam') return 'Budaya Alam Minangkabau';
  if (low.includes('quran') || low.includes("qur'an") || low === 'pq') return "Pendidikan Al-Qur'an";
  return txt;
}

function normMapelKey(name = '') {
  return canonicalizeKurikulumMapel(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeKategori(raw = '', mapelName = '') {
  const up = String(raw || '').trim().toUpperCase();
  if (up === 'WAJIB' || up === 'PILIHAN' || up === 'MULOK') return up;
  const key = normMapelKey(mapelName);
  if (key.includes('koding') || key === 'kka') return 'PILIHAN';
  if (key.includes('minangkabau') || key.includes('quran') || up.includes('LOKAL')) return 'MULOK';
  return 'WAJIB';
}

export function normalizeStrukturKurikulum(raw) {
  const base = DEFAULT_STRUKTUR_KURIKULUM_SD;
  const src = (raw && typeof raw === 'object') ? raw : {};
  const srcTingkat = (src.tingkat && typeof src.tingkat === 'object') ? src.tingkat : {};

  const tingkat = {};
  for (let k = 1; k <= 6; k++) {
    const kStr = String(k);
    const defT = base.tingkat[kStr];
    const inT = srcTingkat[kStr] || srcTingkat[k] || null;
    const rawMapel = Array.isArray(inT?.mapel) ? inT.mapel : defT.mapel;

    const dedup = new Map();
    for (const item of rawMapel) {
      if (!item || typeof item !== 'object') continue;
      const nama = canonicalizeKurikulumMapel(item.mapel || item.nama || '');
      if (!nama) continue;
      const jp = Math.max(0, Math.min(20, Math.round(Number(item.jp ?? item.jjm ?? 0) || 0)));
      const kategori = normalizeKategori(item.kategori, nama);
      const key = normMapelKey(nama);
      if (dedup.has(key)) {
        dedup.get(key).jp += jp;
      } else {
        dedup.set(key, { mapel: nama, kategori, jp });
      }
    }

    const mapelList = Array.from(dedup.values()).filter(m => m.jp > 0);
    const sumMapel = mapelList.reduce((acc, m) => acc + m.jp, 0);
    const totalIN = Number.isFinite(Number(inT?.totalIN)) && Number(inT.totalIN) > 0
      ? Math.round(Number(inT.totalIN))
      : (sumMapel > 0 ? sumMapel : defT.totalIN);
    const totalKO = Number.isFinite(Number(inT?.totalKO)) && Number(inT.totalKO) >= 0
      ? Math.round(Number(inT.totalKO))
      : defT.totalKO;

    tingkat[kStr] = {
      totalIN,
      totalKO,
      mapel: mapelList.length ? mapelList : defT.mapel.map(m => ({ ...m }))
    };
  }

  return {
    namaDokumen: String(src.namaDokumen || base.namaDokumen).trim().replace(/\u2014|\u2013/g, '-'),
    nomorSurat: String(src.nomorSurat || base.nomorSurat).trim().replace(/\u2014|\u2013/g, '-'),
    tahunBerlaku: String(src.tahunBerlaku || base.tahunBerlaku).trim(),
    durasiJpMenit: Math.max(20, Math.min(60, Math.round(Number(src.durasiJpMenit || base.durasiJpMenit) || 35))),
    catatan: String(src.catatan || base.catatan).trim().replace(/\u2014|\u2013/g, '-'),
    tingkat
  };
}

export function parseStrukturKurikulumConfig(rawJsonOrObj) {
  if (!rawJsonOrObj) {
    return { ...normalizeStrukturKurikulum(DEFAULT_STRUKTUR_KURIKULUM_SD), isCustom: false };
  }
  try {
    const parsed = typeof rawJsonOrObj === 'string' ? JSON.parse(rawJsonOrObj) : rawJsonOrObj;
    if (parsed && typeof parsed === 'object' && parsed.tingkat) {
      return { ...normalizeStrukturKurikulum(parsed), isCustom: true };
    }
  } catch {
    // Fallback ke standar bawaan bila JSON rusak
  }
  return { ...normalizeStrukturKurikulum(DEFAULT_STRUKTUR_KURIKULUM_SD), isCustom: false };
}

function evalStatus(aktual, standar) {
  const diff = aktual - standar;
  if (diff === 0) return { aktual, standar, selisih: 0, status: 'SESUAI' };
  return { aktual, standar, selisih: diff, status: diff < 0 ? 'KURANG' : 'LEBIH' };
}

export function auditJadwalVsStrukturKurikulum(rekap, strukturRaw) {
  const struktur = strukturRaw && strukturRaw.tingkat
    ? strukturRaw
    : parseStrukturKurikulumConfig(strukturRaw);
  const kelasNum = extractTingkatKelas(rekap?.kelas || '') || 0;
  const stdTingkat = struktur.tingkat[String(kelasNum)] || null;

  if (!stdTingkat) {
    return {
      hasStandard: false,
      dasarHukum: struktur.namaDokumen,
      nomorSurat: struktur.nomorSurat,
      isCustom: Boolean(struktur.isCustom),
      kelasNum,
      totalIN: { aktual: rekap?.totalJpIN || 0, standar: 0, selisih: 0, status: 'SESUAI' },
      totalKO: { aktual: rekap?.totalJpKO || 0, standar: 0, selisih: 0, status: 'SESUAI' },
      totalSemua: { aktual: rekap?.totalJp || 0, standar: 0, selisih: 0, status: 'SESUAI' },
      rows: [],
      summary: { sesuaiCount: 0, kurangCount: 0, lebihCount: 0, tidakSesuaiCount: 0, isAllSesuai: true }
    };
  }

  // Agregasi JP aktual dari jadwal (gabungkan alias seperti Seni Rupa -> Seni Budaya)
  const actualByKey = new Map();
  for (const m of rekap?.mapelList || []) {
    const canon = canonicalizeKurikulumMapel(m.mapel);
    const key = normMapelKey(canon);
    if (!key) continue;
    if (actualByKey.has(key)) {
      actualByKey.get(key).jp += Number(m.jpPerMinggu || 0);
    } else {
      actualByKey.set(key, { mapel: canon, jp: Number(m.jpPerMinggu || 0) });
    }
  }

  const rows = [];
  const handledKeys = new Set();

  for (const stdItem of stdTingkat.mapel || []) {
    const key = normMapelKey(stdItem.mapel);
    handledKeys.add(key);
    const act = actualByKey.get(key);
    const jpAktual = act ? act.jp : 0;
    const jpStandar = Number(stdItem.jp || 0);
    const selisih = jpAktual - jpStandar;

    let status = 'SESUAI';
    let catatan = 'Sesuai acuan';
    if (jpAktual === 0 && jpStandar > 0) {
      if (stdItem.kategori === 'PILIHAN') {
        status = 'SESUAI';
        catatan = 'Mapel pilihan (opsional)';
      } else {
        status = 'TIDAK_TERJADWAL';
        catatan = `Belum dijadwalkan (kurang ${jpStandar} JP)`;
      }
    } else if (selisih < 0) {
      status = 'KURANG';
      catatan = `Kurang ${Math.abs(selisih)} JP/mg`;
    } else if (selisih > 0) {
      status = 'LEBIH';
      catatan = `Lebih ${selisih} JP/mg`;
    }

    rows.push({
      mapel: stdItem.mapel,
      kategori: stdItem.kategori,
      jpAktual,
      jpStandar,
      selisih,
      status,
      catatan
    });
  }

  // Cek mapel tambahan yang ada di jadwal tetapi tidak ada di acuan tingkat kelas ini
  for (const [key, act] of actualByKey.entries()) {
    if (handledKeys.has(key)) continue;
    const isKkaRestricted = (key.includes('koding') || key === 'kka') && kelasNum > 0 && kelasNum < 5;
    rows.push({
      mapel: act.mapel,
      kategori: isKkaRestricted ? 'PILIHAN' : 'TAMBAHAN',
      jpAktual: act.jp,
      jpStandar: 0,
      selisih: act.jp,
      status: isKkaRestricted ? 'TIDAK_BERLAKU' : 'TAMBAHAN',
      catatan: isKkaRestricted
        ? 'KKA hanya berlaku untuk Kelas 5 dan Kelas 6 (Fase C)'
        : 'Di luar daftar acuan kurikulum standar'
    });
  }

  const totalIN = evalStatus(Number(rekap?.totalJpIN || 0), stdTingkat.totalIN);
  const totalKO = evalStatus(Number(rekap?.totalJpKO || 0), stdTingkat.totalKO);
  const totalSemua = evalStatus(Number(rekap?.totalJp || 0), stdTingkat.totalIN + stdTingkat.totalKO);

  let sesuaiCount = 0;
  let kurangCount = 0;
  let lebihCount = 0;
  let tidakSesuaiCount = 0;

  for (const r of rows) {
    if (r.status === 'SESUAI') sesuaiCount++;
    else if (r.status === 'KURANG' || r.status === 'TIDAK_TERJADWAL') {
      kurangCount++;
      tidakSesuaiCount++;
    } else if (r.status === 'LEBIH' || r.status === 'TIDAK_BERLAKU') {
      lebihCount++;
      tidakSesuaiCount++;
    }
  }

  const isAllSesuai = tidakSesuaiCount === 0 && totalIN.status === 'SESUAI' && totalKO.status === 'SESUAI';

  return {
    hasStandard: true,
    dasarHukum: struktur.namaDokumen,
    nomorSurat: struktur.nomorSurat,
    tahunBerlaku: struktur.tahunBerlaku,
    durasiJpMenit: struktur.durasiJpMenit,
    isCustom: Boolean(struktur.isCustom),
    kelasNum,
    totalIN,
    totalKO,
    totalSemua,
    rows,
    summary: { sesuaiCount, kurangCount, lebihCount, tidakSesuaiCount, isAllSesuai }
  };
}
