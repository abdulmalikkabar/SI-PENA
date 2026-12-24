/**
 * 01_Config_Utils.gs
 * Konstanta skema 21 tab pn_*, proteksi read-only tab existing, LockService,
 * CacheService (chunk-safe >100KB), koneksi SS_ID, dan normalisasi data Indonesia.
 *
 * ATURAN KETAT:
 * - DILARANG melakukan operasi tulis ke tab existing (db_siswa, db_gtk,
 *   rekap_siswa_masuk, User, Nilai_Akademik, Mutasi_Siswa, DataMapel),
 *   KECUALI penulisan header rekap_siswa_keluar di initPenilaianSheets()
 *   hanya apabila tab tersebut benar-benar kosong (0 baris & 0 kolom).
 */

const CACHE_TTL = 600;       // 10 menit untuk cache referensi
const SESSION_TTL = 21600;   // 6 jam untuk token sesi login
const LOCK_TIMEOUT_MS = 15000;
const CACHE_CHUNK_SIZE = 85000; // Aman di bawah batas 100KB per key CacheService

const EXISTING_SHEETS = Object.freeze({
  SISWA: 'db_siswa',
  GTK: 'db_gtk',
  MASUK: 'rekap_siswa_masuk',
  KELUAR: 'rekap_siswa_keluar',
  USER_ADMIN: 'User'
});

const PROTECTED_EXISTING_SHEETS = Object.freeze([
  'db_siswa',
  'db_gtk',
  'rekap_siswa_masuk',
  'rekap_siswa_keluar',
  'User',
  'Nilai_Akademik',
  'Mutasi_Siswa',
  'DataMapel'
]);

const CACHE_KEYS = Object.freeze({
  CONFIG: 'pn_config_v2',
  MAPEL_META: 'pn_mapel_meta_v2',
  GTK: 'ref_db_gtk_v2',
  ROSTER: 'roster_merged_v2',
  KALENDER_PREFIX: 'pn_kalender_v2_'
});

const PN_SCHEMAS = Object.freeze({
  pn_config: ['key', 'value', 'keterangan'],
  pn_auth: ['nip', 'role', 'pin_hash', 'salt', 'aktif', 'updated_at'],
  pn_mapel_meta: [
    'id_mapel', 'mapel_db_gtk', 'nama_cetak_pts', 'kode_nilai_akademik',
    'kategori_pts', 'urutan_pts', 'kode_mapel_d2', 'metode_hitung_default', 'kktp_min'
  ],
  pn_periode_setting: [
    'tahun_pelajaran', 'semester', 'kelas', 'mapel',
    'mode_pts', 'bobot_harian_pts', 'bobot_ujian_pts',
    'metode_sas', 'dikunci_admin', 'updated_by', 'updated_at'
  ],
  pn_kalender: [
    'tanggal', 'tahun_pelajaran', 'semester', 'kategori',
    'keterangan', 'berlaku_kelas', 'masuk_efektif', 'updated_at'
  ],
  pn_siswa_non_dapodik: [
    'kunci_siswa', 'nisn', 'nama', 'kelas_baku', 'nis_sementara',
    'jk_override', 'aksi_operator', 'catatan', 'updated_at'
  ],
  pn_absen_log: [
    'tanggal', 'tahun_pelajaran', 'semester', 'kelas', 'nisn',
    'status', 'catatan', 'input_by', 'updated_at'
  ],
  pn_absen_rekap: [
    'tahun_pelajaran', 'semester', 'bulan', 'kelas', 'nisn',
    'sakit', 'izin', 'alpa', 'mode_input', 'updated_at'
  ],
  pn_siswa_erapor_map: [
    'kelas_mapel_key', 'nisn', 'uuid_siswa_b', 'uuid_anggota_c', 'kode_d', 'baris_excel'
  ],
  pn_master_tp: [
    'id_tp', 'tahun_pelajaran', 'semester', 'kelas', 'mapel',
    'kode_tp', 'deskripsi_tp', 'uuid_tp_row4', 'kolom_excel', 'bobot_persen', 'masuk_pts'
  ],
  pn_formatif: [
    'id', 'tanggal', 'tahun_pelajaran', 'semester', 'kelas', 'mapel',
    'nisn', 'id_tp', 'jenis', 'level_kktp', 'catatan', 'tindak_lanjut', 'input_by'
  ],
  pn_nilai_harian_header: [
    'id_penilaian', 'tahun_pelajaran', 'semester', 'kelas', 'mapel',
    'id_tp', 'nama_kolom', 'teknik', 'tanggal', 'bobot', 'masuk_pts', 'created_by'
  ],
  pn_nilai_harian_detail: [
    'id_penilaian', 'nisn', 'nilai_awal', 'nilai_remedial', 'nilai_dipakai', 'updated_by', 'updated_at'
  ],
  pn_ujian_periode: [
    'tahun_pelajaran', 'semester', 'kelas', 'mapel', 'nisn',
    'nilai_pts', 'nilai_sas', 'override_tr_json', 'updated_by', 'updated_at'
  ],
  pn_kokurikuler: [
    'tahun_pelajaran', 'semester', 'kelas', 'nisn',
    'dimensi_kuat', 'dimensi_penguatan', 'deskripsi_final', 'updated_at'
  ],
  pn_ekskul_wali: [
    'tahun_pelajaran', 'semester', 'kelas', 'nisn',
    'ekskul_json', 'sakit_manual', 'izin_manual', 'alpa_manual', 'catatan_wali', 'updated_at'
  ],
  pn_portofolio: [
    'id', 'tanggal', 'tahun_pelajaran', 'semester', 'kelas', 'mapel',
    'nisn', 'judul_karya', 'file_id_drive', 'refleksi_guru'
  ],
  pn_jurnal_guru: [
    'id', 'tanggal', 'tahun_pelajaran', 'semester', 'kelas', 'mapel',
    'nip_guru', 'id_tp', 'ringkasan_materi', 'jml_hadir', 'tidak_hadir_text', 'catatan'
  ],
  pn_rpp_prota_promes: [
    'id', 'jenis_dok', 'tahun_pelajaran', 'semester', 'kelas', 'mapel',
    'nip_guru', 'judul', 'payload_json', 'updated_at'
  ],
  pn_jadwal_piket: [
    'tahun_pelajaran', 'kelas', 'jenis', 'payload_json', 'updated_at'
  ],
  pn_inventaris_kelas: [
    'id', 'tahun_pelajaran', 'kelas', 'nama_barang', 'jumlah',
    'kondisi_baik', 'kondisi_rusak_ringan', 'kondisi_rusak_berat', 'keterangan'
  ]
});

/**
 * Membuka spreadsheet berdasarkan Script Property "SS_ID" (wajib untuk proyek standalone).
 */
function getSpreadsheet_() {
  const ssId = String(PropertiesService.getScriptProperties().getProperty('SS_ID') || '').trim();
  if (ssId) {
    return SpreadsheetApp.openById(ssId);
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error(
      'Script Property "SS_ID" belum diatur. Buka Project Settings > Script Properties, tambahkan SS_ID berisi ID Spreadsheet SISFO SDN 15 BUNGA PASANG.'
    );
  }
  return active;
}

/**
 * Guard keamanan: memastikan operasi tulis HANYA bisa mengakses tab berawalan "pn_".
 * Mencegah penulisan tak sengaja ke tab existing mana pun.
 */
function getWritablePnSheet_(ss, sheetName) {
  const name = String(sheetName || '').trim();
  if (
    !name.startsWith('pn_') ||
    !Object.prototype.hasOwnProperty.call(PN_SCHEMAS, name) ||
    PROTECTED_EXISTING_SHEETS.indexOf(name) >= 0
  ) {
    throw new Error('PROTEKSI_TAB_EXISTING: Operasi tulis ditolak untuk tab "' + name + '".');
  }
  const targetSs = ss || getSpreadsheet_();
  const sh = targetSs.getSheetByName(name);
  if (!sh) {
    throw new Error('Tab "' + name + '" belum tersedia. Jalankan initPenilaianSheets() terlebih dahulu.');
  }
  return sh;
}

/**
 * Pembungkus LockService.getScriptLock() untuk semua operasi tulis agar bebas race condition.
 */
function withLock_(fn, timeoutMs) {
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(timeoutMs || LOCK_TIMEOUT_MS);
  if (!acquired) {
    throw new Error('Server sedang memproses penyimpanan data lain. Silakan coba lagi beberapa detik.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function nowWib_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function todayWib_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

function makeId_(prefix) {
  return (prefix ? prefix + '_' : '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

function jsonOut_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function ok_(data, message) {
  return jsonOut_({ ok: true, message: message || 'OK', data: data });
}

function fail_(message, code) {
  return jsonOut_({ ok: false, error: String(message || 'Terjadi kesalahan'), code: code || 'ERR' });
}

/**
 * CacheService JSON helper dengan dukungan chunking otomatis untuk payload > 85KB.
 */
function cacheGetJson_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const metaRaw = cache.get(key + '__meta');
    if (metaRaw) {
      const meta = JSON.parse(metaRaw);
      const keys = [];
      for (let i = 0; i < meta.chunks; i++) {
        keys.push(key + '__c' + i);
      }
      const map = cache.getAll(keys);
      let joined = '';
      for (let i = 0; i < meta.chunks; i++) {
        const part = map[key + '__c' + i];
        if (part === undefined || part === null) return null;
        joined += part;
      }
      return JSON.parse(joined);
    }
    const single = cache.get(key);
    return single ? JSON.parse(single) : null;
  } catch (e) {
    return null;
  }
}

function cachePutJson_(key, data, ttlSeconds) {
  try {
    const cache = CacheService.getScriptCache();
    const raw = JSON.stringify(data);
    const ttl = ttlSeconds || CACHE_TTL;
    if (raw.length <= CACHE_CHUNK_SIZE) {
      cache.remove(key + '__meta');
      cache.put(key, raw, ttl);
      return;
    }
    const chunks = Math.ceil(raw.length / CACHE_CHUNK_SIZE);
    if (chunks > 12) return; // Abaikan cache jika melampaui ~1MB
    const payload = {};
    for (let i = 0; i < chunks; i++) {
      payload[key + '__c' + i] = raw.slice(i * CACHE_CHUNK_SIZE, (i + 1) * CACHE_CHUNK_SIZE);
    }
    payload[key + '__meta'] = JSON.stringify({ chunks: chunks });
    cache.remove(key);
    cache.putAll(payload, ttl);
  } catch (e) {
    // Non-fatal apabila melebihi kuota sementara CacheService
  }
}

function cacheRemoveJson_(keys) {
  try {
    const cache = CacheService.getScriptCache();
    const list = Array.isArray(keys) ? keys : [keys];
    const toRemove = [];
    list.forEach(k => {
      toRemove.push(k, k + '__meta');
      for (let i = 0; i < 8; i++) {
        toRemove.push(k + '__c' + i);
      }
    });
    cache.removeAll(toRemove);
  } catch (e) {
    // Ignore
  }
}

function clearAllCache_() {
  cacheRemoveJson_([
    CACHE_KEYS.CONFIG,
    CACHE_KEYS.MAPEL_META,
    CACHE_KEYS.GTK,
    CACHE_KEYS.ROSTER
  ]);
}

function findCol_(headers, keywords, fallbackIdx) {
  const norm = (headers || []).map(h => String(h || '').trim().toUpperCase());
  const idx = norm.findIndex(h => keywords.some(k => h.indexOf(k) >= 0));
  return idx >= 0 ? idx : fallbackIdx;
}

/**
 * Pemisah daftar mapel di db_gtk kol. M:
 * WAJIB hanya memecah pada baris baru, ";", "/", atau "|".
 * JANGAN PERNAH memecah pada tanda koma (,) karena
 * "Pendidikan Jasmani, Olahraga, dan Kesehatan" mengandung koma.
 */
function splitMapel_(str) {
  return String(str || '')
    .split(/[\n;/|]+/)
    .map(s => s.trim())
    .filter(s => s && s !== '-');
}

function splitKelas_(str) {
  return String(str || '')
    .split(/[\n,;/|]+/)
    .map(s => s.trim())
    .filter(s => s && s !== '-');
}

function splitConfigList_(str) {
  return String(str || '')
    .split(/[\n,;|]+/)
    .map(s => s.trim())
    .filter(s => s && s !== '-');
}

/**
 * Normalisasi NISN ke 10 digit angka.
 * Menolak nilai kosong, tanda "-", angka 0 semua ("0" / "0000000000"), atau < 5 digit
 * agar tidak terjadi tabrakan kunci pada siswa yang belum memiliki NISN.
 */
function normalizeNisn_(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits || /^0+$/.test(digits) || digits.length < 5 || digits.length > 12) {
    return '';
  }
  return digits.length < 10 ? digits.padStart(10, '0') : digits;
}

function normalizeNip_(raw) {
  const clean = String(raw || '').replace(/\s+/g, '').trim();
  if (!clean || clean === '-' || /^0+$/.test(clean)) return '';
  return clean;
}

function slugIdentifier_(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

function normalizeNamaKey_(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[.,'`"]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Normalisasi Kelas dari berbagai variasi penulisan (Romawi/Arab/titik/strip):
 * "VI A", "VIA", "VI.A", "Kls. 6-A", "Kelas 6 A" -> "Kelas 6 A"
 * "IV", "Kelas 4" -> "Kelas 4"
 */
function normalizeKelas_(raw) {
  if (raw === null || raw === undefined) return '';
  const orig = String(raw).trim();
  if (!orig || orig === '-') return '';

  let s = orig.toUpperCase();
  s = s.replace(/^(KELAS|KLS)\.?\s*/i, '');
  s = s.replace(/[\-_.]+/g, ' ').replace(/\s+/g, ' ').trim();

  const m = s.match(/^(VI|IV|V|III|II|I|[1-6])(?:\s*([A-Z])(?![A-Z]))?(?:\b|$)/);
  if (!m) return orig.replace(/\s+/g, ' ');

  const romanMap = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6' };
  const grade = romanMap[m[1]] || m[1];
  const rombel = m[2] || '';
  return rombel ? ('Kelas ' + grade + ' ' + rombel) : ('Kelas ' + grade);
}

function getTingkatKelas_(kelasBaku) {
  const m = normalizeKelas_(kelasBaku).match(/^Kelas\s+([1-6])\b/i);
  return m ? parseInt(m[1], 10) : 0;
}

function getFaseByKelas_(kelasBaku) {
  const tingkat = getTingkatKelas_(kelasBaku);
  if (tingkat === 1 || tingkat === 2) return 'A';
  if (tingkat === 3 || tingkat === 4) return 'B';
  if (tingkat === 5 || tingkat === 6) return 'C';
  return '';
}

function sortKelas_(a, b) {
  const parse = k => {
    const m = String(k || '').match(/(\d+)\s*([A-Z])?/i);
    return m ? [parseInt(m[1], 10), (m[2] || '').toUpperCase()] : [99, String(k || '')];
  };
  const pa = parse(a);
  const pb = parse(b);
  if (pa[0] !== pb[0]) return pa[0] - pb[0];
  return pa[1].localeCompare(pb[1]);
}

function normalizeTahunPelajaran_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/(\d{4})\s*[\/\-]\s*(\d{4})/);
  return m ? (m[1] + '/' + m[2]) : s.replace(/\s+/g, '');
}

/**
 * Pembulatan bilangan bulat half-up (mis. 74.5 -> 75, 74.49 -> 74).
 */
function roundHalfUp_(num) {
  const n = Number(num);
  if (!isFinite(n)) return 0;
  return Math.floor(n + 0.5 + 1e-9);
}

/**
 * Parser tanggal fleksibel (Date object, ISO YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY,
 * dan format tanggal bahasa Indonesia seperti "12 Juni 2026", "Bunga Pasang, 2 Agu 2026").
 * Output selalu string ISO "yyyy-MM-dd" atau "" bila tidak valid.
 */
function parseTanggalID_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }

  const s = String(val).trim();
  if (!s || s === '-') return '';

  // 1. ISO YYYY-MM-DD (dengan atau tanpa jam)
  let m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (m) {
    return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  }

  // 2. Numerik DD/MM/YYYY atau DD-MM-YYYY (fallback MM/DD/YYYY jika token ke-2 > 12)
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    let d = parseInt(m[1], 10);
    let mo = parseInt(m[2], 10);
    if (mo > 12 && d <= 12) {
      const tmp = d;
      d = mo;
      mo = tmp;
    }
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return m[3] + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
  }

  // 3. Tanggal Bahasa Indonesia / Inggris ("12 Juni 2026", "Bunga Pasang, 10 Okt. 2026", "12-Pebruari-2026")
  const bulanMap = {
    JANUARI: '01', JAN: '01', JANUARY: '01',
    FEBRUARI: '02', FEB: '02', PEBRUARI: '02', PEB: '02', FEBRUARY: '02',
    MARET: '03', MAR: '03', MARCH: '03',
    APRIL: '04', APR: '04',
    MEI: '05', MAY: '05',
    JUNI: '06', JUN: '06', JUNE: '06',
    JULI: '07', JUL: '07', JULY: '07',
    AGUSTUS: '08', AGU: '08', AGS: '08', AGST: '08', AUG: '08', AUGUST: '08',
    SEPTEMBER: '09', SEP: '09', SEPT: '09',
    OKTOBER: '10', OKT: '10', OCT: '10', OCTOBER: '10',
    NOVEMBER: '11', NOV: '11', NOPEMBER: '11', NOP: '11',
    DESEMBER: '12', DES: '12', DEC: '12', DECEMBER: '12'
  };

  m = s.toUpperCase().match(/(\d{1,2})[\s\-\/.]+([A-Z]+)\.?[\s\-\/,]+(\d{4})/);
  if (m && bulanMap[m[2]]) {
    const day = parseInt(m[1], 10);
    if (day >= 1 && day <= 31) {
      return m[3] + '-' + bulanMap[m[2]] + '-' + String(day).padStart(2, '0');
    }
  }
  return '';
}

function getTahunAwal_(tahunPelajaran) {
  const m = String(tahunPelajaran || '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : new Date().getFullYear();
}

function normalizeMapelKey_(name) {
  return String(name || '')
    .trim()
    .toUpperCase()
    .replace(/['’`]/g, "'")
    .replace(/\s+/g, ' ');
}

/**
 * Pencocokan nama mata pelajaran antara db_gtk dan pn_mapel_meta.
 */
function isSameMapel_(a, b) {
  const ka = normalizeMapelKey_(a);
  const kb = normalizeMapelKey_(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;

  const meta = getMapelMeta_();
  const findMeta = key => meta.find(m =>
    normalizeMapelKey_(m.id_mapel) === key ||
    normalizeMapelKey_(m.mapel_db_gtk) === key ||
    normalizeMapelKey_(m.nama_cetak_pts) === key ||
    normalizeMapelKey_(m.kode_nilai_akademik) === key
  );
  const ma = findMeta(ka);
  const mb = findMeta(kb);
  return Boolean(ma && mb && ma.id_mapel === mb.id_mapel);
}

function getConfig_() {
  const cached = cacheGetJson_(CACHE_KEYS.CONFIG);
  if (cached) return cached;

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_config');
  const cfg = {};
  if (sh && sh.getLastRow() >= 2) {
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues();
    rows.forEach(r => {
      const k = String(r[0] || '').trim();
      if (k) cfg[k] = String(r[1] || '').trim();
    });
  }
  cachePutJson_(CACHE_KEYS.CONFIG, cfg, CACHE_TTL);
  return cfg;
}

function saveConfigBatch_(updates) {
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_config');

  const lastRow = sh.getLastRow();
  const rowsOut = lastRow >= 2
    ? sh.getRange(2, 1, lastRow - 1, 3).getDisplayValues()
    : [];
  const idxMap = {};
  rowsOut.forEach((r, idx) => {
    const k = String(r[0] || '').trim();
    if (k) idxMap[k] = idx;
  });

  let rosterImpacted = false;
  (updates || []).forEach(it => {
    const key = String(it && it.key ? it.key : '').trim();
    if (!key) return;
    if (key === 'tahun_pelajaran' || key === 'status_masuk_diterima') {
      rosterImpacted = true;
    }
    const val = String(it.value !== undefined && it.value !== null ? it.value : '').trim();
    const ket = String(it.keterangan || '').trim();
    if (idxMap[key] !== undefined) {
      rowsOut[idxMap[key]][1] = val;
      if (ket) rowsOut[idxMap[key]][2] = ket;
    } else {
      idxMap[key] = rowsOut.length;
      rowsOut.push([key, val, ket]);
    }
  });

  if (rowsOut.length > 0) {
    sh.getRange(2, 1, rowsOut.length, 3).setValues(rowsOut);
  }
  cacheRemoveJson_(rosterImpacted ? [CACHE_KEYS.CONFIG, CACHE_KEYS.ROSTER] : [CACHE_KEYS.CONFIG]);
  return getConfig_();
}

function getMapelMeta_() {
  const cached = cacheGetJson_(CACHE_KEYS.MAPEL_META);
  if (cached) return cached;

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_mapel_meta');
  if (!sh || sh.getLastRow() < 2) return [];
  const rows = sh.getDataRange().getDisplayValues();
  const h = rows[0];
  const list = rows.slice(1).filter(r => String(r[0] || '').trim()).map(r => {
    const obj = {};
    h.forEach((col, i) => { obj[col] = r[i]; });
    obj.urutan_pts = Number(obj.urutan_pts || 99);
    obj.kktp_min = Number(obj.kktp_min || 70);
    return obj;
  });
  cachePutJson_(CACHE_KEYS.MAPEL_META, list, CACHE_TTL);
  return list;
}

function saveMapelMetaBatch_(items) {
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_mapel_meta');
  const cols = PN_SCHEMAS.pn_mapel_meta;
  const rows = (items || []).filter(it => it && String(it.id_mapel || '').trim()).map(it =>
    cols.map(c => (it[c] !== undefined && it[c] !== null ? it[c] : ''))
  );
  if (sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).clearContent();
  }
  if (rows.length > 0) {
    sh.getRange(2, 1, rows.length, cols.length).setValues(rows);
  }
  cacheRemoveJson_([CACHE_KEYS.MAPEL_META]);
  return getMapelMeta_();
}
