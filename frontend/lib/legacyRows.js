const scope = 'tahun_pelajaran semester kelas';
const subject = `${scope} mapel`;
const subjectKey = `${scope} mapel_key`;
const student = `${scope} nisn`;

// Source order follows PN_SCHEMAS. The second list is the PostgreSQL primary key.
const schemas = {
  pn_config: ['key value keterangan', 'key'],
  pn_mapel_meta: ['id_mapel mapel_db_gtk nama_cetak_pts kode_nilai_akademik kategori_pts urutan_pts kode_mapel_d2 metode_hitung_default kktp_min', 'id_mapel'],
  pn_periode_setting: [`${subject} mode_pts bobot_harian_pts bobot_ujian_pts metode_sas dikunci_admin updated_by updated_at`, subjectKey],
  pn_kalender: ['tanggal tahun_pelajaran semester kategori keterangan berlaku_kelas masuk_efektif updated_at', 'tanggal berlaku_key'],
  pn_siswa_non_dapodik: ['kunci_siswa nisn nama kelas_baku nis_sementara jk_override aksi_operator catatan updated_at', 'kunci_siswa'],
  pn_absen_log: [`tanggal ${student} status catatan input_by updated_at`, 'tanggal kelas nisn'],
  pn_absen_rekap: ['tahun_pelajaran semester bulan kelas nisn sakit izin alpa mode_input updated_at', 'kelas bulan nisn'],
  pn_siswa_erapor_map: ['kelas_mapel_key nisn uuid_siswa_b uuid_anggota_c kode_d baris_excel', 'kelas_mapel_key nisn'],
  pn_master_tp: [`id_tp ${subject} kode_tp deskripsi_tp uuid_tp_row4 kolom_excel bobot_persen masuk_pts`, 'id_tp'],
  pn_formatif: [`id tanggal ${subject} nisn id_tp jenis level_kktp catatan tindak_lanjut input_by`, 'id'],
  pn_nilai_harian_header: [`id_penilaian ${subject} id_tp nama_kolom teknik tanggal bobot masuk_pts created_by`, 'id_penilaian'],
  pn_nilai_harian_detail: ['id_penilaian nisn nilai_awal nilai_remedial nilai_dipakai updated_by updated_at', 'id_penilaian nisn'],
  pn_ujian_periode: [`${subject} nisn nilai_pts nilai_sas override_tr_json updated_by updated_at`, `${subjectKey} nisn`],
  pn_kokurikuler: [`${student} dimensi_kuat dimensi_penguatan deskripsi_final updated_at`, student],
  pn_ekskul_wali: [`${student} ekskul_json sakit_manual izin_manual alpa_manual catatan_wali updated_at`, student],
  pn_portofolio: [`id tanggal ${subject} nisn judul_karya file_id_drive refleksi_guru`, 'id'],
  pn_jurnal_guru: [`id tanggal ${subject} nip_guru id_tp ringkasan_materi jml_hadir tidak_hadir_text catatan`, 'id'],
  pn_rpp_prota_promes: [`id jenis_dok ${subject} nip_guru judul payload_json updated_at`, 'id'],
  pn_jadwal_piket: ['tahun_pelajaran kelas jenis payload_json updated_at', 'tahun_pelajaran kelas jenis'],
  pn_inventaris_kelas: ['id tahun_pelajaran kelas nama_barang jumlah kondisi_baik kondisi_rusak_ringan kondisi_rusak_berat keterangan', 'id']
};

class InvalidRow extends Error {}
function check(condition, field) {
  if (!condition) throw new InvalidRow(`${field} tidak valid.`);
}

function normalizeMapel(value) {
  return value.trim().toUpperCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
}

export function createMapelKey(metadata = []) {
  const aliases = new Map();
  for (const meta of metadata) {
    const id = normalizeMapel(meta.id_mapel);
    for (const value of [id, meta.mapel_db_gtk, meta.nama_cetak_pts, meta.kode_nilai_akademik]) {
      if (!value) continue;
      const alias = normalizeMapel(value);
      check(!aliases.has(alias) || aliases.get(alias) === id, 'Alias mapel ganda');
      aliases.set(alias, id);
    }
  }
  return value => {
    const key = normalizeMapel(value);
    return aliases.get(key) ?? key;
  };
}

function kelas(value) {
  if (!value || value === '-') return '';
  const text = value.toUpperCase().replace(/^(KELAS|KLS)\.?\s*/, '').replace(/[-_.\s]+/g, ' ').trim();
  const match = /^(VI|IV|V|III|II|I|[1-6])\s*([A-Z]?)$/.exec(text);
  if (!match) return value.replace(/\s+/g, ' ');
  const grade = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'].indexOf(match[1]);
  return `Kelas ${grade > 0 ? grade : match[1]} ${match[2]}`.trim();
}

function date(value) {
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  const iso = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : value;
  const parsed = new Date(iso);
  check(/^\d{4}-\d{2}-\d{2}$/.test(iso) && parsed.getUTCFullYear() > 0 && parsed.toISOString().startsWith(iso), 'Tanggal');
  return iso;
}

function timestamp(value) {
  const match = /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)?$/.exec(value);
  check(match, 'updated_at');
  date(match[1]);
  const time = Date.parse(value.replace(' ', 'T') + (match[3] ? '' : '+07:00'));
  check(Number.isFinite(time), 'updated_at');
  return new Date(time).toISOString();
}

const decimals = {
  nilai_awal: [null, 100], nilai_remedial: [null, 100], nilai_dipakai: [null, 100],
  nilai_pts: [null, 100], nilai_sas: [null, 100], kktp_min: [70, 100],
  bobot_harian_pts: [50, 999.99], bobot_ujian_pts: [50, 999.99], bobot_persen: [0, 9999.99], bobot: [1, 9999.99]
};
const integers = {
  urutan_pts: 99, sakit: 0, izin: 0, alpa: 0, baris_excel: 0, sakit_manual: null, izin_manual: null, alpa_manual: null,
  jml_hadir: 0, jumlah: 0, kondisi_baik: 0, kondisi_rusak_ringan: 0, kondisi_rusak_berat: 0
};
const flags = { masuk_pts: true, masuk_efektif: false, dikunci_admin: false };
const defaults = {
  kategori_pts: 'WAJIB', metode_hitung_default: 'RATA_RATA', mode_pts: 'MODE_2_GABUNGAN', metode_sas: 'RATA_RATA',
  kategori: 'LIBUR', berlaku_kelas: 'SEMUA', mode_input: 'HARIAN', teknik: 'TES_TULIS', tidak_hadir_text: 'NIHIL'
};

function parseCell(field, value) {
  if (field in decimals) {
    const [fallback, max] = decimals[field];
    if (!value) return fallback;
    const number = Number(value.replace(',', '.'));
    check(/^\d+(?:[.,]\d{1,2}0*)?$/.test(value) && number <= max, field);
    return number;
  }
  if (field in integers) {
    if (!value) return integers[field];
    check(/^\d+$/.test(value) && Number(value) <= 2147483647, field);
    return Number(value);
  }
  if (field in flags) {
    if (!value) return flags[field];
    check(/^(YA|TRUE|1|TIDAK|FALSE|0)$/i.test(value), field);
    return /^(YA|TRUE|1)$/i.test(value);
  }
  if (field.endsWith('_json')) {
    let result;
    try {
      result = JSON.parse(value || (field === 'ekskul_json' ? '[]' : '{}'));
    } catch {
      throw new InvalidRow(`JSON ${field} tidak valid.`);
    }
    check(result !== null && typeof result === 'object', field);
    if (field !== 'payload_json') check(Array.isArray(result) === (field === 'ekskul_json'), field);
    return result;
  }
  return value || defaults[field] || '';
}

function periode(row) {
  row.mode_pts = row.mode_pts.toUpperCase();
  check(['MODE_1_MURNI_PTS', 'MODE_2_GABUNGAN'].includes(row.mode_pts), 'mode_pts');
  check(row.mode_pts === 'MODE_1_MURNI_PTS' || row.bobot_harian_pts + row.bobot_ujian_pts > 0, 'Bobot PTS');
  const [method, ...weights] = row.metode_sas.toUpperCase().split('|');
  check(['RATA_RATA', 'BOBOT_TP', 'PERSEN_TUNTAS_TP'].includes(method), 'metode_sas');
  row.metode_sas = method;
  row.bobot_sas = weights.length ? weights.map(Number) : [50, 0, 50];
  check(weights.every(w => /^\d+$/.test(w)) && row.bobot_sas.length === 3 &&
    row.bobot_sas.reduce((a, b) => a + b, 0) === 100, 'Bobot SAS');
}

function convertRow(table, columns, cells, mapelKey, position) {
  check(cells.length === columns.length, 'Jumlah kolom');
  const row = {};
  columns.forEach((field, i) => {
    const value = cells[i].trim();
    if (field === 'updated_at') {
      if (value) row.updated_at = timestamp(value);
    } else {
      row[field.replace(/_json$/, '')] = parseCell(field, value);
    }
  });
  if ('tahun_pelajaran' in row) {
    row.tahun_pelajaran = row.tahun_pelajaran.replace(/\s*[-/]\s*/, '/');
    check(/^\d{4}\/\d{4}$/.test(row.tahun_pelajaran), 'tahun_pelajaran');
  }
  if ('semester' in row) {
    row.semester = row.semester.toUpperCase();
    check(['I', 'II'].includes(row.semester), 'semester');
  }
  if ('kelas' in row) {
    row.kelas = kelas(row.kelas);
    check(row.kelas, 'kelas');
  }
  if ('nisn' in row) {
    if (/^\d{5,12}$/.test(row.nisn) && !/^0+$/.test(row.nisn)) row.nisn = row.nisn.padStart(10, '0');
    check(table === 'pn_siswa_non_dapodik' || row.nisn, 'nisn');
  }
  if ('mapel' in row) {
    row.mapel_key = mapelKey(row.mapel);
    check(table === 'pn_portofolio' || row.mapel_key, 'mapel');
  }
  if ('tanggal' in row) row.tanggal = !row.tanggal && table === 'pn_nilai_harian_header' ? null : date(row.tanggal);
  switch (table) {
    case 'pn_periode_setting': periode(row); break;
    case 'pn_kalender':
      row.berlaku_kelas = row.berlaku_kelas.toUpperCase() === 'SEMUA' ? 'SEMUA' : kelas(row.berlaku_kelas);
      row.berlaku_key = row.berlaku_kelas.toUpperCase();
      break;
    case 'pn_siswa_non_dapodik': row.kelas_baku = kelas(row.kelas_baku); break;
    case 'pn_absen_log':
      row.status = row.status.toUpperCase();
      check(['S', 'I', 'A', 'T'].includes(row.status), 'Status absensi');
      break;
    case 'pn_absen_rekap': {
      const month = /^(?:(\d{4})-)?(0?[1-9]|1[0-2])$/.exec(row.bulan);
      check(month, 'bulan');
      const year = month[1] || row.tahun_pelajaran.split('/')[Number(month[2]) < 7 ? 1 : 0];
      row.bulan = `${year}-${month[2].padStart(2, '0')}`;
      row.mode_input = row.mode_input.toUpperCase();
      check(['HARIAN', 'REKAP_MANUAL'].includes(row.mode_input), 'mode_input');
      break;
    }
    case 'pn_siswa_erapor_map': {
      const parts = row.kelas_mapel_key.split('|');
      check(parts.length === 2 && kelas(parts[0].trim()) && mapelKey(parts[1]), 'kelas_mapel_key');
      row.kelas_mapel_key = `${kelas(parts[0].trim())}|${mapelKey(parts[1])}`;
      break;
    }
    case 'pn_master_tp':
    case 'pn_nilai_harian_header': row.urutan = position; break;
    case 'pn_formatif': row.jenis ||= 'FORMATIF_PROSES'; break;
  }
  return row;
}

export function convertLegacy(tables) {
  const rows = {};
  const errors = [];
  const headers = new Set();
  let mapelKey = createMapelKey();
  for (const [table, [fields, key]] of Object.entries(schemas)) {
    if (!Object.hasOwn(tables, table)) continue;
    const columns = fields.split(' ');
    const primary = key.split(' ');
    const seen = new Set();
    rows[table] = [];
    if (!Array.isArray(tables[table])) {
      errors.push({ table, row: 2, message: 'Format tabel tidak valid.' });
      continue;
    }
    tables[table].forEach((cells, index) => {
      try {
        check(Array.isArray(cells) && cells.every(v => typeof v === 'string' && !v.includes('\0')), 'Format baris');
        if (cells.every(v => !v.trim())) return;
        const row = convertRow(table, columns, cells, mapelKey, index + 1);
        for (const field of primary) check(row[field], field);
        const id = JSON.stringify(primary.map(field => row[field]));
        if (seen.has(id)) throw new InvalidRow('Kunci utama duplikat.');
        if (table === 'pn_mapel_meta') mapelKey = createMapelKey([...rows[table], row]);
        if (table === 'pn_nilai_harian_header') headers.add(row.id_penilaian);
        if (table === 'pn_nilai_harian_detail') check(headers.has(row.id_penilaian), 'Referensi header penilaian');
        seen.add(id);
        rows[table].push(row);
      } catch (error) {
        errors.push({ table, row: index + 2, message: error instanceof InvalidRow ? error.message : 'Baris tidak valid.' });
      }
    });
  }
  return { rows, errors };
}
