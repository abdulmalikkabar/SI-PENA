import { extractTingkatKelas } from './jadwalEngine.js';

export const ATP_TEMPLATE_HEADERS = Object.freeze([
  'Tahun_Pelajaran',
  'Kelas',
  'Fase',
  'Mata_Pelajaran',
  'Semester',
  'No_ATP',
  'Tujuan_Pembelajaran',
  'KKTP',
  'Materi',
  'Sub_Materi',
  'Alokasi_JP',
  'Dimensi_Profil',
  'Memahami',
  'Mengaplikasi',
  'Merefleksi',
  'Asesmen_Awal',
  'Asesmen_Formatif',
  'Asesmen_Sumatif',
  'Sumber_Belajar'
]);

const SAFE_TYPO_MAP = [
  [/\bpeseta\s+didik\b/gi, 'peserta didik'],
  [/\bassesmen\b/gi, 'asesmen'],
  [/\bassessment\b/gi, 'asesmen'],
  [/\bpraktek\b/gi, 'praktik'],
  [/\banalisa\b/gi, 'analisis'],
  [/\baktifitas\b/gi, 'aktivitas'],
  [/\befektip\b/gi, 'efektif'],
  [/\bkreatip\b/gi, 'kreatif'],
  [/\bobyek\b/gi, 'objek'],
  [/\bsubyek\b/gi, 'subjek'],
  [/\bsistim\b/gi, 'sistem'],
  [/\btehnik\b/gi, 'teknik'],
  [/\bmetoda\b/gi, 'metode'],
  [/\bjadual\b/gi, 'jadwal']
];

export function applySafeTypoFix(text) {
  let out = String(text ?? '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!out) return '';
  for (const [re, repl] of SAFE_TYPO_MAP) {
    out = out.replace(re, repl);
  }
  out = out.replace(/\b(\w{3,})\s+\1\b/gi, '$1');
  return out;
}

export function normalizeSemesterRoman(raw) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === '2' || s === 'II' || s === 'GENAP') return 'II';
  return 'I';
}

export function faseFromTingkat(tingkat) {
  const n = Number(tingkat) || 0;
  if (n === 1 || n === 2) return 'A';
  if (n === 3 || n === 4) return 'B';
  if (n === 5 || n === 6) return 'C';
  return '';
}

export function naturalCompareNoAtp(a, b) {
  const aa = String(a || '').trim().match(/\d+|\D+/g) || [];
  const bb = String(b || '').trim().match(/\d+|\D+/g) || [];
  const len = Math.max(aa.length, bb.length);
  for (let i = 0; i < len; i++) {
    if (aa[i] === undefined) return -1;
    if (bb[i] === undefined) return 1;
    const na = /^\d+$/.test(aa[i]) ? Number(aa[i]) : aa[i].toLowerCase();
    const nb = /^\d+$/.test(bb[i]) ? Number(bb[i]) : bb[i].toLowerCase();
    if (na < nb) return -1;
    if (na > nb) return 1;
  }
  return 0;
}

export function normalizeNoAtp(val) {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getDate()}.${val.getMonth() + 1}`;
  }
  return String(val ?? '').trim();
}

export function isKktpEmpty(val) {
  return /^(?:[-–—]+|n\/?a|null|belum ada|belum diisi|tidak tersedia|kk?tp kosong)?$/i.test(
    String(val ?? '').trim()
  );
}

const HEADER_ALIASES = {
  tahunPelajaran: ['tahunpelajaran', 'tahunajaran'],
  kelas: ['kelas', 'kls'],
  fase: ['fase'],
  mapel: ['matapelajaran', 'mapel', 'muatanpelajaran'],
  semester: ['semester', 'sem', 'smt'],
  noAtp: ['noatp', 'nomoratp', 'kodetp', 'notp', 'kodeatp', 'no'],
  tp: ['tujuanpembelajaran', 'deskripsitp', 'tp', 'capaianpembelajarantp'],
  kktp: ['kktp', 'iktp', 'indikatorketercapaian', 'indikatorketercapaiantujuanpembelajaran', 'indikatorketercapaiantujuanpembelajaransmart', 'kriteria'],
  materi: ['materi', 'materipokok', 'elemenmateri', 'elemen'],
  subMateri: ['submateri', 'submateripokok', 'lingkupmateri'],
  alokasiJp: ['alokasijp', 'alokasiwaktu', 'alokasiwaktujp', 'jp', 'jam', 'jampelajaran'],
  dimensiProfil: ['dimensiprofil', 'dimensiprofillulusan', 'profilpelajar'],
  memahami: ['memahami', 'pengalamanmemahami', 'pengalamanbelajarmemahami'],
  mengaplikasi: ['mengaplikasi', 'pengalamanmengaplikasi', 'pengalamanbelajarmengaplikasi'],
  merefleksi: ['merefleksi', 'pengalamanmerefleksi', 'pengalamanbelajarmerefleksi'],
  asesmenAwal: ['asesmenawal'],
  asesmenFormatif: ['asesmenformatif', 'formatif'],
  asesmenSumatif: ['asesmensumatif', 'sumatif'],
  sumberBelajar: ['sumberbelajar', 'referensi'],
  capaianPembelajaran: ['capaianpembelajaran', 'cp', 'cpatp']
};

function normHeader(val) {
  return String(val ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function matchHeaderField(normCell) {
  if (!normCell) return '';
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(normCell)) return field;
  }
  if (normCell.startsWith('indikatorketercapaian')) return 'kktp';
  if (normCell.startsWith('alokasiwaktu')) return 'alokasiJp';
  if (normCell.includes('pengalaman') && normCell.includes('memahami')) return 'memahami';
  if (normCell.includes('pengalaman') && normCell.includes('mengaplikasi')) return 'mengaplikasi';
  if (normCell.includes('pengalaman') && normCell.includes('merefleksi')) return 'merefleksi';
  return '';
}

function classifySeparatorRow(row) {
  const nonEmpty = (row || []).map(c => String(c ?? '').trim()).filter(Boolean);
  if (nonEmpty.length === 0) return { isSeparator: true, nextSemester: '' };

  // Baris nomor kolom seperti (1) | (2) | (3) | (4) atau 1 | 2 | 3 | 4 (minimal 2 kolom)
  if (nonEmpty.length >= 2 && nonEmpty.every(c => /^\(?\d+\)?\.?$/.test(c))) {
    return { isSeparator: true, nextSemester: '' };
  }

  const uniqueVals = [...new Set(nonEmpty.map(c => c.replace(/\s+/g, ' ').trim()))];
  const joined = uniqueVals.join(' ').trim();
  const up = joined.toUpperCase();

  // Baris pembatas Semester (termasuk hasil merge horizontal di Excel yang berulang)
  if (uniqueVals.length === 1) {
    if (/^SEMESTER\s*(?:2|II|GENAP)\b/.test(up) && up.length < 48) {
      return { isSeparator: true, nextSemester: 'II' };
    }
    if (/^SEMESTER\s*(?:1|I|GANJIL)\b/.test(up) && up.length < 48) {
      return { isSeparator: true, nextSemester: 'I' };
    }
    if (/^(?:ELEMEN|FASE|KELAS|MATA\s+PELAJARAN|CAPAIAN\s+PEMBELAJARAN)\b/.test(up) && up.length < 64) {
      return { isSeparator: true, nextSemester: '' };
    }
  }

  const isAssessmentOrTotal =
    /(?:ASESMEN\s+)?SUMATIF\s+(?:TENGAH|AKHIR)?\s*SEMESTER/.test(up) ||
    /^(?:TOTAL|JUMLAH)\s*(?:JP|ALOKASI|WAKTU|JAM)?\b/.test(up) ||
    /\b(?:TOTAL|JUMLAH)\s+JP\s+SEMESTER/.test(up) ||
    /^(?:PTS|STS|PAS|SAS|UTS|UAS)\b/.test(up);

  if (isAssessmentOrTotal) {
    const isMidterm = /\b(?:TENGAH|PTS|STS|UTS)\b/.test(up);
    const isSem1End = !isMidterm && /\b(?:SEMESTER\s*(?:1|I)\b|GANJIL\b)/.test(up);
    return { isSeparator: true, nextSemester: isSem1End ? 'II' : '' };
  }

  // Baris tanda tangan, pengesahan, atau catatan kaki di bawah tabel ATP
  if (/^(?:MENGETAHUI|PLT\.?\s*KEPALA\s+SEKOLAH|KEPALA\s+SEKOLAH|GURU\s+KELAS|GURU\s+MAPEL|NIP\.?\s*[:\d-]|CATATAN\s*:|KETERANGAN\s*:|SUMBER\s*:|BUNGA\s+PASANG\s*,)/.test(up)) {
    return { isSeparator: true, nextSemester: '' };
  }

  if (/^SEMESTER\s*(?:2|II|GENAP)\b/.test(up) && joined.length < 40) {
    return { isSeparator: true, nextSemester: 'II' };
  }
  if (/^SEMESTER\s*(?:1|I|GANJIL)\b/.test(up) && joined.length < 40) {
    return { isSeparator: true, nextSemester: 'I' };
  }
  return { isSeparator: false, nextSemester: '' };
}

export function validateAtpRecord(rec) {
  const errors = [];
  if (!rec.noAtp) errors.push('No. ATP / Kode TP kosong');
  if (!rec.tp) errors.push('Tujuan Pembelajaran kosong');
  if (!rec.alokasiJp || rec.alokasiJp < 1) errors.push('Alokasi JP harus > 0');
  return errors;
}

export function parseAtpExcelRows(rows, hints = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Berkas ATP kosong.');
  }

  let headerIdx = -1;
  let colMap = {};

  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const line = rows[r] || [];
    const candidate = {};
    line.forEach((cell, idx) => {
      const n = normHeader(cell);
      if (!n) return;
      const field = matchHeaderField(n);
      if (field && candidate[field] === undefined) {
        candidate[field] = idx;
      }
    });
    if (candidate.tp !== undefined && (candidate.noAtp !== undefined || candidate.materi !== undefined)) {
      headerIdx = r;
      colMap = candidate;
      break;
    }
  }

  if (headerIdx < 0) {
    throw new Error('Header kolom ATP tidak dikenali. Gunakan Template Excel ATP atau pilih Upload dengan AI.');
  }

  const out = [];
  let activeSemester = normalizeSemesterRoman(hints.semester || 'I');
  const hasExplicitSemCol = colMap.semester !== undefined;

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const sep = classifySeparatorRow(row);
    if (sep.nextSemester) activeSemester = sep.nextSemester;
    if (sep.isSeparator) continue;

    const get = (field) => (colMap[field] !== undefined ? row[colMap[field]] : '');
    const tp = applySafeTypoFix(get('tp'));
    const noAtpRaw = normalizeNoAtp(get('noAtp'));
    const materi = applySafeTypoFix(get('materi'));
    const subMateri = applySafeTypoFix(get('subMateri'));
    const kktpClean = isKktpEmpty(get('kktp')) ? '' : applySafeTypoFix(get('kktp'));
    const jpRaw = String(get('alokasiJp') || '').replace(/[^\d]/g, '');
    const jpNum = parseInt(jpRaw || '0', 10) || 0;

    // Baris lanjutan dari sel vertikal merged (No. ATP & TP kosong, hanya membawa JP/Sub Materi/KKTP tambahan)
    if (!tp && !noAtpRaw) {
      if (out.length > 0 && (jpNum > 0 || subMateri || kktpClean)) {
        const prev = out[out.length - 1];
        if (jpNum > 0) prev.alokasiJp = (prev.alokasiJp || 0) + jpNum;
        if (subMateri && !String(prev.subMateri || '').includes(subMateri)) {
          prev.subMateri = prev.subMateri ? `${prev.subMateri}\n${subMateri}` : subMateri;
        }
        if (kktpClean && !String(prev.kktp || '').includes(kktpClean)) {
          prev.kktp = prev.kktp ? `${prev.kktp}\n${kktpClean}` : kktpClean;
        }
        prev.errors = validateAtpRecord(prev);
      }
      continue;
    }

    if (!tp) continue;
    // Hindari baris header berulang di halaman baru Word/Excel atau baris nomor kolom
    if (normHeader(tp) === 'tujuanpembelajaran' || normHeader(noAtpRaw) === 'noatp') continue;
    if (/^\(?\d+\)?\.?$/.test(tp) && /^\(?\d+\)?\.?$/.test(noAtpRaw || tp)) continue;

    const noAtp = noAtpRaw || `TP-${out.length + 1}`;
    const rawSemCell = hasExplicitSemCol ? String(get('semester') ?? '').trim() : '';
    if (rawSemCell) {
      activeSemester = normalizeSemesterRoman(rawSemCell);
    }

    // Deduplikasi baris TP identik berurutan (hasil merge vertikal Excel/CSV yang nilai selnya berulang)
    if (out.length > 0) {
      const prev = out[out.length - 1];
      if (
        prev.semester === activeSemester &&
        normHeader(prev.noAtp) === normHeader(noAtp) &&
        normHeader(prev.tp) === normHeader(tp)
      ) {
        if (jpNum > 0) prev.alokasiJp = (prev.alokasiJp || 0) + jpNum;
        if (subMateri && !String(prev.subMateri || '').includes(subMateri)) {
          prev.subMateri = prev.subMateri ? `${prev.subMateri}\n${subMateri}` : subMateri;
        }
        if (kktpClean && !String(prev.kktp || '').includes(kktpClean)) {
          prev.kktp = prev.kktp ? `${prev.kktp}\n${kktpClean}` : kktpClean;
        }
        prev.errors = validateAtpRecord(prev);
        continue;
      }
    }

    const rawKelas = String(get('kelas') || hints.kelas || '').trim();
    const tingkat = extractTingkatKelas(rawKelas) || extractTingkatKelas(hints.kelas || '');
    const kelas = tingkat ? `Kelas ${tingkat}` : (hints.kelas || rawKelas);
    const fase = String(get('fase') || faseFromTingkat(tingkat) || '').trim().toUpperCase();
    const sem = activeSemester;
    const alokasiJp = Math.max(1, jpNum || 2);

    const rec = {
      tahunPelajaran: String(get('tahunPelajaran') || hints.tahunPelajaran || '2026/2027').trim(),
      kelas,
      fase,
      mapel: String(get('mapel') || hints.mapel || '').trim(),
      semester: sem,
      noAtp,
      tp,
      kktp: kktpClean,
      materi,
      subMateri,
      alokasiJp,
      dimensiProfil: applySafeTypoFix(get('dimensiProfil')),
      memahami: applySafeTypoFix(get('memahami')),
      mengaplikasi: applySafeTypoFix(get('mengaplikasi')),
      merefleksi: applySafeTypoFix(get('merefleksi')),
      asesmenAwal: applySafeTypoFix(get('asesmenAwal')),
      asesmenFormatif: applySafeTypoFix(get('asesmenFormatif')),
      asesmenSumatif: applySafeTypoFix(get('asesmenSumatif')),
      sumberBelajar: applySafeTypoFix(get('sumberBelajar')),
      capaianPembelajaran: applySafeTypoFix(get('capaianPembelajaran')),
      statusValidasi: 'SIAP'
    };
    rec.errors = validateAtpRecord(rec);
    out.push(rec);
  }

  return out;
}

/**
 * Menyesuaikan Alokasi_JP daftar ATP secara proporsional agar total JP persis = targetTotal
 * dari Jadwal Pelajaran x Kalender Pendidikan.
 */
export function rebalanceAtpJpToTarget(atpList, targetTotal, polaPertemuan = []) {
  const target = Math.max(0, Math.round(Number(targetTotal || 0)));
  if (!Array.isArray(atpList) || atpList.length === 0 || target < 1) {
    return atpList.map(item => ({ ...item }));
  }

  const oldJps = atpList.map(item => Math.max(1, parseInt(item.alokasiJp || 2, 10) || 2));
  const oldSum = oldJps.reduce((s, v) => s + v, 0);
  const minPola = (polaPertemuan || []).map(Number).filter(n => n > 0);
  const minUnit = minPola.length ? Math.max(1, Math.min(2, Math.min(...minPola))) : 1;

  const allocated = oldJps.map(jp => Math.max(minUnit, Math.round((jp / Math.max(1, oldSum)) * target)));
  let currentSum = allocated.reduce((s, v) => s + v, 0);
  let guard = 0;

  while (currentSum !== target && guard < 1000) {
    guard++;
    if (currentSum < target) {
      const idx = (guard - 1) % allocated.length;
      allocated[idx] += 1;
      currentSum += 1;
    } else {
      let reduced = false;
      for (let i = allocated.length - 1; i >= 0 && currentSum > target; i--) {
        if (allocated[i] > 1) {
          allocated[i] -= 1;
          currentSum -= 1;
          reduced = true;
        }
      }
      if (!reduced) break;
    }
  }

  return atpList.map((item, idx) => ({ ...item, alokasiJp: allocated[idx] }));
}

export function auditAtpVsJadwal(atpList, jadwalMapelAcuan, semester = 'I') {
  const sem = normalizeSemesterRoman(semester);
  const totalAtpJp = (atpList || []).reduce((s, r) => s + (parseInt(r.alokasiJp || 0, 10) || 0), 0);
  if (!jadwalMapelAcuan) {
    return {
      hasSchedule: false,
      jpPerMinggu: 0,
      polaPertemuan: [],
      targetJp: 0,
      totalAtpJp,
      selisih: 0
    };
  }
  const targetJp = sem === 'II'
    ? Number(jadwalMapelAcuan.totalJpEfektifS2 || 0)
    : Number(jadwalMapelAcuan.totalJpEfektifS1 || 0);
  return {
    hasSchedule: true,
    jpPerMinggu: Number(jadwalMapelAcuan.jpPerMinggu || 0),
    polaPertemuan: jadwalMapelAcuan.polaPertemuan || [],
    hariMengajar: jadwalMapelAcuan.hariMengajar || [],
    targetJp,
    totalAtpJp,
    selisih: totalAtpJp - targetJp,
    modeHitung: jadwalMapelAcuan.modeHitung || 'JADWAL_X_KALENDER_HARIAN'
  };
}

/**
 * Menggabungkan baris ATP yang memiliki Kode TP (noAtp) sama (karena dipecah per submateri)
 * menjadi daftar TP unik untuk disinkronkan ke Master TP Penilaian & e-Rapor.
 */
export function deduplicateAtpForMasterTp(atpItems = []) {
  const unique = [];
  const byKey = new Map();

  for (const item of atpItems || []) {
    if (!item || String(item.statusValidasi || '').toUpperCase() === 'DITOLAK') continue;
    const noAtp = String(item.noAtp || '').trim();
    const tpText = String(item.tp || '').trim();
    if (!noAtp && !tpText) continue;

    const key = noAtp
      ? `CODE::${noAtp.toUpperCase()}`
      : `TP::${tpText.toLowerCase().replace(/\s+/g, ' ')}`;

    if (!byKey.has(key)) {
      const entry = { ...item, noAtp, tp: tpText };
      byKey.set(key, entry);
      unique.push(entry);
    } else {
      const prev = byKey.get(key);
      if (tpText.length > String(prev.tp || '').length) {
        prev.tp = tpText;
      }
    }
  }
  return unique;
}

/**
 * Mengelompokkan baris pn_master_tp yang sudah ada berdasarkan kode_tp (case-insensitive),
 * memilih 1 baris kanonik terbaik (prioritas: punya uuid_tp_row4 > bobot > urutan awal),
 * dan mengembalikan daftar id_tp duplikat yang aman dibersihkan.
 */
export function findDuplicateMasterTpIds(existingTpRows = []) {
  const groups = new Map();
  for (const row of existingTpRows || []) {
    const kode = String(row.kode_tp || row.kodeTp || '').trim().toUpperCase();
    const desk = String(row.deskripsi_tp || row.deskripsiTp || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const key = kode ? `CODE::${kode}` : `TP::${desk}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const scoreRow = (r) => {
    let s = 0;
    if (String(r.uuid_tp_row4 || r.uuidTpRow4 || '').trim()) s += 100;
    if (String(r.kolom_excel || r.kolomExcel || '').trim()) s += 20;
    if (Number(r.bobot_persen ?? r.bobotPersen ?? 0) > 0) s += 10;
    return s;
  };

  const canonicalByKode = new Map();
  const duplicateIds = [];

  for (const [key, rows] of groups.entries()) {
    const sorted = [...rows].sort((a, b) => {
      const diff = scoreRow(b) - scoreRow(a);
      if (diff !== 0) return diff;
      return Number(a.urutan || 9999) - Number(b.urutan || 9999);
    });
    const best = sorted[0];
    if (key.startsWith('CODE::')) {
      canonicalByKode.set(key.slice(6), best);
    }
    for (let i = 1; i < sorted.length; i++) {
      const dupId = String(sorted[i].id_tp || sorted[i].idTp || '').trim();
      if (dupId) duplicateIds.push(dupId);
    }
  }

  return { canonicalByKode, duplicateIds };
}
