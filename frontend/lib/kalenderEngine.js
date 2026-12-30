export const KALENDER_TEMPLATE_HEADERS = Object.freeze([
  'Tanggal_Mulai',
  'Tanggal_Selesai',
  'Nama_Kegiatan',
  'Kategori',
  'Hari_Efektif_KBM',
  'Berlaku_Kelas'
]);

const VALID_KATEGORI = new Set([
  'LIBUR_NASIONAL',
  'LIBUR_KEAGAMAAN',
  'LIBUR_SEMESTER',
  'MPLS',
  'PTS',
  'SAS',
  'ASESMEN',
  'PENGOLAHAN_NILAI',
  'RAPOR',
  'RAMADAN',
  'KEGIATAN_SEKOLAH',
  'INFORMASI'
]);

const NON_EFEKTIF_KATEGORI = new Set([
  'LIBUR_NASIONAL',
  'LIBUR_KEAGAMAAN',
  'LIBUR_SEMESTER',
  'MPLS',
  'PENGOLAHAN_NILAI',
  'RAPOR',
  'RAMADAN'
]);

export function normalizeIsoDate(val) {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val ?? '').trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

export function normalizeKategoriKalender(raw, namaKegiatan = '') {
  const up = String(raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (VALID_KATEGORI.has(up)) return up;
  const text = `${up} ${String(namaKegiatan || '').toUpperCase()}`;
  if (text.includes('MPLS') || text.includes('PENGENALAN LINGKUNGAN')) return 'MPLS';
  if (text.includes('PTS') || text.includes('TENGAH SEMESTER') || text.includes('STS')) return 'PTS';
  if (text.includes('SAS') || text.includes('SUMATIF AKHIR') || text.includes('PAS')) return 'SAS';
  if (text.includes('ASESMEN') || text.includes('ANBK') || text.includes('UJIAN')) return 'ASESMEN';
  if (text.includes('CLASS MEETING') || text.includes('PENGOLAHAN NILAI')) return 'PENGOLAHAN_NILAI';
  if (text.includes('RAPOR') || text.includes('RAPORT')) return 'RAPOR';
  if (text.includes('RAMADAN') || text.includes('RAMADHAN')) return 'RAMADAN';
  if (text.includes('LIBUR SEMESTER') || text.includes('LIBUR AKHIR TAHUN')) return 'LIBUR_SEMESTER';
  if (text.includes('IDUL') || text.includes('MAULID') || text.includes('ISRA') || text.includes('NATAL') || text.includes('NYEPI') || text.includes('WAISAK') || text.includes('ISA') || text.includes('MUHARAM') || text.includes('IMLEK')) return 'LIBUR_KEAGAMAAN';
  if (text.includes('LIBUR') || text.includes('CUTI') || text.includes('KEMERDEKAAN') || text.includes('HUT RI') || text.includes('PANCASILA') || text.includes('BURUH') || text.includes('TAHUN BARU')) return 'LIBUR_NASIONAL';
  return 'KEGIATAN_SEKOLAH';
}

export function defaultIsHariEfektif(kategori, explicitVal = '') {
  const ex = String(explicitVal ?? '').trim().toUpperCase();
  if (ex === 'YA' || ex === 'TRUE' || ex === 'EFEKTIF' || ex === '1') return true;
  if (ex === 'TIDAK' || ex === 'FALSE' || ex === 'LIBUR' || ex === 'NONREGULER' || ex === '0') return false;
  return !NON_EFEKTIF_KATEGORI.has(kategori);
}

/**
 * Preset resmi Kalender Pendidikan Dinas Pendidikan Kabupaten Pesisir Selatan TP 2026/2027
 * (Keputusan Kepala Dinas Pendidikan Kab. Pesisir Selatan Nomor 100.3.3/94/DPD/2026).
 */
export function getPresetKalenderPessel20262027() {
  const raw = [
    ['2026-07-01', '2026-07-11', 'Libur Awal Tahun Pelajaran 2026/2027', 'LIBUR_SEMESTER', false],
    ['2026-07-09', '2026-07-11', 'Kegiatan Awal Masuk / MPLS', 'MPLS', false],
    ['2026-08-17', '2026-08-17', 'Hari Ulang Tahun Kemerdekaan RI', 'LIBUR_NASIONAL', false],
    ['2026-08-25', '2026-08-25', 'Maulid Nabi Muhammad SAW', 'LIBUR_KEAGAMAAN', false],
    ['2026-09-21', '2026-09-26', 'Perkiraan Penilaian Tengah Semester (PTS) Ganjil', 'PTS', true],
    ['2026-12-07', '2026-12-12', 'Sumatif Akhir Semester (SAS) Ganjil', 'SAS', true],
    ['2026-12-14', '2026-12-18', 'Class Meeting & Pengolahan Nilai Rapor', 'PENGOLAHAN_NILAI', false],
    ['2026-12-19', '2026-12-19', 'Penyerahan Rapor Semester Ganjil', 'RAPOR', false],
    ['2026-12-21', '2027-01-02', 'Libur Semester Ganjil', 'LIBUR_SEMESTER', false],
    ['2026-12-24', '2026-12-25', 'Cuti Bersama & Hari Raya Natal', 'LIBUR_KEAGAMAAN', false],
    ['2027-01-01', '2027-01-01', 'Tahun Baru 2027 Masehi', 'LIBUR_NASIONAL', false],
    ['2027-01-05', '2027-01-05', 'Isra Mikraj Nabi Muhammad SAW 1448 H', 'LIBUR_KEAGAMAAN', false],
    ['2027-02-05', '2027-02-11', 'Perkiraan Libur Awal Ramadan 1448 H', 'RAMADAN', false],
    ['2027-02-06', '2027-02-06', 'Tahun Baru Imlek', 'LIBUR_NASIONAL', false],
    ['2027-03-04', '2027-03-17', 'Perkiraan Libur Hari Raya Idulfitri 1448 H', 'LIBUR_KEAGAMAAN', false],
    ['2027-03-08', '2027-03-08', 'Hari Raya Nyepi', 'LIBUR_KEAGAMAAN', false],
    ['2027-03-26', '2027-03-26', 'Wafat Isa Almasih', 'LIBUR_KEAGAMAAN', false],
    ['2027-05-01', '2027-05-01', 'Hari Buruh Internasional', 'LIBUR_NASIONAL', false],
    ['2027-05-06', '2027-05-06', 'Kenaikan Isa Almasih', 'LIBUR_KEAGAMAAN', false],
    ['2027-05-17', '2027-05-17', 'Hari Raya Iduladha 1448 H', 'LIBUR_KEAGAMAAN', false],
    ['2027-05-20', '2027-05-20', 'Hari Raya Waisak', 'LIBUR_KEAGAMAAN', false],
    ['2027-06-01', '2027-06-01', 'Hari Lahir Pancasila', 'LIBUR_NASIONAL', false],
    ['2027-06-06', '2027-06-06', 'Tahun Baru Islam 1449 H', 'LIBUR_KEAGAMAAN', false],
    ['2027-06-07', '2027-06-12', 'Sumatif Akhir Semester (SAS) Genap', 'SAS', true],
    ['2027-06-14', '2027-06-18', 'Class Meeting & Pengolahan Nilai Rapor', 'PENGOLAHAN_NILAI', false],
    ['2027-06-19', '2027-06-19', 'Penyerahan Rapor Semester Genap', 'RAPOR', false],
    ['2027-06-21', '2027-06-30', 'Libur Akhir Tahun Pelajaran', 'LIBUR_SEMESTER', false]
  ];
  return raw.map(([mulai, selesai, namaKegiatan, kategori, isHariEfektif]) => ({
    mulai,
    selesai,
    namaKegiatan,
    kategori,
    isHariEfektif,
    berlakuUntuk: 'SEMUA'
  }));
}

function normHdr(v) {
  return String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

const HDR_MAP = {
  mulai: ['tanggalmulai', 'tglmulai', 'mulai', 'tanggal', 'tgl', 'start'],
  selesai: ['tanggalselesai', 'tglselesai', 'selesai', 'akhir', 'end'],
  namaKegiatan: ['namakegiatan', 'kegiatan', 'agenda', 'keterangan', 'uraian'],
  kategori: ['kategori', 'jenis', 'tipe'],
  efektif: ['hariefektifkbm', 'hariefektif', 'efektif', 'dampak', 'status'],
  berlakuUntuk: ['berlakukelas', 'berlakuuntuk', 'kelas']
};

export function parseKalenderExcelRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Berkas Excel/CSV kalender kosong.');
  }
  let headerIdx = -1;
  let colMap = {};
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const line = rows[r] || [];
    const cand = {};
    line.forEach((cell, idx) => {
      const n = normHdr(cell);
      if (!n) return;
      for (const [field, aliases] of Object.entries(HDR_MAP)) {
        if (cand[field] === undefined && aliases.includes(n)) cand[field] = idx;
      }
    });
    if (cand.mulai !== undefined && cand.namaKegiatan !== undefined) {
      headerIdx = r;
      colMap = cand;
      break;
    }
  }
  if (headerIdx < 0) {
    throw new Error('Header kolom tidak dikenali. Gunakan Template Excel Kalender (Tanggal_Mulai, Tanggal_Selesai, Nama_Kegiatan, Kategori, Hari_Efektif_KBM).');
  }

  const events = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const get = (f) => (colMap[f] !== undefined ? row[colMap[f]] : '');
    const mulai = normalizeIsoDate(get('mulai'));
    const namaKegiatan = String(get('namaKegiatan') ?? '').trim();
    if (!mulai || !namaKegiatan) continue;
    const selesaiRaw = normalizeIsoDate(get('selesai'));
    const selesai = selesaiRaw && selesaiRaw >= mulai ? selesaiRaw : mulai;
    const kategori = normalizeKategoriKalender(get('kategori'), namaKegiatan);
    const isHariEfektif = defaultIsHariEfektif(kategori, get('efektif'));
    const berlakuUntuk = String(get('berlakuUntuk') || 'SEMUA').trim() || 'SEMUA';
    events.push({ mulai, selesai, namaKegiatan, kategori, isHariEfektif, berlakuUntuk });
  }
  if (events.length === 0) {
    throw new Error('Tidak ada baris agenda kalender yang valid ditemukan.');
  }
  return events;
}

export function expandKalenderEventsToEntries(events) {
  const byDate = new Map();
  for (const ev of events || []) {
    const mulai = normalizeIsoDate(ev.mulai);
    const selesai = normalizeIsoDate(ev.selesai) || mulai;
    const nama = String(ev.namaKegiatan || ev.keterangan || '').trim();
    if (!mulai || !nama) continue;
    const start = new Date(`${mulai}T00:00:00`);
    const end = new Date(`${selesai >= mulai ? selesai : mulai}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;

    const cursor = new Date(start);
    let guard = 0;
    while (cursor <= end && guard < 180) {
      if (cursor.getDay() !== 0) { // Minggu otomatis libur rutin
        const y = cursor.getFullYear();
        const m = String(cursor.getMonth() + 1).padStart(2, '0');
        const d = String(cursor.getDate()).padStart(2, '0');
        const iso = `${y}-${m}-${d}`;
        const kategori = normalizeKategoriKalender(ev.kategori, nama);
        const isHariEfektif = typeof ev.isHariEfektif === 'boolean'
          ? ev.isHariEfektif
          : defaultIsHariEfektif(kategori, ev.isHariEfektif);
        byDate.set(iso, {
          tanggal: iso,
          kategori,
          keterangan: nama,
          berlakuUntuk: String(ev.berlakuUntuk || 'SEMUA').trim() || 'SEMUA',
          isHariEfektif: isHariEfektif ? 'YA' : 'TIDAK'
        });
      }
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
}
