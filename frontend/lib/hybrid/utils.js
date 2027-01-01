import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createMapelKey } from '../legacyRows.js';

export const ALLOWED_ROLES = Object.freeze(['ADMIN', 'KEPSEK', 'WALI', 'GURU_MAPEL']);
export const SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam

export function sha256Hex(text) {
  return createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

export function timingSafeEq(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function randomHex(byteLength = 24) {
  return randomBytes(byteLength).toString('hex');
}

export function makeId(prefix = '') {
  const raw = randomBytes(8).toString('hex');
  return prefix ? `${prefix}_${raw}` : raw;
}

export function nowWib() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

export function todayWib() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export function splitMapel(str) {
  return String(str || '')
    .split(/[\n;/|]+/)
    .map(s => s.trim())
    .filter(s => s && s !== '-');
}

export function splitConfigList(str) {
  return String(str || '')
    .split(/[\n,;|]+/)
    .map(s => s.trim())
    .filter(s => s && s !== '-');
}

export function normalizeNisn(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits || /^0+$/.test(digits) || digits.length < 5 || digits.length > 12) return '';
  return digits.length < 10 ? digits.padStart(10, '0') : digits;
}

export function normalizeNip(raw) {
  const clean = String(raw || '').replace(/\s+/g, '').trim();
  if (!clean || clean === '-' || /^0+$/.test(clean)) return '';
  return clean;
}

export function getStudentStorageKey(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const nisn = normalizeNisn(s);
  return nisn || s;
}

export function normalizeNamaKey(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[.,'`"]/g, '')
    .replace(/\s+/g, ' ');
}

export function normalizeKelas(raw) {
  if (raw === null || raw === undefined) return '';
  const orig = String(raw).trim();
  if (!orig || orig === '-') return '';

  let s = orig.toUpperCase();
  s = s.replace(/^(KELAS|KLS)\.?\s*/i, '');
  s = s.replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim();

  const m = s.match(/^(VI|IV|V|III|II|I|[1-6])(?:\s*([A-Z])(?![A-Z]))?(?:\b|$)/);
  if (!m) return orig.replace(/\s+/g, ' ');

  const romanMap = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6' };
  const grade = romanMap[m[1]] || m[1];
  const rombel = m[2] || '';
  return rombel ? `Kelas ${grade} ${rombel}` : `Kelas ${grade}`;
}

export function getTingkatKelas(kelasBaku) {
  const m = normalizeKelas(kelasBaku).match(/^Kelas\s+([1-6])\b/i);
  return m ? parseInt(m[1], 10) : 0;
}

export function getFaseByKelas(kelasBaku) {
  const tingkat = getTingkatKelas(kelasBaku);
  if (tingkat === 1 || tingkat === 2) return 'A';
  if (tingkat === 3 || tingkat === 4) return 'B';
  if (tingkat === 5 || tingkat === 6) return 'C';
  return '';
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
  const tingkat = getTingkatKelas(kelasRaw);
  if (!tingkat) return true;
  if (metaOrName && typeof metaOrName === 'object' && Array.isArray(metaOrName.tingkat_berlaku)) {
    return metaOrName.tingkat_berlaku.map(Number).includes(tingkat);
  }
  return getDefaultTingkatMapel(metaOrName).includes(tingkat);
}

export function sortKelas(a, b) {
  const parse = k => {
    const m = String(k || '').match(/(\d+)\s*([A-Z])?/i);
    return m ? [parseInt(m[1], 10), (m[2] || '').toUpperCase()] : [99, String(k || '')];
  };
  const pa = parse(a);
  const pb = parse(b);
  if (pa[0] !== pb[0]) return pa[0] - pb[0];
  return pa[1].localeCompare(pb[1]);
}

export function normalizeTahunPelajaran(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/(\d{4})\s*[/-]\s*(\d{4})/);
  return m ? `${m[1]}/${m[2]}` : s.replace(/\s+/g, '');
}

export function getTahunAwal(tahunPelajaran) {
  const m = String(tahunPelajaran || '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : new Date().getFullYear();
}

export function roundHalfUp(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.floor(n + 0.5 + 1e-9);
}

export function parseTanggalID(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const d = new Date(val.getTime() + 7 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s || s === '-') return '';

  let m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;

  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    let d = parseInt(m[1], 10);
    let mo = parseInt(m[2], 10);
    if (mo > 12 && d <= 12) { const tmp = d; d = mo; mo = tmp; }
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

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
  m = s.toUpperCase().match(/(\d{1,2})[\s\-/.]+([A-Z]+)\.?[\s\-/,]+(\d{4})/);
  if (m && bulanMap[m[2]]) {
    const day = parseInt(m[1], 10);
    if (day >= 1 && day <= 31) return `${m[3]}-${bulanMap[m[2]]}-${String(day).padStart(2, '0')}`;
  }
  return '';
}

export function normalizeMapelKey(name) {
  return String(name || '')
    .trim()
    .toUpperCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ');
}

export function resolveMapelKey(name, mapelMeta = []) {
  const resolver = createMapelKey(mapelMeta);
  return resolver(String(name || ''));
}

export function isSameMapel(a, b, mapelMeta = []) {
  const ka = resolveMapelKey(a, mapelMeta);
  const kb = resolveMapelKey(b, mapelMeta);
  return Boolean(ka && kb && ka === kb);
}

export function getDaysInMonth(tahun, bulan) {
  return new Date(Date.UTC(Number(tahun), Number(bulan), 0)).getUTCDate();
}

export function getDayOfWeek(isoDate) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Minggu
}
