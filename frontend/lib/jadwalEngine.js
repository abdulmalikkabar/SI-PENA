export const DAYS_6 = Object.freeze(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']);

export const DEFAULT_SHIFT1_SLOTS = Object.freeze([
  { jamKe: 0, waktu: '07.00 - 07.30', jenis: 'PEMBIASAAN' },
  { jamKe: 1, waktu: '07.30 - 08.05', jenis: 'JP' },
  { jamKe: 2, waktu: '08.05 - 08.40', jenis: 'JP' },
  { jamKe: 3, waktu: '08.40 - 09.15', jenis: 'JP' },
  { jamKe: 4, waktu: '09.15 - 09.50', jenis: 'JP' },
  { jamKe: 5, waktu: '09.50 - 10.25', jenis: 'ISTIRAHAT' },
  { jamKe: 6, waktu: '10.25 - 11.00', jenis: 'JP' },
  { jamKe: 7, waktu: '11.00 - 11.35', jenis: 'JP' },
  { jamKe: 8, waktu: '11.35 - 12.10', jenis: 'JP' },
  { jamKe: 9, waktu: '12.10 - 12.45', jenis: 'JP' }
]);

export const DEFAULT_SHIFT2_SLOTS = Object.freeze([
  { jamKe: 1, waktu: '13.00 - 13.35', jenis: 'JP' },
  { jamKe: 2, waktu: '13.35 - 14.10', jenis: 'JP' },
  { jamKe: 3, waktu: '14.10 - 14.45', jenis: 'JP' },
  { jamKe: 4, waktu: '14.45 - 15.20', jenis: 'JP' },
  { jamKe: 5, waktu: '15.20 - 15.55', jenis: 'ISTIRAHAT' },
  { jamKe: 6, waktu: '15.55 - 16.30', jenis: 'JP' },
  { jamKe: 7, waktu: '16.30 - 17.05', jenis: 'JP' },
  { jamKe: 8, waktu: '17.05 - 17.40', jenis: 'JP' },
  { jamKe: 9, waktu: '17.40 - 18.15', jenis: 'JP' }
]);

export const KURIKULUM_STANDAR_SD = Object.freeze({
  1: { totalIN: 26, totalKO: 6, total: 32 },
  2: { totalIN: 28, totalKO: 6, total: 34 },
  3: { totalIN: 33, totalKO: 7, total: 40 },
  4: { totalIN: 33, totalKO: 7, total: 40 },
  5: { totalIN: 35, totalKO: 7, total: 42 },
  6: { totalIN: 35, totalKO: 7, total: 42 }
});

export const MAPEL_SUGGESTIONS = Object.freeze([
  'Pend. Pancasila',
  'Bhs. Indonesia',
  'MTK',
  'IPAS',
  'PAIBP',
  'PJOK',
  'Seni Rupa',
  'Seni Budaya',
  'B. Inggris',
  'BAM',
  'Pendidikan Al-Qur\'an',
  'KKA',
  'Kokurikuler',
  'Upacara',
  'KAIH',
  'Lagu Nasional',
  'Kultum',
  'Dhuha'
]);

function cleanText(val) {
  return String(val ?? '').replace(/\s+/g, ' ').trim();
}

function normToken(val) {
  return cleanText(val).toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function extractTingkatKelas(kelasRaw) {
  const s = cleanText(kelasRaw).toUpperCase().replace(/^(KELAS|KLS)\.?\s*/i, '');
  const m = s.match(/^([1-6])/);
  if (m) return Number(m[1]);
  const roman = { VI: 6, IV: 4, V: 5, III: 3, II: 2, I: 1 };
  const rm = s.match(/^(VI|IV|V|III|II|I)\b/);
  return rm ? roman[rm[1]] : 0;
}

export function classifyJadwalCell(rawLabel, kelasNum = 0) {
  const label = cleanText(rawLabel);
  if (!label || /^[-–—]+$/.test(label)) {
    return { kind: 'EMPTY', raw: '', canonical: '', shortLabel: '', guruRole: '' };
  }
  const n = normToken(label);
  if (
    /^(upacara|kaih|lagunasional|kultum|dhuha|istirahat|pembiasaan|literasi|senampagi|apel)$/.test(n) ||
    /istirahat|upacara|dhuha|kultum|kaih|lagunasional|senampagi/.test(n)
  ) {
    return { kind: 'NON_JP', raw: label, canonical: label, shortLabel: label, guruRole: 'NON_JP' };
  }
  if (/kokurikuler|projek|p5|^ko$/.test(n)) {
    return { kind: 'KOKURIKULER', raw: label, canonical: 'Kokurikuler', shortLabel: 'Kokurikuler', guruRole: 'KOKURIKULER' };
  }
  if (/^(mtk|matematika|math|mm)$/.test(n) || /matematika/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Matematika', shortLabel: 'MTK', guruRole: 'GURU_KELAS' };
  }
  if (/^(bhsindonesia|bindonesia|bahasaindonesia|bindo|bi)$/.test(n) || /bahasaindonesia|bhsindonesia/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Bahasa Indonesia', shortLabel: 'Bhs. Indonesia', guruRole: 'GURU_KELAS' };
  }
  if (/pancasila|ppkn|pkn/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Pendidikan Pancasila', shortLabel: 'Pend. Pancasila', guruRole: 'GURU_KELAS' };
  }
  if (/paibp|pai|agamaislam|pendidikanagama|agama/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Pendidikan Agama dan Budi Pekerti', shortLabel: 'PAIBP', guruRole: 'GURU_MAPEL' };
  }
  if (/pjok|penjas|olahraga/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Pendidikan Jasmani, Olahraga, dan Kesehatan', shortLabel: 'PJOK', guruRole: 'GURU_MAPEL' };
  }
  if (/^ipas$|ilmupengetahuanalam/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Ilmu Pengetahuan Alam dan Sosial', shortLabel: 'IPAS', guruRole: 'GURU_KELAS' };
  }
  if (/senimusik|senitari|seniteater|senirupa|senibudaya|^seni$|sbk|sbdp/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Seni dan Budaya', shortLabel: label.length <= 12 ? label : 'Seni Budaya', guruRole: 'GURU_KELAS' };
  }
  if (/binggris|bahasainggris|bhsinggris|bingg|english/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Bahasa Inggris', shortLabel: 'B. Inggris', guruRole: 'GURU_MAPEL' };
  }
  if (/^kka$|koding|kecerdasanartifisial|informatika/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: 'Koding dan Kecerdasan Artifisial', shortLabel: 'KKA', guruRole: 'GURU_KELAS' };
  }
  if (/alquran|quran|^pq$|btq/.test(n)) {
    return { kind: 'INTRA', raw: label, canonical: "Pendidikan Al-Qur'an", shortLabel: 'PQ', guruRole: 'GURU_MAPEL' };
  }
  if (/^bam$|budayaalamminangkabau|muatanlokal|mulok/.test(n)) {
    const role = Number(kelasNum) >= 1 && Number(kelasNum) <= 2 ? 'GURU_KELAS' : 'GURU_MAPEL';
    return { kind: 'INTRA', raw: label, canonical: 'Budaya Alam Minangkabau', shortLabel: 'BAM', guruRole: role };
  }
  return { kind: 'INTRA', raw: label, canonical: label, shortLabel: label, guruRole: 'GURU_KELAS' };
}

export function normalizeJadwalGrid(rawGrid, slots = DEFAULT_SHIFT1_SLOTS) {
  const out = {};
  for (const day of DAYS_6) {
    out[day] = {};
    const srcDay = (rawGrid && typeof rawGrid === 'object' && rawGrid[day]) || {};
    for (const slot of slots) {
      const k = String(slot.jamKe);
      if (slot.jenis === 'ISTIRAHAT') {
        out[day][k] = 'ISTIRAHAT';
      } else {
        out[day][k] = cleanText(srcDay[k] ?? '');
      }
    }
  }
  return out;
}

export function convertLegacyRowsToGrid(rows, slots = DEFAULT_SHIFT1_SLOTS) {
  const grid = normalizeJadwalGrid({}, slots);
  if (!Array.isArray(rows) || rows.length === 0) return grid;
  const jpSlots = slots.filter(s => s.jenis !== 'ISTIRAHAT');
  rows.forEach((row, idx) => {
    const targetSlot = jpSlots[idx];
    if (!targetSlot) return;
    const k = String(targetSlot.jamKe);
    for (const day of DAYS_6) {
      grid[day][k] = cleanText(row[day] || '');
    }
  });
  return grid;
}

export function gridToLegacyRows(grid, slots = DEFAULT_SHIFT1_SLOTS) {
  return slots.map(slot => {
    const k = String(slot.jamKe);
    const row = { jamKe: slot.jamKe, jenis: slot.jenis, waktu: slot.waktu };
    for (const day of DAYS_6) {
      row[day] = slot.jenis === 'ISTIRAHAT' ? 'ISTIRAHAT' : cleanText(grid?.[day]?.[k] || '');
    }
    return row;
  });
}

export function buildJadwalSummary(grid, kelasRaw, slots = DEFAULT_SHIFT1_SLOTS) {
  const kelasNum = extractTingkatKelas(kelasRaw);
  const byMapel = {};
  const kokPerHari = { Senin: 0, Selasa: 0, Rabu: 0, Kamis: 0, Jumat: 0, Sabtu: 0 };
  let totalIN = 0;
  let totalKO = 0;

  for (const day of DAYS_6) {
    const dayObj = grid?.[day] || {};
    for (const slot of slots) {
      if (slot.jenis !== 'JP') continue;
      const cell = classifyJadwalCell(dayObj[String(slot.jamKe)], kelasNum);
      if (cell.kind === 'KOKURIKULER') {
        kokPerHari[day] += 1;
        totalKO += 1;
      } else if (cell.kind === 'INTRA') {
        if (!byMapel[cell.canonical]) {
          byMapel[cell.canonical] = {
            mapel: cell.canonical,
            shortLabel: cell.shortLabel,
            guruRole: cell.guruRole,
            jpPerMinggu: 0,
            jpPerHari: { Senin: 0, Selasa: 0, Rabu: 0, Kamis: 0, Jumat: 0, Sabtu: 0 },
            polaPertemuan: [],
            hariMengajar: []
          };
        }
        byMapel[cell.canonical].jpPerMinggu += 1;
        byMapel[cell.canonical].jpPerHari[day] += 1;
        totalIN += 1;
      }
    }
  }

  let totalGuruKelas = 0;
  let totalGuruMapel = 0;
  const mapelList = Object.values(byMapel).map(item => {
    const pola = [];
    const hariMengajar = [];
    for (const day of DAYS_6) {
      const jp = item.jpPerHari[day] || 0;
      if (jp > 0) {
        pola.push(jp);
        hariMengajar.push({ hari: day, jp });
      }
    }
    item.polaPertemuan = pola;
    item.hariMengajar = hariMengajar;
    if (item.guruRole === 'GURU_MAPEL') totalGuruMapel += item.jpPerMinggu;
    else totalGuruKelas += item.jpPerMinggu;
    return item;
  }).sort((a, b) => b.jpPerMinggu - a.jpPerMinggu || a.mapel.localeCompare(b.mapel));

  const kokPola = [];
  const kokHari = [];
  for (const day of DAYS_6) {
    if (kokPerHari[day] > 0) {
      kokPola.push(kokPerHari[day]);
      kokHari.push({ hari: day, jp: kokPerHari[day] });
    }
  }

  const koGuruMapel = totalKO >= 2 ? 2 : 0;
  const koGuruKelas = Math.max(0, totalKO - koGuruMapel);
  totalGuruKelas += koGuruKelas;
  totalGuruMapel += koGuruMapel;

  const standar = KURIKULUM_STANDAR_SD[kelasNum] || null;
  const warnings = [];
  if (standar) {
    if (totalIN !== standar.totalIN) {
      warnings.push(`Total JP Intrakurikuler (${totalIN} JP) berbeda dari acuan standar Kelas ${kelasNum} (${standar.totalIN} JP).`);
    }
    if (totalKO !== standar.totalKO) {
      warnings.push(`Total JP Kokurikuler (${totalKO} JP) berbeda dari acuan standar Kelas ${kelasNum} (${standar.totalKO} JP).`);
    }
  }

  return {
    kelas: kelasNum,
    mapelList,
    byMapel,
    kokurikuler: {
      jpPerMinggu: totalKO,
      jpPerHari: kokPerHari,
      polaPertemuan: kokPola,
      hariMengajar: kokHari,
      guruKelasJp: koGuruKelas,
      guruMapelJp: koGuruMapel
    },
    totalJpIN: totalIN,
    totalJpKO: totalKO,
    totalJp: totalIN + totalKO,
    totalGuruKelas,
    totalGuruMapel,
    standar,
    warnings
  };
}

/**
 * Menghitung JP Efektif Riil satu mapel dengan menyilangkan Jadwal (jpPerHari)
 * terhadap daftar hari efektif reguler harian per semester dari Kalender Pendidikan.
 */
export function hitungJpEfektifMapelDariKalender(mapelConfig, detailHariSem1 = [], detailHariSem2 = []) {
  const jpPerHari = mapelConfig?.jpPerHari || {};
  const jpPerMinggu = Number(mapelConfig?.jpPerMinggu || 0);

  const calcSem = (days) => {
    let totalJp = 0;
    const perBulan = {};
    for (const d of days || []) {
      if (d.dampak !== 'EFEKTIF') continue;
      const hari = d.namaHari === "Jum'at" ? 'Jumat' : d.namaHari;
      const jp = Number(jpPerHari[hari] || 0);
      if (jp > 0) {
        totalJp += jp;
        const ym = String(d.tanggal || '').slice(0, 7);
        perBulan[ym] = (perBulan[ym] || 0) + jp;
      }
    }
    return { totalJp, perBulan };
  };

  const hasCal = (detailHariSem1.length > 0 || detailHariSem2.length > 0);
  if (!hasCal) {
    return {
      modeHitung: 'JADWAL_SAJA',
      jpPerMinggu,
      totalJpEfektifS1: jpPerMinggu * 18,
      totalJpEfektifS2: jpPerMinggu * 18,
      totalJpEfektifTahun: jpPerMinggu * 36,
      perBulanS1: {},
      perBulanS2: {}
    };
  }

  const s1 = calcSem(detailHariSem1);
  const s2 = calcSem(detailHariSem2);
  return {
    modeHitung: 'JADWAL_X_KALENDER_HARIAN',
    jpPerMinggu,
    totalJpEfektifS1: s1.totalJp,
    totalJpEfektifS2: s2.totalJp,
    totalJpEfektifTahun: s1.totalJp + s2.totalJp,
    perBulanS1: s1.perBulan,
    perBulanS2: s2.perBulan
  };
}

export function bagiPertemuanDariPola(totalJp, polaPertemuan = []) {
  let remain = Math.max(0, Math.round(Number(totalJp || 0)));
  if (remain < 1) return [];
  const pola = (polaPertemuan || []).map(Number).filter(n => n > 0);
  if (pola.length === 0) {
    const out = [];
    if (remain <= 3) return [remain];
    if (remain % 2 !== 0) { out.push(3); remain -= 3; }
    while (remain > 0) { const step = Math.min(2, remain); out.push(step); remain -= step; }
    return out;
  }
  const out = [];
  let idx = 0;
  while (remain > 0 && idx < 100) {
    const step = pola[idx % pola.length];
    if (remain <= step) { out.push(remain); break; }
    if (remain - step === 1 && step >= 2) { out.push(step - 1); remain -= (step - 1); }
    else { out.push(step); remain -= step; }
    idx++;
  }
  return out;
}

export function getPresetJadwalSDN15(kelasRaw) {
  const num = extractTingkatKelas(kelasRaw);
  const base0 = { Senin: 'Upacara', Selasa: 'KAIH', Rabu: 'KAIH', Kamis: 'Lagu Nasional', Jumat: 'Kultum', Sabtu: 'Dhuha' };

  const mkGrid = (byDay) => {
    const g = {};
    for (const day of DAYS_6) {
      g[day] = { '0': base0[day], '5': 'ISTIRAHAT' };
      const arr = byDay[day] || [];
      [1, 2, 3, 4, 6, 7, 8, 9].forEach((jam, idx) => { g[day][String(jam)] = arr[idx] || ''; });
    }
    return g;
  };
  const mkShift2 = (byDay) => {
    const g = {};
    for (const day of DAYS_6) {
      g[day] = { '5': 'ISTIRAHAT' };
      const arr = byDay[day] || [];
      [1, 2, 3, 4, 6, 7, 8, 9].forEach((jam, idx) => { g[day][String(jam)] = arr[idx] || ''; });
    }
    return g;
  };

  const presets = {
    1: {
      grid: mkGrid({
        Senin: ['Upacara', 'PAIBP', 'PAIBP', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Bhs. Indonesia', '', ''],
        Selasa: ['MTK', 'MTK', 'Pend. Pancasila', 'Pend. Pancasila', 'Seni Rupa', 'Seni Rupa', '', ''],
        Rabu: ['MTK', 'MTK', 'PJOK', 'PJOK', 'Pend. Pancasila', 'Pend. Pancasila', '', ''],
        Kamis: ['PAIBP', 'Kokurikuler', 'Bhs. Indonesia', 'Bhs. Indonesia', 'BAM', 'BAM', '', ''],
        Jumat: ['PJOK', 'Kokurikuler', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Seni Rupa', '', '', ''],
        Sabtu: ['Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', '', '', '', '']
      }),
      gridShift2: null
    },
    2: {
      grid: mkGrid({
        Senin: ['Upacara', 'PJOK', 'PJOK', 'B. Inggris', 'B. Inggris', 'PAIBP', 'PAIBP', ''],
        Selasa: ['Pend. Pancasila', 'Pend. Pancasila', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Bhs. Indonesia', '', ''],
        Rabu: ['MTK', 'MTK', 'Bhs. Indonesia', 'Bhs. Indonesia', 'PAIBP', 'Kokurikuler', '', ''],
        Kamis: ['Bhs. Indonesia', 'Bhs. Indonesia', 'MTK', 'MTK', 'PJOK', 'Kokurikuler', '', ''],
        Jumat: ['Pend. Pancasila', 'Pend. Pancasila', 'MTK', 'Seni Budaya', 'Seni Budaya', 'Seni Budaya', '', ''],
        Sabtu: ['Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', '', '', '', '']
      }),
      gridShift2: null
    },
    3: {
      grid: mkGrid({
        Senin: ['Upacara', 'MTK', 'PJOK', 'PJOK', 'B. Inggris', 'B. Inggris', 'MTK', 'MTK'],
        Selasa: ['Pend. Pancasila', 'Pend. Pancasila', 'PJOK', 'Kokurikuler', 'IPAS', 'IPAS', 'MTK', 'MTK'],
        Rabu: ['PAIBP', 'Kokurikuler', 'BAM', 'BAM', 'Pend. Pancasila', 'Pend. Pancasila', 'Bhs. Indonesia', 'Bhs. Indonesia'],
        Kamis: ['Bhs. Indonesia', 'Bhs. Indonesia', 'PAIBP', 'PAIBP', 'Seni Budaya', 'Seni Budaya', 'Seni Budaya', ''],
        Jumat: ['Bhs. Indonesia', 'Bhs. Indonesia', 'Kokurikuler', 'IPAS', 'IPAS', 'IPAS', '', ''],
        Sabtu: ['Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', '', '', '', '']
      }),
      gridShift2: null
    },
    4: {
      grid: mkGrid({
        Senin: ['Upacara', 'PAIBP', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'PJOK', 'Pend. Pancasila', 'Pend. Pancasila'],
        Selasa: ['Bhs. Indonesia', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Bhs. Indonesia', 'PJOK', 'PJOK', 'MTK', 'MTK'],
        Rabu: ['Bhs. Indonesia', 'Bhs. Indonesia', 'B. Inggris', 'B. Inggris', 'Pend. Pancasila', 'Pend. Pancasila', 'Seni Budaya', 'Seni Budaya'],
        Kamis: ['PAIBP', 'PAIBP', 'MTK', 'MTK', 'MTK', 'IPAS', 'IPAS', 'IPAS'],
        Jumat: ['BAM', 'BAM', 'IPAS', 'IPAS', 'Seni Budaya', '', '', ''],
        Sabtu: ['Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', '', '', '', '']
      }),
      gridShift2: null
    },
    5: {
      grid: mkGrid({
        Senin: ['Upacara', 'PJOK', 'PJOK', 'MTK', 'MTK', 'Seni Rupa', 'Seni Rupa', 'Bhs. Indonesia'],
        Selasa: ['PJOK', 'Kokurikuler', 'IPAS', 'IPAS', 'Pend. Pancasila', 'Pend. Pancasila', 'BAM', 'BAM'],
        Rabu: ['B. Inggris', 'B. Inggris', 'MTK', 'MTK', 'Bhs. Indonesia', 'Bhs. Indonesia', 'IPAS', 'IPAS'],
        Kamis: ['Bhs. Indonesia', 'Bhs. Indonesia', 'PAIBP', 'PAIBP', 'Pend. Pancasila', 'Pend. Pancasila', 'KKA', 'KKA'],
        Jumat: ['PAIBP', 'Kokurikuler', 'Seni Rupa', 'IPAS', 'Bhs. Indonesia', 'MTK', '', ''],
        Sabtu: ['Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', '', '', '']
      }),
      gridShift2: mkShift2({
        Senin: ['PJOK', 'PJOK', 'MTK', 'MTK', 'Seni Rupa', 'Seni Rupa', 'Bhs. Indonesia', ''],
        Selasa: ['PJOK', 'Kokurikuler', 'IPAS', 'IPAS', 'Pend. Pancasila', 'Pend. Pancasila', 'BAM', 'BAM'],
        Rabu: ['B. Inggris', 'B. Inggris', 'MTK', 'MTK', 'Bhs. Indonesia', 'Bhs. Indonesia', 'IPAS', 'IPAS'],
        Kamis: ['Bhs. Indonesia', 'Bhs. Indonesia', 'PAIBP', 'PAIBP', 'Pend. Pancasila', 'Pend. Pancasila', 'KKA', 'KKA'],
        Jumat: ['PAIBP', 'Kokurikuler', 'Seni Rupa', 'IPAS', 'Bhs. Indonesia', 'MTK', '', ''],
        Sabtu: ['', '', '', '', '', '', '', '']
      })
    },
    6: {
      grid: mkGrid({
        Senin: ['Upacara', 'B. Inggris', 'B. Inggris', 'PJOK', 'PJOK', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Bhs. Indonesia'],
        Selasa: ['PJOK', 'Kokurikuler', 'MTK', 'MTK', 'IPAS', 'Pend. Pancasila', 'Pend. Pancasila', 'Bhs. Indonesia'],
        Rabu: ['IPAS', 'IPAS', 'BAM', 'BAM', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Seni Budaya', 'Seni Budaya'],
        Kamis: ['MTK', 'MTK', 'MTK', 'Seni Budaya', 'KKA', 'KKA', 'PAIBP', 'PAIBP'],
        Jumat: ['IPAS', 'IPAS', 'PAIBP', 'Kokurikuler', 'Pend. Pancasila', 'Pend. Pancasila', '', ''],
        Sabtu: ['Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', 'Kokurikuler', '', '', '']
      }),
      gridShift2: mkShift2({
        Senin: ['B. Inggris', 'B. Inggris', 'PJOK', 'PJOK', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Bhs. Indonesia', ''],
        Selasa: ['PJOK', 'Kokurikuler', 'MTK', 'MTK', 'IPAS', 'Pend. Pancasila', 'Pend. Pancasila', 'Bhs. Indonesia'],
        Rabu: ['IPAS', 'IPAS', 'BAM', 'BAM', 'Bhs. Indonesia', 'Bhs. Indonesia', 'Seni Budaya', 'Seni Budaya'],
        Kamis: ['MTK', 'MTK', 'MTK', 'Seni Budaya', 'KKA', 'KKA', 'PAIBP', 'PAIBP'],
        Jumat: ['', '', '', '', 'Pend. Pancasila', 'Pend. Pancasila', '', ''],
        Sabtu: ['', '', '', '', '', '', '', '']
      })
    }
  };

  return presets[num] || presets[1];
}

export function parseJadwalTabularRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Berkas jadwal kosong.');
  }
  let headerIdx = -1;
  const colMap = {};

  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const line = (rows[r] || []).map(cleanText);
    const hasSenin = line.some(c => /^senin$/i.test(c));
    const hasSelasa = line.some(c => /^selasa$/i.test(c));
    if (hasSenin && hasSelasa) {
      headerIdx = r;
      line.forEach((cell, idx) => {
        const n = normToken(cell);
        if (n === 'jamke' || n === 'jam') colMap.jamKe = idx;
        else if (n === 'shift' || n === 'bulan') colMap.shift = idx;
        else if (n === 'senin') colMap.Senin = idx;
        else if (n === 'selasa') colMap.Selasa = idx;
        else if (n === 'rabu') colMap.Rabu = idx;
        else if (n === 'kamis') colMap.Kamis = idx;
        else if (n === 'jumat') colMap.Jumat = idx;
        else if (n === 'sabtu') colMap.Sabtu = idx;
      });
      break;
    }
  }

  if (headerIdx < 0) {
    throw new Error('Header hari (Senin, Selasa, ...) tidak ditemukan pada berkas Excel/CSV.');
  }

  const grid1 = normalizeJadwalGrid({}, DEFAULT_SHIFT1_SLOTS);
  let grid2 = null;
  let inShift2 = false;

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    if (colMap.shift !== undefined) {
      const sh = cleanText(row[colMap.shift]).toUpperCase();
      if (sh === 'II' || sh === '2' || /SIANG/.test(sh)) inShift2 = true;
      else if (sh === 'I' || sh === '1' || /PAGI/.test(sh)) inShift2 = false;
    }
    const jamText = colMap.jamKe !== undefined ? cleanText(row[colMap.jamKe]) : '';
    if (!/^[0-9]$/.test(jamText)) continue;
    const jamNum = Number(jamText);
    if (inShift2 && !grid2) grid2 = normalizeJadwalGrid({}, DEFAULT_SHIFT2_SLOTS);
    const target = inShift2 ? grid2 : grid1;
    for (const day of DAYS_6) {
      if (colMap[day] !== undefined && target[day]) {
        target[day][String(jamNum)] = cleanText(row[colMap[day]]);
      }
    }
  }

  return { grid: grid1, gridShift2: grid2, useShift2: Boolean(grid2) };
}

export function getDefaultTingkatMapel(metaOrName) {
  const kode = typeof metaOrName === 'object' ? String(metaOrName?.kode_nilai_akademik || '').toUpperCase() : '';
  const nama = typeof metaOrName === 'object'
    ? `${metaOrName?.mapel_db_gtk || ''} ${metaOrName?.nama_cetak_pts || ''}`.toUpperCase()
    : String(metaOrName || '').toUpperCase();
  if (kode === 'KKA' || /\bKKA\b|KODING|KECERDASAN\s+ARTIFISIAL/.test(nama)) {
    return [5, 6];
  }
  if (kode === 'IPAS' || /\bIPAS\b|ILMU\s+PENGETAHUAN\s+ALAM\s+DAN\s+SOSIAL/.test(nama)) {
    return [3, 4, 5, 6];
  }
  if (kode === 'B_INGG' || kode === 'BING' || /BAHASA\s+INGGRIS|\bB\.?\s*ING/.test(nama)) {
    return [3, 4, 5, 6];
  }
  return [1, 2, 3, 4, 5, 6];
}

export function isMapelApplicableForKelas(metaOrName, kelasRaw) {
  const tingkat = extractTingkatKelas(kelasRaw);
  if (!tingkat) return true;
  if (metaOrName && typeof metaOrName === 'object' && Array.isArray(metaOrName.tingkat_berlaku)) {
    return metaOrName.tingkat_berlaku.map(Number).includes(tingkat);
  }
  return getDefaultTingkatMapel(metaOrName).includes(tingkat);
}
