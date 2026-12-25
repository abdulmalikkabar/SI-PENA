function sisfoBridge_(body) {
  const secret = PropertiesService.getScriptProperties().getProperty('SISFO_BRIDGE_SECRET');
  const deny = () => fail_('Akses ditolak.', 'FORBIDDEN');
  if (!secret || secret.length < 32 || typeof body.request !== 'string' || body.request.length > 15000000) return deny();
  const sign = text => Utilities.computeHmacSha256Signature(text, secret, Utilities.Charset.UTF_8)
    .map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
  if (!timingSafeEqual_(sign(body.request), body.signature)) return deny();
  const req = JSON.parse(body.request);
  const allowedActions = ['previewSisfo', 'syncSisfo', 'readLegacy', 'verifyLegacyLogin', 'uploadDriveFile'];
  if (!allowedActions.includes(req.action) || !Number.isSafeInteger(req.time) ||
      Math.abs(Date.now() - req.time) > 60000 || !/^[a-f0-9-]{36}$/.test(req.nonce)) return deny();
  if (req.action !== 'uploadDriveFile' && body.request.length > 1024) return deny();

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) return fail_('Server sibuk.', 'BUSY');
  try {
    const cache = CacheService.getScriptCache();
    const id = 'sisfo_nonce_' + req.nonce;
    if (cache.get(id)) return deny();
    cache.put(id, '1', 125);
  } finally {
    lock.releaseLock();
  }

  if (req.action === 'verifyLegacyLogin') {
    const loginRes = handleLogin_({ username: req.username, password: req.password });
    const parsed = JSON.parse(loginRes.getContent());
    if (!parsed || parsed.ok !== true || !parsed.data || !parsed.data.user) {
      return fail_(parsed && parsed.error ? parsed.error : 'Kredensial tidak cocok.', 'UNAUTHORIZED');
    }
    return ok_({ user: parsed.data.user });
  }

  if (req.action === 'uploadDriveFile') {
    try {
      const uploaded = uploadPortofolioFileToDrive_(req.base64Data, req.fileName, req.mimeType);
      return ok_(uploaded);
    } catch (err) {
      return fail_('Gagal mengunggah berkas ke Google Drive.', 'DRIVE_ERROR');
    }
  }

  let user;
  if (req.trustedAdmin && typeof req.trustedAdmin === 'object' && req.trustedAdmin.role === 'ADMIN') {
    user = req.trustedAdmin;
  } else {
    user = requireAuth_(req.token, ['ADMIN']);
  }
  try {
    if (req.action === 'readLegacy') {
      return withLock_(() => exportLegacyTables_(req.nonce, sign), 3000);
    }
    const rows = readSisfoMaster_();
    const counts = {};
    Object.keys(rows).forEach(key => { counts[key] = rows[key].length; });
    if (!counts.siswa || !counts.gtk) throw new Error();
    const snapshot = JSON.stringify(rows);
    const data = { counts, digest: sign(snapshot) };
    if (req.action === 'syncSisfo') {
      data.snapshot = snapshot;
      data.operator = sign('operator:' + (user.idGtk || user.nip || user.nama));
    }
    return ok_(data);
  } catch (err) {
    return fail_('Data induk tidak lengkap atau gagal dibaca.', 'SOURCE_ERROR');
  }
}

function readSisfoMaster_() {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(EXISTING_SHEETS.SISWA);
  if (!sh || sh.getLastRow() < 5) throw new Error();
  const size = sh.getLastRow() - 4;
  const classes = sh.getRange(5, 43, size, 1).getDisplayValues();
  const siswa = sh.getRange(5, 2, size, 4).getDisplayValues().map((row, i) => ({
    nama: row[0].trim(), nis: row[1].trim(), jk: row[2].trim().toUpperCase().slice(0, 1),
    nisn: normalizeNisn_(row[3]), kelas: normalizeKelas_(classes[i][0])
  })).filter(r => r.nama && !SISWA_HEADER_NOISE_.includes(r.nama.toUpperCase()));
  const gtk = getReferensiGtk_(true).guru.map(g => ({
    idGtk: g.idGtk, nama: g.nama, nip: g.nip, jabatan: g.jabatan, tugas: g.tugas,
    mapel: g.mapel, kelas: g.kelas, isWali: g.isWali, waliKelasOf: g.waliKelasOf
  }));
  const mutasi = name => {
    if (!ss.getSheetByName(name)) throw new Error();
    return readMutasiTab_(ss, name).map(m => ({
      nama: m.nama, nisn: m.nisn, kelasBaku: m.kelasBaku, jk: m.jk, tglSurat: m.tglSurat,
      status: m.status, tahunPelajaran: m.tahunPelajaran
    }));
  };
  return { siswa, gtk, masuk: mutasi(EXISTING_SHEETS.MASUK), keluar: mutasi(EXISTING_SHEETS.KELUAR) };
}
