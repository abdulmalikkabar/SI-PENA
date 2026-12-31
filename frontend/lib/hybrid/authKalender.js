import { callGasBridge } from './bridge.js';
import { ApiError, dbDelete, dbInsert, dbSelect, dbSelectOne, dbUpdate, dbUpsert, eq } from './db.js';
import { getConfig, getMapelMeta, getReferensiGtk } from './roster.js';
import {
  getEffectiveUserMapels,
  isMapelHandledByOtherSpecialist,
  isSameMapelAccess,
  matchesUserKelas
} from '../mapelAccess.js';
import {
  ALLOWED_ROLES,
  SESSION_TTL_MS,
  getDayOfWeek,
  getDaysInMonth,
  getTahunAwal,
  isSameMapel,
  normalizeKelas,
  normalizeMapelKey,
  normalizeNip,
  normalizeTahunPelajaran,
  parseTanggalID,
  randomHex,
  sha256Hex,
  timingSafeEq
} from './utils.js';

export async function handleLogin({ username, password } = {}) {
  const usernameRaw = String(username || '').trim();
  const secret = String(password !== undefined && password !== null ? password : '');
  if (!usernameRaw || !secret) {
    throw new ApiError('Username/NIP dan Password/PIN wajib diisi.', 'INVALID_INPUT', 400);
  }

  let user = null;

  // 1. Cek tabel pn_auth di Supabase (salted SHA-256)
  const authRows = await dbSelect('pn_auth', { select: 'nip,role,pin_hash,salt,aktif' });
  const userNorm = normalizeNip(usernameRaw) || usernameRaw.toUpperCase();

  for (const row of authRows) {
    const idColRaw = String(row.nip || '').trim();
    const idColNorm = normalizeNip(idColRaw) || idColRaw.toUpperCase();
    if (!idColRaw || row.aktif !== true) continue;

    if (idColNorm === userNorm || idColRaw.toLowerCase() === usernameRaw.toLowerCase()) {
      const calcHash = sha256Hex(`${row.salt}:${secret}`);
      if (timingSafeEq(row.pin_hash, calcHash)) {
        let refGtk = { guru: [] };
        try {
          refGtk = await getReferensiGtk();
        } catch {
          // Izinkan login pn_auth meski snapshot SISFO belum tersedia
        }

        const g = refGtk.guru.find(x =>
          (x.nipNorm && x.nipNorm === idColNorm) ||
          String(x.idGtk || '').toUpperCase() === idColNorm ||
          String(x.nip || '').toLowerCase() === idColRaw.toLowerCase()
        ) || {};

        const roleRaw = String(row.role || '').trim().toUpperCase();
        const role = ALLOWED_ROLES.includes(roleRaw) ? roleRaw : 'GURU_MAPEL';
        const waliOf = g.waliKelasOf || (role === 'WALI' && (g.kelas || []).length === 1 ? g.kelas[0] : '');

        user = {
          role,
          isOperator: role === 'ADMIN',
          nip: g.nip || idColRaw,
          idGtk: g.idGtk || idColRaw,
          nama: g.nama || idColRaw,
          jabatan: g.jabatan || role,
          tugas: g.tugas || '',
          kelasList: g.kelas || [],
          mapelList: g.mapel || [],
          waliKelasOf: waliOf
        };
        break;
      }
    }
  }

  // 2. Jika belum cocok di Supabase pn_auth, verifikasi via GAS bridge (tab User / legacy pn_auth)
  if (!user) {
    try {
      const bridgeRes = await callGasBridge('verifyLegacyLogin', {
        username: usernameRaw,
        password: secret
      });
      const candidate = bridgeRes?.user || bridgeRes;
      if (candidate && typeof candidate === 'object' && candidate.role) {
        user = candidate;
      }
    } catch {
      throw new ApiError(
        'Username/NIP atau Password/PIN tidak cocok, atau akun belum diaktifkan.',
        'UNAUTHORIZED',
        401
      );
    }
  }

  if (!user) {
    throw new ApiError(
      'Username/NIP atau Password/PIN tidak cocok, atau akun belum diaktifkan.',
      'UNAUTHORIZED',
      401
    );
  }

  const token = randomHex(24);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await dbInsert('pn_sessions', {
    token: sha256Hex(token),
    user_data: user,
    expires_at: expiresAt
  });

  return { token, user };
}

export async function handleLogout(token) {
  const clean = String(token || '').trim();
  if (clean) {
    await dbDelete('pn_sessions', { token: eq(sha256Hex(clean)) });
  }
  return { loggedOut: true };
}

export async function requireAuth(token, allowedRoles) {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!clean || !/^[a-f0-9]{48}$/i.test(clean)) {
    throw new ApiError('Token sesi tidak ditemukan. Silakan login kembali.', 'UNAUTHORIZED', 401);
  }

  const row = await dbSelectOne('pn_sessions', {
    select: 'user_data,expires_at',
    token: eq(sha256Hex(clean))
  });

  if (!row || !row.user_data || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new ApiError('Sesi telah berakhir. Silakan login kembali.', 'UNAUTHORIZED', 401);
  }

  const user = row.user_data;
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    throw new ApiError(
      `Hak akses "${user.role}" tidak diizinkan untuk aksi ini.`,
      'FORBIDDEN',
      403
    );
  }
  return user;
}

export function canViewKelas(user, kelasRaw) {
  return matchesUserKelas(user, kelasRaw);
}

export function assertViewKelas(user, kelasRaw) {
  const kelas = normalizeKelas(kelasRaw);
  if (!kelas) throw new ApiError('Parameter kelas wajib diisi.', 'INVALID_INPUT', 400);
  if (!canViewKelas(user, kelas)) {
    throw new ApiError(`Anda tidak memiliki akses ke ${kelas}.`, 'FORBIDDEN', 403);
  }
  return kelas;
}

function canManageWaliKelas(user, kelasRaw) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'WALI') {
    return matchesUserKelas(user, kelasRaw);
  }
  return false;
}

export function assertWaliOrAdmin(user, kelasRaw) {
  const kelas = normalizeKelas(kelasRaw);
  if (!kelas) throw new ApiError('Parameter kelas wajib diisi.', 'INVALID_INPUT', 400);
  if (!canManageWaliKelas(user, kelas)) {
    throw new ApiError(
      `Hanya Wali Kelas ${kelas} atau Operator yang dapat mengubah data ini.`,
      'FORBIDDEN',
      403
    );
  }
  return kelas;
}

async function canEditMapelKelas(user, kelasRaw, mapelRaw) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'KEPSEK') return false;

  const kelas = normalizeKelas(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  if (!kelas || !mapel) return false;
  if (!canViewKelas(user, kelas)) return false;

  const mapelMeta = await getMapelMeta();
  // Di jenjang SD, Wali Kelas mengampu seluruh mapel kelas binaannya
  // kecuali mapel yang secara eksplisit diampu Guru Mapel spesialis lain (mis. PAI/PJOK).
  if (user.role === 'WALI' && canManageWaliKelas(user, kelas)) {
    const refGtk = await getReferensiGtk();
    return !isMapelHandledByOtherSpecialist(user, kelas, mapel, mapelMeta, refGtk.guruMapelByKelas);
  }

  const userMapels = getEffectiveUserMapels(user);
  if (userMapels.length > 0 && userMapels.some(m => isSameMapelAccess(m, mapel, mapelMeta) || isSameMapel(m, mapel, mapelMeta))) {
    return true;
  }

  return false;
}

export async function assertEditMapel(user, kelasRaw, mapelRaw) {
  const kelas = normalizeKelas(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  if (!kelas || !mapel) {
    throw new ApiError('Parameter kelas dan mata pelajaran wajib diisi.', 'INVALID_INPUT', 400);
  }
  if (!(await canEditMapelKelas(user, kelas, mapel))) {
    throw new ApiError(
      `Anda tidak memiliki hak edit untuk mata pelajaran "${mapel}" di ${kelas}.`,
      'FORBIDDEN',
      403
    );
  }
  return { kelas, mapel };
}

export async function getDaftarAkunAuth() {
  const [refGtk, authRows] = await Promise.all([
    getReferensiGtk(),
    dbSelect('pn_auth', { select: 'nip,role,pin_hash,aktif,updated_at' })
  ]);

  const authMap = {};
  for (const r of authRows) {
    const id = normalizeNip(r.nip) || String(r.nip || '').trim();
    if (!id) continue;
    authMap[id] = {
      loginId: id,
      role: String(r.role || '').trim().toUpperCase(),
      hasPin: Boolean(String(r.pin_hash || '').trim()),
      aktif: r.aktif === true,
      updatedAt: String(r.updated_at || '').trim()
    };
  }

  const matchedIds = new Set();
  const list = refGtk.guru.map(g => {
    const key = (g.nipNorm && authMap[g.nipNorm]) ? g.nipNorm : g.idGtk;
    const auth = authMap[key] || null;
    if (auth) matchedIds.add(key);

    let suggestedRole = 'GURU_MAPEL';
    if (refGtk.kepsek && refGtk.kepsek.idGtk === g.idGtk) suggestedRole = 'KEPSEK';
    else if (g.isWali) suggestedRole = 'WALI';

    return {
      idGtk: g.idGtk,
      loginId: auth ? auth.loginId : (g.nipNorm || g.idGtk),
      nama: g.nama,
      nip: g.nip,
      jabatan: g.jabatan,
      tugas: g.tugas,
      kelas: g.kelas,
      mapel: g.mapel,
      isWali: g.isWali,
      waliKelasOf: g.waliKelasOf,
      role: auth ? auth.role : suggestedRole,
      hasPin: auth ? auth.hasPin : false,
      aktif: auth ? auth.aktif : false,
      updatedAt: auth ? auth.updatedAt : ''
    };
  });

  for (const id of Object.keys(authMap)) {
    if (matchedIds.has(id)) continue;
    const a = authMap[id];
    list.push({
      idGtk: id,
      loginId: a.loginId,
      nama: id,
      nip: id,
      jabatan: 'Akun Khusus',
      tugas: '',
      kelas: [],
      mapel: [],
      isWali: false,
      waliKelasOf: '',
      role: a.role,
      hasPin: a.hasPin,
      aktif: a.aktif,
      updatedAt: a.updatedAt
    });
  }

  return list;
}

export async function setPinGuru(nipOrId, role, pinPlain, aktifFlag) {
  const rawId = String(nipOrId || '').trim();
  const cleanId = normalizeNip(rawId) || rawId;
  const cleanRole = String(role || '').trim().toUpperCase();
  const pinStr = String(pinPlain !== undefined && pinPlain !== null ? pinPlain : '');
  const aktifBool = (
    aktifFlag === undefined ||
    aktifFlag === null ||
    aktifFlag === '' ||
    aktifFlag === true ||
    String(aktifFlag).toUpperCase() === 'YA'
  );

  if (!cleanId || !ALLOWED_ROLES.includes(cleanRole)) {
    throw new ApiError(
      `NIP/ID GTK atau Role (${ALLOWED_ROLES.join(', ')}) tidak valid.`,
      'INVALID_INPUT',
      400
    );
  }
  if (pinStr.length < 4) {
    throw new ApiError('PIN minimal terdiri dari 4 karakter.', 'INVALID_INPUT', 400);
  }

  const existing = await dbSelectOne('pn_auth', { select: 'nip', nip: eq(cleanId) });
  const salt = randomHex(8);
  const pinHash = sha256Hex(`${salt}:${pinStr}`);

  await dbUpsert('pn_auth', {
    nip: cleanId,
    role: cleanRole,
    pin_hash: pinHash,
    salt,
    aktif: aktifBool,
    updated_at: new Date().toISOString()
  }, { onConflict: 'nip' });

  return {
    nip: cleanId,
    role: cleanRole,
    aktif: aktifBool ? 'YA' : 'TIDAK',
    status: existing ? 'updated' : 'created'
  };
}

export async function setPinGuruMassal(payload = {}) {
  const mode = String(payload.mode || 'NIP_LAST6').trim().toUpperCase();
  const scope = String(payload.scope || 'BELUM_ADA_PIN').trim().toUpperCase();
  const customPin = String(payload.customPin ?? '').trim();

  if (mode === 'CUSTOM' && customPin.length < 4) {
    throw new ApiError('PIN seragam minimal terdiri dari 4 karakter.', 'INVALID_INPUT', 400);
  }
  if (mode !== 'CUSTOM' && mode !== 'NIP_LAST6') {
    throw new ApiError('Mode PIN massal tidak dikenal.', 'INVALID_INPUT', 400);
  }

  const accounts = await getDaftarAkunAuth();
  const now = new Date().toISOString();
  const rows = [];
  let skippedCount = 0;

  for (const acc of accounts) {
    if (!acc || !acc.loginId) continue;
    const role = String(acc.role || 'GURU_MAPEL').trim().toUpperCase();
    if (role === 'ADMIN') {
      skippedCount++;
      continue;
    }
    if (scope === 'BELUM_ADA_PIN' && acc.hasPin) {
      skippedCount++;
      continue;
    }

    const cleanId = normalizeNip(acc.loginId) || String(acc.loginId).trim();
    if (!cleanId) continue;

    let pinPlain = customPin;
    if (mode === 'NIP_LAST6') {
      const digits = cleanId.replace(/\D/g, '');
      pinPlain = digits.length >= 6
        ? digits.slice(-6)
        : (digits.length >= 4 ? digits : (customPin.length >= 4 ? customPin : '123456'));
    }

    const salt = randomHex(8);
    const pinHash = sha256Hex(`${salt}:${pinPlain}`);
    rows.push({
      nip: cleanId,
      role: ALLOWED_ROLES.includes(role) ? role : 'GURU_MAPEL',
      pin_hash: pinHash,
      salt,
      aktif: true,
      updated_at: now
    });
  }

  if (rows.length > 0) {
    await dbUpsert('pn_auth', rows, { onConflict: 'nip' });
  }

  return {
    updatedCount: rows.length,
    skippedCount,
    mode,
    scope
  };
}

export async function toggleStatusAkunAuth(nipOrId, aktif) {
  const cleanId = normalizeNip(nipOrId) || String(nipOrId || '').trim();
  if (!cleanId) throw new ApiError('NIP/ID GTK wajib diisi.', 'INVALID_INPUT', 400);

  const aktifBool = aktif === true || String(aktif).toUpperCase() === 'YA';
  const rows = await dbSelect('pn_auth', { select: 'nip' });
  const matched = rows.find(r => (normalizeNip(r.nip) || String(r.nip || '').trim()) === cleanId);

  if (!matched) {
    throw new ApiError(`Akun "${cleanId}" belum memiliki PIN di pn_auth.`, 'NOT_FOUND', 404);
  }

  await dbUpdate('pn_auth', { nip: eq(matched.nip) }, {
    aktif: aktifBool,
    updated_at: new Date().toISOString()
  });

  return { nip: matched.nip, aktif: aktifBool ? 'YA' : 'TIDAK' };
}

/* ==========================================================================
 * KALENDER PENDIDIKAN 6 HARI SEKOLAH (SENIN - SABTU, MINGGU LIBUR RUTIN)
 * ========================================================================== */

export async function getKalender(tahunPelajaran, semesterFilter) {
  const tpTarget = normalizeTahunPelajaran(tahunPelajaran || '');
  const semTarget = String(semesterFilter || '').trim().toUpperCase();

  const query = { select: '*', order: 'tanggal.asc' };
  if (tpTarget) query.tahun_pelajaran = eq(tpTarget);
  if (semTarget) query.semester = eq(semTarget);

  const rows = await dbSelect('pn_kalender', query);
  const out = [];

  for (const r of rows) {
    const tgl = parseTanggalID(r.tanggal) || String(r.tanggal || '').slice(0, 10);
    if (!tgl) continue;

    out.push({
      tanggal: tgl,
      tahunPelajaran: normalizeTahunPelajaran(r.tahun_pelajaran) || String(r.tahun_pelajaran || ''),
      semester: String(r.semester || '').trim().toUpperCase(),
      kategori: String(r.kategori || 'LIBUR').trim().toUpperCase(),
      keterangan: String(r.keterangan || '').trim(),
      berlakuKelas: String(r.berlaku_kelas || 'SEMUA').trim() || 'SEMUA',
      masukEfektif: Boolean(r.masuk_efektif),
      updatedAt: String(r.updated_at || '').trim()
    });
  }

  return out.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
}

export async function saveKalenderBatch(items) {
  const cfg = await getConfig();
  const now = new Date().toISOString();
  const byKey = new Map();

  for (const it of items || []) {
    const tgl = parseTanggalID(it?.tanggal);
    if (!tgl) continue;

    const rawBerlaku = String(it.berlakuKelas || 'SEMUA').trim();
    const berlakuFinal = (!rawBerlaku || rawBerlaku.toUpperCase() === 'SEMUA')
      ? 'SEMUA'
      : normalizeKelas(rawBerlaku);
    const berlakuKey = berlakuFinal.toUpperCase();

    const masukEfektifBool =
      it.masukEfektif === true ||
      String(it.masukEfektif || '').toUpperCase() === 'YA';

    byKey.set(`${tgl}|${berlakuKey}`, {
      tanggal: tgl,
      berlaku_key: berlakuKey,
      tahun_pelajaran: normalizeTahunPelajaran(it.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027'),
      semester: String(it.semester || cfg.semester_aktif || 'I').trim().toUpperCase(),
      kategori: String(it.kategori || 'LIBUR').trim().toUpperCase(),
      keterangan: String(it.keterangan || '').trim(),
      berlaku_kelas: berlakuFinal,
      masuk_efektif: masukEfektifBool,
      updated_at: now
    });
  }

  const rows = Array.from(byKey.values());
  if (rows.length > 0) {
    await dbUpsert('pn_kalender', rows, { onConflict: 'tanggal,berlaku_key' });
  }

  const all = await dbSelect('pn_kalender', { select: 'tanggal' });
  return { upserted: rows.length, totalBaris: all.length };
}

export async function deleteKalender(tanggal, berlakuKelas) {
  const targetTgl = parseTanggalID(tanggal);
  if (!targetTgl) {
    throw new ApiError('Format tanggal kalender tidak valid.', 'INVALID_INPUT', 400);
  }

  const rawBerlaku = String(berlakuKelas || 'SEMUA').trim();
  const targetBerlaku = (!rawBerlaku || rawBerlaku.toUpperCase() === 'SEMUA')
    ? 'SEMUA'
    : normalizeKelas(rawBerlaku).toUpperCase();

  const existing = await dbSelectOne('pn_kalender', {
    select: 'tanggal',
    tanggal: eq(targetTgl),
    berlaku_key: eq(targetBerlaku)
  });

  if (!existing) return { deleted: 0 };

  await dbDelete('pn_kalender', {
    tanggal: eq(targetTgl),
    berlaku_key: eq(targetBerlaku)
  });
  return { deleted: 1 };
}

const ASESMEN_KATEGORI = new Set(['ASESMEN', 'PTS', 'SAS', 'PAS', 'PAT', 'UJIAN', 'SUMATIF']);
const NONREGULER_KATEGORI = new Set(['MPLS', 'PENGOLAHAN_NILAI', 'RAPOR', 'KEGIATAN_SEKOLAH']);

function classifyDampakHari(dow, ev) {
  if (dow === 0) return 'MINGGU';
  if (!ev) return 'EFEKTIF';
  const kat = String(ev.kategori || '').trim().toUpperCase();
  if (!ev.masukEfektif) {
    return ASESMEN_KATEGORI.has(kat) ? 'ASESMEN' : 'LIBUR';
  }
  if (ASESMEN_KATEGORI.has(kat)) return 'ASESMEN';
  if (NONREGULER_KATEGORI.has(kat)) return 'NONREGULER';
  return 'EFEKTIF';
}

export function hitungEfektifBulan(tahun, bulan, kalenderItems, kelasBaku) {
  const y = Number(tahun);
  const m = Number(bulan);
  if (!y || !m || m < 1 || m > 12) {
    throw new ApiError('Parameter tahun dan bulan (1-12) tidak valid.', 'INVALID_INPUT', 400);
  }

  const namaBulanList = [
    '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const namaHariList = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const totalHari = getDaysInMonth(y, m);
  const ym = `${y}-${String(m).padStart(2, '0')}`;
  const klsNorm = normalizeKelas(kelasBaku || '').toUpperCase();

  const evByTgl = {};
  for (const ev of kalenderItems || []) {
    if (!String(ev.tanggal || '').startsWith(ym)) continue;
    const berlakuRaw = String(ev.berlakuKelas || 'SEMUA').trim();
    const isSemua = !berlakuRaw || berlakuRaw.toUpperCase() === 'SEMUA';
    const berlakuNorm = isSemua ? 'SEMUA' : normalizeKelas(berlakuRaw).toUpperCase();

    if (!isSemua && (!klsNorm || berlakuNorm !== klsNorm)) continue;
    if (!evByTgl[ev.tanggal] || !isSemua) {
      evByTgl[ev.tanggal] = ev;
    }
  }

  let hariMinggu = 0;
  let hariLiburKhusus = 0;
  let hariEfektif = 0;
  let hariEfektifReguler = 0;
  let hariAsesmen = 0;
  let hariNonReguler = 0;
  const efektifPerDow = { Senin: 0, Selasa: 0, Rabu: 0, Kamis: 0, Jumat: 0, Sabtu: 0 };
  const detailHari = [];

  for (let d = 1; d <= totalHari; d++) {
    const tglStr = `${ym}-${String(d).padStart(2, '0')}`;
    const dow = getDayOfWeek(tglStr);
    const ev = evByTgl[tglStr] || null;
    const dampak = classifyDampakHari(dow, ev);
    let status = 'EFEKTIF';
    let isLibur = false;

    if (dow === 0) {
      status = 'MINGGU';
      isLibur = true;
      hariMinggu++;
    } else if (ev && !ev.masukEfektif) {
      status = ev.kategori || 'LIBUR';
      isLibur = true;
      if (dampak === 'ASESMEN') hariAsesmen++;
      else hariLiburKhusus++;
    } else {
      hariEfektif++;
      efektifPerDow[namaHariList[dow]] += 1;
      if (dampak === 'ASESMEN') hariAsesmen++;
      else if (dampak === 'NONREGULER') hariNonReguler++;
      else hariEfektifReguler++;
      if (ev && ev.masukEfektif) {
        status = ev.kategori || 'KEGIATAN_EFEKTIF';
      }
    }

    detailHari.push({
      tanggal: tglStr,
      hari: d,
      dow,
      namaHari: namaHariList[dow],
      isMinggu: dow === 0,
      isSabtu: dow === 6,
      isLibur,
      isEfektif: !isLibur,
      dampak,
      status,
      keterangan: ev ? ev.keterangan : ''
    });
  }

  return {
    tahun: y,
    bulan: m,
    namaBulan: namaBulanList[m],
    hariSekolah: 6,
    totalHari,
    hariMinggu,
    hariLiburKhusus,
    hariEfektif,
    hariEfektifReguler,
    hariAsesmen,
    hariNonReguler,
    pekanEfektifEstimasi: Math.round((hariEfektif / 6) * 100) / 100,
    efektifPerHari: efektifPerDow,
    detailHari
  };
}

function buildRincianMingguan(allDays) {
  const weeks = [];
  let current = null;

  for (const d of allDays) {
    if (d.dow === 0) continue; // Minggu libur rutin
    const isStartNew = !current || d.dow === 1 || d.dow <= current._lastDow;
    if (isStartNew) {
      current = {
        mingguKe: weeks.length + 1,
        mulai: d.tanggal,
        selesai: d.tanggal,
        bulan: d.bulan,
        namaBulan: d.namaBulan,
        hariEfektifReguler: 0,
        hariAsesmen: 0,
        hariNonReguler: 0,
        hariLibur: 0,
        _notes: new Set(),
        _lastDow: d.dow
      };
      weeks.push(current);
    } else {
      current.selesai = d.tanggal;
      current._lastDow = d.dow;
    }

    if (d.dampak === 'ASESMEN') current.hariAsesmen++;
    else if (d.dampak === 'NONREGULER') current.hariNonReguler++;
    else if (d.dampak === 'LIBUR') current.hariLibur++;
    else if (d.dampak === 'EFEKTIF') current.hariEfektifReguler++;

    if (d.keterangan) current._notes.add(d.keterangan);
  }

  return weeks.map(w => {
    let statusMinggu = 'EFEKTIF';
    if (w.hariEfektifReguler === 0 && w.hariAsesmen > 0) statusMinggu = 'ASESMEN';
    else if (w.hariEfektifReguler === 0 && w.hariNonReguler > 0) statusMinggu = 'NONREGULER';
    else if (w.hariEfektifReguler === 0) statusMinggu = 'LIBUR';
    else if (w.hariAsesmen > 0) statusMinggu = 'CAMPURAN_ASESMEN';
    return {
      mingguKe: w.mingguKe,
      mulai: w.mulai,
      selesai: w.selesai,
      bulan: w.bulan,
      namaBulan: w.namaBulan,
      hariEfektifReguler: w.hariEfektifReguler,
      hariAsesmen: w.hariAsesmen,
      hariNonReguler: w.hariNonReguler,
      hariLibur: w.hariLibur,
      statusMinggu,
      kegiatanPenting: Array.from(w._notes).join('; ')
    };
  });
}

export async function hitungEfektifSemester(tahunPelajaranRaw, semesterRaw, kelasBaku, jpPerPekanRaw) {
  const cfg = await getConfig();
  const tp = normalizeTahunPelajaran(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const tahunAwal = getTahunAwal(tp);
  const jpPerPekan = Number(jpPerPekanRaw || 0);

  const months = (sem === 'II' || sem === '2' || sem === 'GENAP')
    ? [1, 2, 3, 4, 5, 6].map(m => ({ tahun: tahunAwal + 1, bulan: m }))
    : [7, 8, 9, 10, 11, 12].map(m => ({ tahun: tahunAwal, bulan: m }));

  const kal = await getKalender(tp);
  const rincianBulan = [];
  const allDays = [];
  let totalHariKalender = 0;
  let totalMinggu = 0;
  let totalLiburKhusus = 0;
  let totalHariEfektif = 0;
  let totalHariEfektifReguler = 0;
  let totalHariAsesmen = 0;
  let totalHariNonReguler = 0;
  const totalEfektifPerHari = { Senin: 0, Selasa: 0, Rabu: 0, Kamis: 0, Jumat: 0, Sabtu: 0 };

  for (const item of months) {
    const res = hitungEfektifBulan(item.tahun, item.bulan, kal, kelasBaku || '');
    totalHariKalender += res.totalHari;
    totalMinggu += res.hariMinggu;
    totalLiburKhusus += res.hariLiburKhusus;
    totalHariEfektif += res.hariEfektif;
    totalHariEfektifReguler += res.hariEfektifReguler;
    totalHariAsesmen += res.hariAsesmen;
    totalHariNonReguler += res.hariNonReguler;
    for (const h of Object.keys(totalEfektifPerHari)) {
      totalEfektifPerHari[h] += (res.efektifPerHari[h] || 0);
    }
    res.detailHari.forEach(d => allDays.push({ ...d, bulan: res.bulan, namaBulan: res.namaBulan }));
    rincianBulan.push({
      tahun: res.tahun,
      bulan: res.bulan,
      namaBulan: res.namaBulan,
      totalHari: res.totalHari,
      hariMinggu: res.hariMinggu,
      hariLiburKhusus: res.hariLiburKhusus,
      hariEfektif: res.hariEfektif,
      hariEfektifReguler: res.hariEfektifReguler,
      hariAsesmen: res.hariAsesmen,
      hariNonReguler: res.hariNonReguler,
      pekanEfektif: Math.floor(res.hariEfektif / 6),
      pekanEfektifDesimal: res.pekanEfektifEstimasi,
      efektifPerHari: res.efektifPerHari
    });
  }

  const rincianMingguan = buildRincianMingguan(allDays);
  const totalPekanKalender = Math.round(((totalHariKalender - totalMinggu) / 6) * 100) / 100;
  const pekanEfektifDesimal = Math.round((totalHariEfektif / 6) * 100) / 100;
  const pekanEfektifBulat = Math.floor(totalHariEfektif / 6);
  const pekanEfektifReguler = Math.floor(totalHariEfektifReguler / 6);
  const pekanTidakEfektif = Math.max(0, Math.round((totalPekanKalender - pekanEfektifDesimal) * 100) / 100);

  return {
    tahunPelajaran: tp,
    semester: (sem === '2' || sem === 'GENAP') ? 'II' : (sem === '1' || sem === 'GANJIL' ? 'I' : sem),
    kelas: kelasBaku ? normalizeKelas(kelasBaku) : 'SEMUA',
    hariSekolah: 6,
    totalHariKalender,
    totalMinggu,
    totalLiburKhusus,
    totalHariEfektif,
    totalHariEfektifReguler,
    totalHariAsesmen,
    totalHariNonReguler,
    pekanKalender: totalPekanKalender,
    pekanEfektifBulat,
    pekanEfektifReguler,
    pekanEfektifDesimal,
    pekanTidakEfektif,
    jpPerPekan,
    estimasiJpEfektif: jpPerPekan > 0 ? Math.round(pekanEfektifBulat * jpPerPekan) : 0,
    efektifPerHari: totalEfektifPerHari,
    rincianBulan,
    rincianMingguan
  };
}
