/**
 * 04_Auth_Kalender.gs
 * Autentikasi & Otorisasi RBAC server-side (ADMIN = Operator, KEPSEK, WALI, GURU_MAPEL)
 * serta Kalender Pendidikan 6 Hari Sekolah (Senin-Sabtu, Minggu libur rutin).
 */

const ALLOWED_ROLES_ = Object.freeze(['ADMIN', 'KEPSEK', 'WALI', 'GURU_MAPEL']);

function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text || ''),
    Utilities.Charset.UTF_8
  );
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function md5Hex_(text) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.MD5,
    String(text || ''),
    Utilities.Charset.UTF_8
  );
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function sha256Base64_(text) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text || ''),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64Encode(bytes);
}

function findUserAdminSheet_(ss) {
  const candidates = [EXISTING_SHEETS.USER_ADMIN, 'USER', 'user', 'Users', 'users', 'db_user', 'Data_User'];
  for (let i = 0; i < candidates.length; i++) {
    const sh = ss.getSheetByName(candidates[i]);
    if (sh) return sh;
  }
  const all = ss.getSheets();
  for (let i = 0; i < all.length; i++) {
    if (all[i].getName().trim().toLowerCase() === 'user') return all[i];
  }
  return null;
}

function findColPriority_(headers, exactWords, partialWords, excludeWords, fallbackIdx) {
  const norm = (headers || []).map(h => String(h || '').trim().toUpperCase());
  const isExcluded = h => (excludeWords || []).some(ex => h === ex || h.indexOf(ex) >= 0);

  for (let w = 0; w < exactWords.length; w++) {
    const idx = norm.findIndex(h => h === exactWords[w] && !isExcluded(h));
    if (idx >= 0) return idx;
  }
  for (let w = 0; w < partialWords.length; w++) {
    const idx = norm.findIndex(h => h.indexOf(partialWords[w]) >= 0 && !isExcluded(h));
    if (idx >= 0) return idx;
  }
  return fallbackIdx;
}

function verifyStoredSecret_(storedRaw, inputSecret) {
  const stored = String(storedRaw || '').trim();
  const secret = String(inputSecret || '');
  if (!stored || !secret) return false;

  if (timingSafeEqual_(stored, secret)) return true;
  if (timingSafeEqual_(stored, secret.trim())) return true;

  if (stored.length === 64 && /^[0-9a-f]+$/i.test(stored)) {
    if (timingSafeEqual_(stored.toLowerCase(), sha256Hex_(secret))) return true;
  }
  if (stored.length === 32 && /^[0-9a-f]+$/i.test(stored)) {
    if (timingSafeEqual_(stored.toLowerCase(), md5Hex_(secret))) return true;
  }
  if (stored.length >= 43 && stored.length <= 45 && stored.endsWith('=')) {
    if (timingSafeEqual_(stored, sha256Base64_(secret))) return true;
  }
  return false;
}

function timingSafeEqual_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Mengatur atau memperbarui PIN guru/staf pada tab pn_auth (salted SHA-256).
 * Mendukung NIP maupun idGtk (untuk guru honorer/mulok yang belum memiliki NIP).
 */
function setPinGuru_(nipOrId, role, pinPlain, aktifFlag) {
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_auth');

  const rawId = String(nipOrId || '').trim();
  const cleanId = normalizeNip_(rawId) || rawId;
  const cleanRole = String(role || '').trim().toUpperCase();
  const pinStr = String(pinPlain || '');
  const aktifVal = (aktifFlag === undefined || aktifFlag === null || aktifFlag === '' || aktifFlag === true || String(aktifFlag).toUpperCase() === 'YA')
    ? 'YA'
    : 'TIDAK';

  if (!cleanId || ALLOWED_ROLES_.indexOf(cleanRole) < 0) {
    throw new Error('NIP/ID GTK atau Role (' + ALLOWED_ROLES_.join(', ') + ') tidak valid.');
  }
  if (pinStr.length < 4) {
    throw new Error('PIN minimal terdiri dari 4 karakter.');
  }

  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const hash = sha256Hex_(salt + ':' + pinStr);
  const now = nowWib_();
  const rec = [cleanId, cleanRole, hash, salt, aktifVal, now];

  const lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    const rows = sh.getRange(2, 1, lastRow - 1, 6).getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      const existingId = normalizeNip_(rows[i][0]) || String(rows[i][0] || '').trim();
      if (existingId === cleanId) {
        sh.getRange(i + 2, 1, 1, 6).setValues([rec]);
        return { nip: cleanId, role: cleanRole, aktif: aktifVal, status: 'updated' };
      }
    }
  }

  sh.appendRow(rec);
  return { nip: cleanId, role: cleanRole, aktif: aktifVal, status: 'created' };
}

function toggleStatusAkunAuth_(nipOrId, aktif) {
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_auth');
  const cleanId = normalizeNip_(nipOrId) || String(nipOrId || '').trim();
  if (!cleanId) throw new Error('NIP/ID GTK wajib diisi.');

  const aktifVal = (aktif === true || String(aktif).toUpperCase() === 'YA') ? 'YA' : 'TIDAK';
  const lastRow = sh.getLastRow();
  if (lastRow < 2) throw new Error('Akun belum terdaftar di pn_auth.');

  const rows = sh.getRange(2, 1, lastRow - 1, 6).getDisplayValues();
  for (let i = 0; i < rows.length; i++) {
    const existingId = normalizeNip_(rows[i][0]) || String(rows[i][0] || '').trim();
    if (existingId === cleanId) {
      sh.getRange(i + 2, 5, 1, 2).setValues([[aktifVal, nowWib_()]]);
      return { nip: cleanId, aktif: aktifVal };
    }
  }
  throw new Error('Akun "' + cleanId + '" belum memiliki PIN di pn_auth.');
}

/**
 * Daftar status akun guru untuk Panel Operator (gabungan db_gtk whitelist + pn_auth).
 * DILARANG mengembalikan pin_hash maupun salt.
 */
function getDaftarAkunAuth_() {
  const refGtk = getReferensiGtk_();
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_auth');
  const authMap = {};

  if (sh && sh.getLastRow() >= 2) {
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getDisplayValues();
    rows.forEach(r => {
      const id = normalizeNip_(r[0]) || String(r[0] || '').trim();
      if (!id) return;
      authMap[id] = {
        loginId: id,
        role: String(r[1] || '').trim().toUpperCase(),
        hasPin: Boolean(String(r[2] || '').trim()),
        aktif: String(r[4] || '').trim().toUpperCase() === 'YA',
        updatedAt: String(r[5] || '').trim()
      };
    });
  }

  const matchedIds = new Set();
  const list = refGtk.guru.map(g => {
    const key = (g.nipNorm && authMap[g.nipNorm]) ? g.nipNorm : g.idGtk;
    const auth = authMap[key] || null;
    if (auth) matchedIds.add(key);

    // Rekomendasi role otomatis dari db_gtk jika belum disetel di pn_auth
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

  // Sertakan akun tambahan di pn_auth yang tidak ada di db_gtk (mis. akun Operator tambahan)
  Object.keys(authMap).forEach(id => {
    if (matchedIds.has(id)) return;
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
  });

  return list;
}

/**
 * Proses login:
 * 1. Cek tab existing "User" secara READ-ONLY => role ADMIN (= Operator)
 * 2. Cek tab "pn_auth" (salted SHA-256) => role ADMIN / KEPSEK / WALI / GURU_MAPEL
 */
function handleLogin_(payload) {
  const usernameRaw = String(payload && payload.username ? payload.username : '').trim();
  const secret = String(payload && payload.password !== undefined ? payload.password : '');
  if (!usernameRaw || !secret) {
    return fail_('Username/NIP dan Password/PIN wajib diisi.', 'INVALID_INPUT');
  }

  const ss = getSpreadsheet_();
  const refGtk = getReferensiGtk_();

  // 1. Cek tab existing "User" (READ-ONLY) dengan deteksi kolom prioritas & dukungan hash
  const shUser = findUserAdminSheet_(ss);
  if (shUser && shUser.getLastRow() >= 1) {
    const rows = shUser.getDataRange().getDisplayValues();

    let headerRowIdx = -1;
    for (let r = 0; r < Math.min(4, rows.length); r++) {
      const joined = rows[r].map(c => String(c || '').trim().toUpperCase()).join('|');
      if (
        joined.indexOf('USERNAME') >= 0 ||
        joined.indexOf('PASSWORD') >= 0 ||
        joined.indexOf('SANDI') >= 0 ||
        joined.indexOf('PASS') >= 0
      ) {
        headerRowIdx = r;
        break;
      }
    }

    const hasHeader = headerRowIdx >= 0;
    const h = hasHeader ? rows[headerRowIdx] : [];
    const firstColUpper = hasHeader ? String(h[0] || '').trim().toUpperCase() : '';
    const defaultUserIdx = (firstColUpper === 'NO' || firstColUpper === 'ID' || firstColUpper === 'ID_USER' || firstColUpper === 'USER_ID') ? 1 : 0;

    const cUser = hasHeader
      ? findColPriority_(h, ['USERNAME', 'USER NAME', 'USER', 'LOGIN', 'EMAIL', 'NIP'], ['USERNAME', 'LOGIN', 'EMAIL', 'USER', 'NIP'], ['ID_USER', 'USER_ID', 'ID USER', 'NAMA'], defaultUserIdx)
      : 0;
    const cEmailAlt = hasHeader
      ? findColPriority_(h, ['EMAIL', 'NIP'], ['EMAIL', 'NIP'], ['NAMA'], -1)
      : -1;
    const cPass = hasHeader
      ? findColPriority_(h, ['PASSWORD', 'KATA SANDI', 'SANDI', 'PASS', 'PIN'], ['PASSWORD', 'SANDI', 'PASS', 'PIN'], ['CONFIRM', 'ULANG'], cUser + 1)
      : 1;
    const cNama = hasHeader
      ? findColPriority_(h, ['NAMA LENGKAP', 'NAMA USER', 'NAMA', 'FULLNAME', 'NAME'], ['NAMA', 'NAME'], ['USERNAME', 'USER NAME'], cPass + 1)
      : 2;
    const cRole = hasHeader
      ? findColPriority_(h, ['ROLE', 'LEVEL', 'HAK AKSES', 'JABATAN'], ['ROLE', 'LEVEL', 'AKSES'], [], -1)
      : -1;
    const cAktif = hasHeader
      ? findColPriority_(h, ['AKTIF', 'STATUS', 'IS_ACTIVE'], ['AKTIF', 'STATUS'], [], -1)
      : -1;

    const startIdx = hasHeader ? headerRowIdx + 1 : 0;
    const inputLower = usernameRaw.toLowerCase();
    const inputNipNorm = normalizeNip_(usernameRaw);

    for (let i = startIdx; i < rows.length; i++) {
      const row = rows[i];
      const u = String(row[cUser] || '').trim();
      const alt = cEmailAlt >= 0 ? String(row[cEmailAlt] || '').trim() : '';
      const p = String(row[cPass] || '').trim();
      if ((!u && !alt) || !p) continue;

      if (cAktif >= 0) {
        const st = String(row[cAktif] || '').trim().toUpperCase();
        if (st === 'TIDAK' || st === 'NONAKTIF' || st === 'NON AKTIF' || st === '0' || st === 'FALSE' || st === 'INACTIVE') {
          continue;
        }
      }

      const matchUser =
        (u && u.toLowerCase() === inputLower) ||
        (u && inputNipNorm && normalizeNip_(u) === inputNipNorm) ||
        (alt && alt.toLowerCase() === inputLower) ||
        (alt && inputNipNorm && normalizeNip_(alt) === inputNipNorm);

      if (matchUser && verifyStoredSecret_(p, secret)) {
        const namaUser = String(row[cNama] || u || 'Operator Sekolah').trim() || 'Operator Sekolah';
        const rawRole = cRole >= 0 ? String(row[cRole] || '').trim().toUpperCase() : 'ADMIN';

        let resolvedRole = 'ADMIN';
        if (rawRole.indexOf('KEPSEK') >= 0 || rawRole.indexOf('KEPALA') >= 0) {
          resolvedRole = 'KEPSEK';
        } else if (rawRole.indexOf('WALI') >= 0) {
          resolvedRole = 'WALI';
        } else if (rawRole.indexOf('GURU') >= 0 && rawRole.indexOf('ADMIN') < 0 && rawRole.indexOf('OPERATOR') < 0) {
          resolvedRole = 'GURU_MAPEL';
        }

        const matchedGtk = refGtk.guru.find(g =>
          (inputNipNorm && g.nipNorm === inputNipNorm) ||
          normalizeNamaKey_(g.nama) === normalizeNamaKey_(namaUser)
        );
        if (resolvedRole === 'GURU_MAPEL' && matchedGtk && matchedGtk.isWali) {
          resolvedRole = 'WALI';
        }

        return createSession_({
          role: resolvedRole,
          isOperator: resolvedRole === 'ADMIN',
          nip: (matchedGtk && matchedGtk.nip) || u || alt,
          idGtk: (matchedGtk && matchedGtk.idGtk) || u || alt,
          nama: (matchedGtk && matchedGtk.nama) || namaUser,
          kelasList: matchedGtk ? matchedGtk.kelas : [],
          mapelList: matchedGtk ? matchedGtk.mapel : [],
          waliKelasOf: matchedGtk ? matchedGtk.waliKelasOf : ''
        });
      }
    }
  }

  // 2. Cek tab "pn_auth" (salted SHA-256)
  const shAuth = ss.getSheetByName('pn_auth');
  if (shAuth && shAuth.getLastRow() >= 2) {
    const rows = shAuth.getRange(2, 1, shAuth.getLastRow() - 1, 6).getDisplayValues();
    const userNorm = normalizeNip_(usernameRaw) || usernameRaw.toUpperCase();

    for (let i = 0; i < rows.length; i++) {
      const idColRaw = String(rows[i][0] || '').trim();
      const idColNorm = normalizeNip_(idColRaw) || idColRaw.toUpperCase();
      const role = String(rows[i][1] || '').trim().toUpperCase();
      const pinHash = String(rows[i][2] || '').trim();
      const salt = String(rows[i][3] || '').trim();
      const aktif = String(rows[i][4] || '').trim().toUpperCase();

      if (!idColRaw || aktif !== 'YA') continue;

      if (idColNorm === userNorm || idColRaw.toLowerCase() === usernameRaw.toLowerCase()) {
        const calcHash = sha256Hex_(salt + ':' + secret);
        if (timingSafeEqual_(pinHash, calcHash)) {
          const g = refGtk.guru.find(x =>
            (x.nipNorm && x.nipNorm === idColNorm) ||
            x.idGtk.toUpperCase() === idColNorm ||
            x.nip.toLowerCase() === idColRaw.toLowerCase()
          ) || {};

          const waliOf = g.waliKelasOf || (role === 'WALI' && (g.kelas || []).length === 1 ? g.kelas[0] : '');

          return createSession_({
            role: ALLOWED_ROLES_.indexOf(role) >= 0 ? role : 'GURU_MAPEL',
            isOperator: role === 'ADMIN',
            nip: g.nip || idColRaw,
            idGtk: g.idGtk || idColRaw,
            nama: g.nama || idColRaw,
            jabatan: g.jabatan || role,
            kelasList: g.kelas || [],
            mapelList: g.mapel || [],
            waliKelasOf: waliOf
          });
        }
      }
    }
  }

  return fail_('Username/NIP atau Password/PIN tidak cocok, atau akun belum diaktifkan.', 'UNAUTHORIZED');
}

function createSession_(user) {
  const token =
    Utilities.getUuid().replace(/-/g, '') +
    Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  CacheService.getScriptCache().put('sess_' + token, JSON.stringify(user), SESSION_TTL);
  return ok_({ token: token, user: user }, 'Login berhasil');
}

/**
 * Validasi sesi & RBAC server-side wajib di setiap endpoint terproteksi.
 */
function requireAuth_(token, allowedRoles) {
  if (!token) {
    throw new Error('UNAUTHORIZED: Token sesi tidak ditemukan. Silakan login kembali.');
  }
  const cache = CacheService.getScriptCache();
  const key = 'sess_' + String(token).trim();
  const raw = cache.get(key);
  if (!raw) {
    throw new Error('UNAUTHORIZED: Sesi telah berakhir. Silakan login kembali.');
  }
  const user = JSON.parse(raw);
  if (allowedRoles && allowedRoles.length > 0 && allowedRoles.indexOf(user.role) < 0) {
    throw new Error('FORBIDDEN: Hak akses "' + user.role + '" tidak diizinkan untuk aksi ini.');
  }
  return user;
}

function canViewKelas_(user, kelasRaw) {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'KEPSEK') return true;
  const kelas = normalizeKelas_(kelasRaw);
  return (user.kelasList || []).indexOf(kelas) >= 0 || user.waliKelasOf === kelas;
}

function assertViewKelas_(user, kelasRaw) {
  const kelas = normalizeKelas_(kelasRaw);
  if (!kelas) throw new Error('Parameter kelas wajib diisi.');
  if (!canViewKelas_(user, kelas)) {
    throw new Error('FORBIDDEN: Anda tidak memiliki akses ke ' + kelas + '.');
  }
  return kelas;
}

function canManageWaliKelas_(user, kelasRaw) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  const kelas = normalizeKelas_(kelasRaw);
  if (user.role === 'WALI') {
    return user.waliKelasOf === kelas || (user.kelasList || []).indexOf(kelas) >= 0;
  }
  return false;
}

function assertWaliOrAdmin_(user, kelasRaw) {
  const kelas = normalizeKelas_(kelasRaw);
  if (!kelas) throw new Error('Parameter kelas wajib diisi.');
  if (!canManageWaliKelas_(user, kelas)) {
    throw new Error('FORBIDDEN: Hanya Wali Kelas ' + kelas + ' atau Operator yang dapat mengubah data ini.');
  }
  return kelas;
}

/**
 * Validasi hak edit nilai/perangkat mapel pada kelas tertentu:
 * - ADMIN (= Operator): akses penuh seluruh kelas & mapel
 * - KEPSEK: read-only (tidak boleh mengedit nilai)
 * - GURU_MAPEL: wajib mengajar kelas tersebut DAN mengampu mapel tersebut di db_gtk
 * - WALI: hanya boleh mengedit mapel yang diampu di kelas binaannya pada db_gtk.
 *   Apabila kolom Mapel guru kelas di db_gtk berisi "Guru Kelas" atau kosong,
 *   Wali Kelas otomatis diizinkan mengedit mapel kelas umum (selain mapel yang
 *   secara eksklusif diampu Guru Mapel khusus di kelas tersebut).
 */
function canEditMapelKelas_(user, kelasRaw, mapelRaw) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'KEPSEK') return false;

  const kelas = normalizeKelas_(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  if (!kelas || !mapel) return false;
  if (!canViewKelas_(user, kelas)) return false;

  const userMapels = (user.mapelList || []).filter(m =>
    m && normalizeMapelKey_(m) !== 'GURU KELAS' && normalizeMapelKey_(m) !== 'TEMATIK'
  );

  if (userMapels.length > 0) {
    return userMapels.some(m => isSameMapel_(m, mapel));
  }

  // Fallback untuk Wali Kelas apabila kolom M di db_gtk tertulis "Guru Kelas" atau kosong
  if (user.role === 'WALI' && canManageWaliKelas_(user, kelas)) {
    const refGtk = getReferensiGtk_();
    const specialistList = refGtk.guruMapelByKelas[kelas] || [];
    const handledByOtherSpecialist = specialistList.some(sp =>
      sp.idGtk !== user.idGtk && isSameMapel_(sp.mapel, mapel)
    );
    return !handledByOtherSpecialist;
  }

  return false;
}

function assertEditMapel_(user, kelasRaw, mapelRaw) {
  const kelas = normalizeKelas_(kelasRaw);
  const mapel = String(mapelRaw || '').trim();
  if (!kelas || !mapel) throw new Error('Parameter kelas dan mata pelajaran wajib diisi.');
  if (!canEditMapelKelas_(user, kelas, mapel)) {
    throw new Error('FORBIDDEN: Anda tidak memiliki hak edit untuk mata pelajaran "' + mapel + '" di ' + kelas + '.');
  }
  return { kelas: kelas, mapel: mapel };
}

/* ==========================================================================
 * KALENDER PENDIDIKAN 6 HARI SEKOLAH (SENIN - SABTU, MINGGU LIBUR RUTIN)
 * ========================================================================== */

function getKalender_(tahunPelajaran, semesterFilter) {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('pn_kalender');
  if (!sh || sh.getLastRow() < 2) return [];

  const tpTarget = normalizeTahunPelajaran_(tahunPelajaran || '');
  const semTarget = String(semesterFilter || '').trim().toUpperCase();

  const range = sh.getRange(2, 1, sh.getLastRow() - 1, PN_SCHEMAS.pn_kalender.length);
  const dRows = range.getDisplayValues();
  const rRows = range.getValues();

  const out = [];
  for (let i = 0; i < dRows.length; i++) {
    const dr = dRows[i];
    const tgl = (Object.prototype.toString.call(rRows[i][0]) === '[object Date]' && !isNaN(rRows[i][0].getTime()))
      ? parseTanggalID_(rRows[i][0])
      : parseTanggalID_(dr[0]);
    if (!tgl) continue;

    const tpRow = normalizeTahunPelajaran_(dr[1]);
    const semRow = String(dr[2] || '').trim().toUpperCase();
    if (tpTarget && tpRow && tpRow !== tpTarget) continue;
    if (semTarget && semRow && semRow !== semTarget) continue;

    out.push({
      tanggal: tgl,
      tahunPelajaran: tpRow || dr[1],
      semester: semRow || dr[2],
      kategori: String(dr[3] || 'LIBUR').trim().toUpperCase(),
      keterangan: String(dr[4] || '').trim(),
      berlakuKelas: String(dr[5] || 'SEMUA').trim() || 'SEMUA',
      masukEfektif: String(dr[6] || '').trim().toUpperCase() === 'YA',
      updatedAt: String(dr[7] || '').trim()
    });
  }

  return out.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
}

function saveKalenderBatch_(items) {
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_kalender');
  const cfg = getConfig_();
  const now = nowWib_();
  const cols = PN_SCHEMAS.pn_kalender.length;

  const lastRow = sh.getLastRow();
  let rowsOut = [];
  if (lastRow >= 2) {
    const range = sh.getRange(2, 1, lastRow - 1, cols);
    const dRows = range.getDisplayValues();
    const rRows = range.getValues();
    rowsOut = dRows.map((dr, idx) => {
      const tgl = (Object.prototype.toString.call(rRows[idx][0]) === '[object Date]')
        ? parseTanggalID_(rRows[idx][0])
        : parseTanggalID_(dr[0]);
      return [
        tgl || dr[0],
        normalizeTahunPelajaran_(dr[1]) || dr[1],
        dr[2],
        dr[3],
        dr[4],
        dr[5] || 'SEMUA',
        dr[6],
        dr[7]
      ];
    }).filter(r => r[0]);
  }

  const indexMap = {};
  rowsOut.forEach((r, idx) => {
    const berlakuNorm = String(r[5] || 'SEMUA').trim().toUpperCase() === 'SEMUA'
      ? 'SEMUA'
      : normalizeKelas_(r[5]).toUpperCase();
    indexMap[String(r[0]) + '|' + berlakuNorm] = idx;
  });

  let upserted = 0;
  (items || []).forEach(it => {
    const tgl = parseTanggalID_(it && it.tanggal);
    if (!tgl) return;

    const rawBerlaku = String(it.berlakuKelas || 'SEMUA').trim();
    const berlakuFinal = (!rawBerlaku || rawBerlaku.toUpperCase() === 'SEMUA')
      ? 'SEMUA'
      : normalizeKelas_(rawBerlaku);
    const berlakuKey = berlakuFinal.toUpperCase();

    const masukEfektifBool =
      it.masukEfektif === true ||
      String(it.masukEfektif || '').toUpperCase() === 'YA';

    const rec = [
      tgl,
      normalizeTahunPelajaran_(it.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027'),
      String(it.semester || cfg.semester_aktif || 'I').trim().toUpperCase(),
      String(it.kategori || 'LIBUR').trim().toUpperCase(),
      String(it.keterangan || '').trim(),
      berlakuFinal,
      masukEfektifBool ? 'YA' : 'TIDAK',
      now
    ];

    const key = tgl + '|' + berlakuKey;
    if (indexMap[key] !== undefined) {
      rowsOut[indexMap[key]] = rec;
    } else {
      indexMap[key] = rowsOut.length;
      rowsOut.push(rec);
    }
    upserted++;
  });

  rowsOut.sort((a, b) => String(a[0]).localeCompare(String(b[0])));

  if (lastRow >= 2) {
    sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (rowsOut.length > 0) {
    sh.getRange(2, 1, rowsOut.length, cols).setValues(rowsOut);
  }
  return { upserted: upserted, totalBaris: rowsOut.length };
}

function deleteKalender_(tanggal, berlakuKelas) {
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_kalender');
  const cols = PN_SCHEMAS.pn_kalender.length;
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return { deleted: 0 };

  const targetTgl = parseTanggalID_(tanggal);
  if (!targetTgl) throw new Error('Format tanggal kalender tidak valid.');

  const rawBerlaku = String(berlakuKelas || 'SEMUA').trim();
  const targetBerlaku = (!rawBerlaku || rawBerlaku.toUpperCase() === 'SEMUA')
    ? 'SEMUA'
    : normalizeKelas_(rawBerlaku).toUpperCase();

  const range = sh.getRange(2, 1, lastRow - 1, cols);
  const dRows = range.getDisplayValues();
  const rRows = range.getValues();

  const kept = [];
  let deleted = 0;

  for (let i = 0; i < dRows.length; i++) {
    const tgl = (Object.prototype.toString.call(rRows[i][0]) === '[object Date]')
      ? parseTanggalID_(rRows[i][0])
      : parseTanggalID_(dRows[i][0]);
    const rowBerlakuRaw = String(dRows[i][5] || 'SEMUA').trim();
    const rowBerlaku = (!rowBerlakuRaw || rowBerlakuRaw.toUpperCase() === 'SEMUA')
      ? 'SEMUA'
      : normalizeKelas_(rowBerlakuRaw).toUpperCase();

    if (tgl === targetTgl && rowBerlaku === targetBerlaku) {
      deleted++;
    } else if (tgl) {
      const copy = dRows[i].slice();
      copy[0] = tgl;
      kept.push(copy);
    }
  }

  sh.getRange(2, 1, lastRow - 1, cols).clearContent();
  if (kept.length > 0) {
    sh.getRange(2, 1, kept.length, cols).setValues(kept);
  }
  return { deleted: deleted };
}

/**
 * Menghitung hari efektif belajar dalam 1 bulan dengan skema 6 HARI SEKOLAH (Senin-Sabtu).
 * - Minggu (dow === 0) => LIBUR RUTIN
 * - Sabtu  (dow === 6) => TETAP AKTIF kecuali ditandai libur/non-efektif di pn_kalender.
 */
function hitungEfektifBulan_(tahun, bulan, kalenderItems, kelasBaku) {
  const y = Number(tahun);
  const m = Number(bulan);
  if (!y || !m || m < 1 || m > 12) {
    throw new Error('Parameter tahun dan bulan (1-12) tidak valid.');
  }

  const namaBulanList = [
    '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const namaHariList = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const totalHari = new Date(y, m, 0).getDate();
  const ym = y + '-' + String(m).padStart(2, '0');
  const klsNorm = normalizeKelas_(kelasBaku || '').toUpperCase();

  // Event khusus kelas menimpa event SEMUA pada tanggal yang sama
  const evByTgl = {};
  (kalenderItems || []).forEach(ev => {
    if (!String(ev.tanggal || '').startsWith(ym)) return;
    const berlakuRaw = String(ev.berlakuKelas || 'SEMUA').trim();
    const isSemua = !berlakuRaw || berlakuRaw.toUpperCase() === 'SEMUA';
    const berlakuNorm = isSemua ? 'SEMUA' : normalizeKelas_(berlakuRaw).toUpperCase();

    if (!isSemua && (!klsNorm || berlakuNorm !== klsNorm)) return;
    if (!evByTgl[ev.tanggal] || !isSemua) {
      evByTgl[ev.tanggal] = ev;
    }
  });

  let hariMinggu = 0;
  let hariLiburKhusus = 0;
  let hariEfektif = 0;
  const efektifPerDow = { Senin: 0, Selasa: 0, Rabu: 0, Kamis: 0, Jumat: 0, Sabtu: 0 };
  const detailHari = [];

  for (let d = 1; d <= totalHari; d++) {
    const tglStr = ym + '-' + String(d).padStart(2, '0');
    const dow = new Date(y, m - 1, d).getDay(); // 0=Minggu .. 6=Sabtu (Sabtu aktif!)
    const ev = evByTgl[tglStr] || null;
    let status = 'EFEKTIF';
    let isLibur = false;

    if (dow === 0) {
      status = 'MINGGU';
      isLibur = true;
      hariMinggu++;
    } else if (ev && !ev.masukEfektif) {
      status = ev.kategori || 'LIBUR';
      isLibur = true;
      hariLiburKhusus++;
    } else {
      hariEfektif++;
      efektifPerDow[namaHariList[dow]] += 1;
      if (ev && ev.masukEfektif) {
        status = ev.kategori || 'KEGIATAN_EFEKTIF';
      }
    }

    detailHari.push({
      tanggal: tglStr,
      hari: d,
      dow: dow,
      namaHari: namaHariList[dow],
      isMinggu: dow === 0,
      isSabtu: dow === 6,
      isLibur: isLibur,
      isEfektif: !isLibur,
      status: status,
      keterangan: ev ? ev.keterangan : ''
    });
  }

  return {
    tahun: y,
    bulan: m,
    namaBulan: namaBulanList[m],
    hariSekolah: 6,
    totalHari: totalHari,
    hariMinggu: hariMinggu,
    hariLiburKhusus: hariLiburKhusus,
    hariEfektif: hariEfektif,
    pekanEfektifEstimasi: Math.round((hariEfektif / 6) * 100) / 100,
    efektifPerHari: efektifPerDow,
    detailHari: detailHari
  };
}

/**
 * Kalkulator Pekan Efektif & JP Efektif 1 Semester penuh (6 bulan, skema 6 hari Senin-Sabtu)
 * untuk kebutuhan Kalender Pendidikan dan Prota/Promes.
 */
function hitungEfektifSemester_(tahunPelajaranRaw, semesterRaw, kelasBaku, jpPerPekanRaw) {
  const cfg = getConfig_();
  const tp = normalizeTahunPelajaran_(tahunPelajaranRaw || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(semesterRaw || cfg.semester_aktif || 'I').trim().toUpperCase();
  const tahunAwal = getTahunAwal_(tp);
  const jpPerPekan = Number(jpPerPekanRaw || 0);

  const months = (sem === 'II' || sem === '2' || sem === 'GENAP')
    ? [1, 2, 3, 4, 5, 6].map(m => ({ tahun: tahunAwal + 1, bulan: m }))
    : [7, 8, 9, 10, 11, 12].map(m => ({ tahun: tahunAwal, bulan: m }));

  const kal = getKalender_(tp);
  const rincianBulan = [];
  let totalHariKalender = 0;
  let totalMinggu = 0;
  let totalLiburKhusus = 0;
  let totalHariEfektif = 0;
  const totalEfektifPerHari = { Senin: 0, Selasa: 0, Rabu: 0, Kamis: 0, Jumat: 0, Sabtu: 0 };

  months.forEach(item => {
    const res = hitungEfektifBulan_(item.tahun, item.bulan, kal, kelasBaku || '');
    totalHariKalender += res.totalHari;
    totalMinggu += res.hariMinggu;
    totalLiburKhusus += res.hariLiburKhusus;
    totalHariEfektif += res.hariEfektif;
    Object.keys(totalEfektifPerHari).forEach(h => {
      totalEfektifPerHari[h] += (res.efektifPerHari[h] || 0);
    });
    rincianBulan.push({
      tahun: res.tahun,
      bulan: res.bulan,
      namaBulan: res.namaBulan,
      totalHari: res.totalHari,
      hariMinggu: res.hariMinggu,
      hariLiburKhusus: res.hariLiburKhusus,
      hariEfektif: res.hariEfektif,
      pekanEfektif: Math.floor(res.hariEfektif / 6),
      pekanEfektifDesimal: res.pekanEfektifEstimasi,
      efektifPerHari: res.efektifPerHari
    });
  });

  const totalPekanKalender = Math.round(((totalHariKalender - totalMinggu) / 6) * 100) / 100;
  const pekanEfektifDesimal = Math.round((totalHariEfektif / 6) * 100) / 100;
  const pekanEfektifBulat = Math.floor(totalHariEfektif / 6);
  const pekanTidakEfektif = Math.max(0, Math.round((totalPekanKalender - pekanEfektifDesimal) * 100) / 100);

  return {
    tahunPelajaran: tp,
    semester: (sem === '2' || sem === 'GENAP') ? 'II' : (sem === '1' || sem === 'GANJIL' ? 'I' : sem),
    kelas: kelasBaku ? normalizeKelas_(kelasBaku) : 'SEMUA',
    hariSekolah: 6,
    totalHariKalender: totalHariKalender,
    totalMinggu: totalMinggu,
    totalLiburKhusus: totalLiburKhusus,
    totalHariEfektif: totalHariEfektif,
    pekanKalender: totalPekanKalender,
    pekanEfektifBulat: pekanEfektifBulat,
    pekanEfektifDesimal: pekanEfektifDesimal,
    pekanTidakEfektif: pekanTidakEfektif,
    jpPerPekan: jpPerPekan,
    estimasiJpEfektif: jpPerPekan > 0 ? Math.round(pekanEfektifBulat * jpPerPekan) : 0,
    efektifPerHari: totalEfektifPerHari,
    rincianBulan: rincianBulan
  };
}
