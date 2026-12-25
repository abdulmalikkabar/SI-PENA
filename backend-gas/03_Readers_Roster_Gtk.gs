/**
 * 03_Readers_Roster_Gtk.gs
 * Pembaca read-only db_gtk dengan WHITELIST KOLOM KETAT (bebas NIK/rekening/NOP)
 * serta mesin rekonsiliasi 3 tab siswa (db_siswa + rekap_siswa_masuk + rekap_siswa_keluar).
 */

const GTK_HEADER_NOISE_ = Object.freeze([
  'NAMA', 'NAMA LENGKAP', 'NAMA GTK', 'NAMA GURU', 'NAMA PTK', '(2)', '2'
]);

const SISWA_HEADER_NOISE_ = Object.freeze([
  'NAMA', 'NAMA SISWA', 'NAMA PESERTA DIDIK', 'NAMA LENGKAP', '(2)', '(4)', '2', '4'
]);

/**
 * Membaca tab db_gtk secara READ-ONLY hanya pada indeks kolom yang di-whitelist:
 * - B  (idx 1)  = Nama
 * - C  (idx 2)  = NIP
 * - K  (idx 10) = Jabatan
 * - M  (idx 12) = Mata Pelajaran (dipecah dengan splitMapel_ TANPA koma)
 * - N  (idx 13) = Tugas Tambahan
 * - AD (idx 29) = Status Aktif Mengajar
 * - AM (idx 38) = Kelas (dinormalisasi ke "Kelas X Y")
 *
 * DILARANG membaca/mengirim kolom sensitif seperti NIK, Nomor Rekening, atau NOP/PPB2.
 */
function getReferensiGtk_(fresh) {
  const cached = fresh === true ? null : cacheGetJson_(CACHE_KEYS.GTK);
  if (cached) return cached;

  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(EXISTING_SHEETS.GTK);
  if (!sh) throw new Error('Tab existing "db_gtk" tidak ditemukan di spreadsheet.');

  const lastRow = sh.getLastRow();
  if (lastRow < 2) {
    return { guru: [], mapelUnik: [], waliKelas: {}, guruMapelByKelas: {}, kepsek: null };
  }

  const maxColNeeded = Math.min(Math.max(sh.getLastColumn(), 39), sh.getMaxColumns());
  const values = sh.getRange(1, 1, lastRow, maxColNeeded).getDisplayValues();

  // Deteksi baris header pada 5 baris pertama (default baris 1 / idx 0)
  let startRow = 1;
  for (let hIdx = 0; hIdx < Math.min(5, values.length); hIdx++) {
    const colB = String(values[hIdx][1] || '').trim().toUpperCase();
    const colC = String(values[hIdx][2] || '').trim().toUpperCase();
    if (colB.indexOf('NAMA') >= 0 && (colC.indexOf('NIP') >= 0 || String(values[hIdx][10] || '').toUpperCase().indexOf('JABATAN') >= 0)) {
      startRow = hIdx + 1;
    }
  }

  const guru = [];
  const mapelSet = new Set();
  const waliKelas = {};
  const guruMapelByKelas = {};
  const usedIdGtk = {};
  let kepsek = null;

  for (let r = startRow; r < values.length; r++) {
    const row = values[r];

    // WHITELIST EKSPLISIT — hanya 7 indeks kolom berikut yang disentuh:
    const nama        = String(row[1]  || '').trim(); // B
    const nipRaw      = String(row[2]  || '').trim(); // C
    const jabatan     = String(row[10] || '').trim(); // K
    const mapelRaw    = String(row[12] || '').trim(); // M
    const tugas       = String(row[13] || '').trim(); // N
    const statusAktif = String(row[29] || '').trim(); // AD
    const kelasRaw    = String(row[38] || '').trim(); // AM

    if (!nama || GTK_HEADER_NOISE_.indexOf(nama.toUpperCase()) >= 0) continue;

    const aktifUpper = statusAktif.toUpperCase();
    if (
      aktifUpper &&
      (
        aktifUpper.indexOf('NON') >= 0 ||
        aktifUpper.indexOf('TIDAK AKTIF') >= 0 ||
        aktifUpper.indexOf('PENSIUN') >= 0 ||
        aktifUpper.indexOf('MUTASI') >= 0 ||
        aktifUpper.indexOf('KELUAR') >= 0 ||
        aktifUpper === 'TIDAK' ||
        aktifUpper === '0'
      )
    ) {
      continue;
    }

    const nipNorm = normalizeNip_(nipRaw);
    let baseIdGtk = nipNorm || ('GTK_' + slugIdentifier_(nama));
    if (usedIdGtk[baseIdGtk]) {
      usedIdGtk[baseIdGtk] += 1;
      baseIdGtk = baseIdGtk + '_' + usedIdGtk[baseIdGtk];
    } else {
      usedIdGtk[baseIdGtk] = 1;
    }

    const mapelList = splitMapel_(mapelRaw);
    let kelasList = Array.from(new Set(splitKelas_(kelasRaw).map(normalizeKelas_).filter(Boolean)));

    const roleText = (jabatan + ' ' + tugas).toUpperCase();

    // Fallback ekstraksi kelas jika tertulis di Tugas Tambahan (mis. "Wali Kelas IV A")
    if (kelasList.length === 0 && (roleText.indexOf('WALI KELAS') >= 0 || roleText.indexOf('GURU KELAS') >= 0)) {
      const mKls = roleText.match(/(?:WALI|GURU)\s+KELAS\s+((?:VI|IV|V|III|II|I|[1-6])(?:\s*[A-Z]\b)?)/i);
      if (mKls) {
        const extracted = normalizeKelas_(mKls[1]);
        if (extracted) kelasList = [extracted];
      }
    }

    mapelList.forEach(m => {
      if (m.toUpperCase() !== 'GURU KELAS') mapelSet.add(m);
    });

    // Deteksi Kepala Sekolah / Plt. Kepala Sekolah
    if (
      !kepsek &&
      (
        roleText.indexOf('KEPALA SEKOLAH') >= 0 ||
        roleText.indexOf('PLT. KEPALA') >= 0 ||
        roleText.indexOf('PLT KEPALA') >= 0 ||
        roleText.indexOf('KEPSEK') >= 0
      )
    ) {
      kepsek = {
        idGtk: baseIdGtk,
        nama: nama,
        nip: nipRaw || '-',
        jabatan: roleText.indexOf('PLT') >= 0 ? 'Plt. Kepala Sekolah' : 'Kepala Sekolah'
      };
    }

    // Deteksi Wali Kelas (Guru Kelas pada 1 rombel binaan)
    const isWaliCandidate = (roleText.indexOf('GURU KELAS') >= 0 || roleText.indexOf('WALI KELAS') >= 0);
    const isWali = isWaliCandidate && kelasList.length === 1;
    const waliKelasOf = isWali ? kelasList[0] : '';

    if (isWali && !waliKelas[waliKelasOf]) {
      waliKelas[waliKelasOf] = {
        idGtk: baseIdGtk,
        nama: nama,
        nip: nipRaw || '-'
      };
    }

    // Pemetaan Guru Mapel per Kelas
    const isGuruMapel =
      roleText.indexOf('MAPEL') >= 0 ||
      roleText.indexOf('AGAMA') >= 0 ||
      roleText.indexOf('PJOK') >= 0 ||
      roleText.indexOf('MULOK') >= 0 ||
      (!isWali && mapelList.length > 0);

    if (isGuruMapel) {
      kelasList.forEach(kls => {
        if (!guruMapelByKelas[kls]) guruMapelByKelas[kls] = [];
        mapelList.forEach(mpl => {
          guruMapelByKelas[kls].push({
            idGtk: baseIdGtk,
            mapel: mpl,
            nama: nama,
            nip: nipRaw || '-'
          });
        });
      });
    }

    guru.push({
      idGtk: baseIdGtk,
      nama: nama,
      nip: nipRaw || '-',
      nipNorm: nipNorm,
      jabatan: jabatan,
      tugas: tugas,
      mapel: mapelList,
      kelas: kelasList.sort(sortKelas_),
      isWali: isWali,
      waliKelasOf: waliKelasOf
    });
  }

  const result = {
    guru: guru,
    mapelUnik: Array.from(mapelSet).sort(),
    waliKelas: waliKelas,
    guruMapelByKelas: guruMapelByKelas,
    kepsek: kepsek
  };
  cachePutJson_(CACHE_KEYS.GTK, result, CACHE_TTL);
  return result;
}

/**
 * Membaca rekap_siswa_masuk atau rekap_siswa_keluar secara READ-ONLY.
 * Kolom standar spesifikasi:
 * B(1)=Tgl Surat, C(2)=No Surat, D(3)=Nama Siswa, E(4)=NISN, F(5)=Asal/Tujuan Sekolah,
 * G(6)=Alamat, H(7)=Kelas, I(8)=Link PDF, L(11)=Status, M(12)=TTL, N(13)=JK, O(14)=Nama Ibu, P(15)=Tahun Pelajaran.
 */
function readMutasiTab_(ss, sheetName) {
  const sh = ss.getSheetByName(sheetName);
  if (!sh) return [];
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return [];

  const maxCol = Math.min(Math.max(sh.getLastColumn(), 16), sh.getMaxColumns());
  const range = sh.getRange(1, 1, lastRow, maxCol);
  const displayVals = range.getDisplayValues();
  const rawVals = range.getValues();

  // Deteksi baris header pada 5 baris pertama (default idx 0)
  let headerIdx = 0;
  for (let i = 0; i < Math.min(5, displayVals.length); i++) {
    const joined = displayVals[i].map(x => String(x || '').toUpperCase()).join('|');
    if (joined.indexOf('NAMA') >= 0 && (joined.indexOf('NISN') >= 0 || joined.indexOf('SURAT') >= 0)) {
      headerIdx = i;
      break;
    }
  }

  const h = displayVals[headerIdx];
  const cTgl    = findCol_(h, ['TGL SURAT', 'TANGGAL SURAT', 'TANGGAL'], 1);               // B
  const cNoSrt  = findCol_(h, ['NO SURAT', 'NOMOR SURAT', 'NO. SURAT'], 2);                // C
  const cNama   = findCol_(h, ['NAMA SISWA', 'NAMA PESERTA', 'NAMA'], 3);                  // D
  const cNisn   = findCol_(h, ['NISN'], 4);                                                // E
  const cSek    = findCol_(h, ['SEKOLAH TUJUAN', 'ASAL SEKOLAH', 'TUJUAN', 'ASAL'], 5);    // F
  const cKelas  = findCol_(h, ['KELAS', 'ROMBEL'], 7);                                     // H
  const cStatus = findCol_(h, ['STATUS'], 11);                                             // L
  const cTtl    = findCol_(h, ['TEMPAT', 'TTL'], 12);                                      // M
  const cJk     = findCol_(h, ['JENIS KELAMIN', 'JK', 'L/P'], 13);                         // N
  const cTp     = findCol_(h, ['TAHUN PELAJARAN', 'TAHUN AJARAN'], 15);                    // P

  const rows = [];
  for (let r = headerIdx + 1; r < displayVals.length; r++) {
    const dRow = displayVals[r];
    const rRow = rawVals[r];

    const nama = String(dRow[cNama] || '').trim();
    if (!nama || SISWA_HEADER_NOISE_.indexOf(nama.toUpperCase()) >= 0) continue;

    const nisn = normalizeNisn_(dRow[cNisn]);
    const kelasBaku = normalizeKelas_(dRow[cKelas]);
    const rawDateCell = rRow[cTgl];
    const tglParsed = (Object.prototype.toString.call(rawDateCell) === '[object Date]' && !isNaN(rawDateCell.getTime()))
      ? parseTanggalID_(rawDateCell)
      : parseTanggalID_(dRow[cTgl]);

    rows.push({
      barisSheet: r + 1,
      nama: nama,
      nisn: nisn,
      kunci: nisn || ('NAMA|' + normalizeNamaKey_(nama) + '|' + kelasBaku),
      tglSurat: tglParsed,
      tglRaw: String(dRow[cTgl] || '').trim(),
      noSurat: String(dRow[cNoSrt] || '').trim(),
      sekolahTerkait: String(dRow[cSek] || '').trim(),
      kelasBaku: kelasBaku,
      status: String(dRow[cStatus] || '').trim().toUpperCase(),
      ttl: String(dRow[cTtl] || '').trim(),
      jk: String(dRow[cJk] || '').trim().toUpperCase(),
      tahunPelajaran: normalizeTahunPelajaran_(dRow[cTp])
    });
  }
  return rows;
}

function getOverrideNonDapodik_(ss) {
  const sh = ss.getSheetByName('pn_siswa_non_dapodik');
  const map = {};
  if (!sh || sh.getLastRow() < 2) return map;

  const rows = sh.getDataRange().getDisplayValues();
  for (let i = 1; i < rows.length; i++) {
    const key = String(rows[i][0] || '').trim();
    if (!key) continue;
    map[key] = {
      kunciSiswa: key,
      nisnOverride: normalizeNisn_(rows[i][1]),
      namaOverride: String(rows[i][2] || '').trim(),
      kelasOverride: normalizeKelas_(rows[i][3]),
      nisSementara: String(rows[i][4] || '').trim(),
      jkOverride: String(rows[i][5] || '').trim().toUpperCase(),
      aksiOperator: String(rows[i][6] || '').trim().toUpperCase(),
      catatan: String(rows[i][7] || '').trim(),
      updatedAt: String(rows[i][8] || '').trim()
    };
  }
  return map;
}

function saveOverrideNonDapodik_(item) {
  const ss = getSpreadsheet_();
  const sh = getWritablePnSheet_(ss, 'pn_siswa_non_dapodik');

  const key = String(item && item.kunciSiswa ? item.kunciSiswa : '').trim();
  if (!key) throw new Error('kunciSiswa wajib diisi.');

  const jkClean = String(item.jkOverride || '').trim().toUpperCase();
  if (jkClean && jkClean !== 'L' && jkClean !== 'P') {
    throw new Error('Jenis kelamin override harus L, P, atau kosong.');
  }

  const rec = [
    key,
    normalizeNisn_(item.nisn),
    String(item.nama || '').trim(),
    normalizeKelas_(item.kelasBaku),
    String(item.nisSementara || '').trim(),
    jkClean,
    String(item.aksiOperator || '').trim().toUpperCase(),
    String(item.catatan || '').trim(),
    nowWib_()
  ];

  const lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    const keys = sh.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || '').trim() === key) {
        sh.getRange(i + 2, 1, 1, rec.length).setValues([rec]);
        cacheRemoveJson_([CACHE_KEYS.ROSTER]);
        return { kunciSiswa: key, status: 'updated' };
      }
    }
  }

  sh.appendRow(rec);
  cacheRemoveJson_([CACHE_KEYS.ROSTER]);
  return { kunciSiswa: key, status: 'created' };
}

/**
 * Mesin Rekonsiliasi 3 Tab Siswa:
 * 1. db_siswa (mulai baris 5: B=Nama[1], C=NIPD/NIS[2], D=JK[3], E=NISN[4], AQ=Kelas[42])
 * 2. rekap_siswa_masuk (status sesuai pn_config.status_masuk_diterima, default "SELESAI")
 * 3. rekap_siswa_keluar (tglKeluar >= tglMasuk terbaru => PINDAH_KELUAR)
 */
function getRosterRekonsiliasi_() {
  const cached = cacheGetJson_(CACHE_KEYS.ROSTER);
  if (cached) return cached;

  const ss = getSpreadsheet_();
  const cfg = getConfig_();
  const taAktif = normalizeTahunPelajaran_(cfg.tahun_pelajaran || '2026/2027');
  const awalTa = getTahunAwal_(taAktif) + '-07-01';
  const statusMasukValid = splitConfigList_(cfg.status_masuk_diterima || 'SELESAI')
    .map(s => s.toUpperCase());

  const overrideMap = getOverrideNonDapodik_(ss);
  const rosterMap = {};
  const kelasSet = new Set();
  const diarsipkanList = [];

  // 1. Baca db_siswa (READ-ONLY, mulai baris 5)
  const shSiswa = ss.getSheetByName(EXISTING_SHEETS.SISWA);
  if (shSiswa && shSiswa.getLastRow() >= 5) {
    const maxColSiswa = Math.min(Math.max(shSiswa.getLastColumn(), 43), shSiswa.getMaxColumns());
    const data = shSiswa.getRange(5, 1, shSiswa.getLastRow() - 4, maxColSiswa).getDisplayValues();

    for (let i = 0; i < data.length; i++) {
      const nama = String(data[i][1] || '').trim();
      if (!nama || SISWA_HEADER_NOISE_.indexOf(nama.toUpperCase()) >= 0) continue;

      const nis = String(data[i][2] || '').trim();
      const jkRaw = String(data[i][3] || '').trim().toUpperCase();
      const nisn = normalizeNisn_(data[i][4]);
      const kelas = normalizeKelas_(data[i][42]);
      if (kelas) kelasSet.add(kelas);

      const jk = jkRaw.startsWith('L') ? 'L' : (jkRaw.startsWith('P') ? 'P' : '');
      const kunci = nisn || ('NAMA|' + normalizeNamaKey_(nama) + '|' + kelas);

      rosterMap[kunci] = {
        kunci: kunci,
        nisn: nisn,
        nis: nis,
        nama: nama,
        jk: jk,
        kelas: kelas,
        fase: getFaseByKelas_(kelas),
        adaDiDapodik: true,
        statusRoster: 'AKTIF_DAPODIK',
        badge: '',
        peringatanDapodik: '',
        tglMasuk: '',
        tglKeluar: '',
        noSuratMasuk: '',
        noSuratKeluar: '',
        sekolahAsal: '',
        sekolahTujuan: '',
        perluCekNisn: !nisn,
        perluVerifikasi: false,
        catatanOperator: ''
      };
    }
  }

  // Pencari kunci siswa di rosterMap berdasarkan NISN 10 digit atau fallback Nama + Kelas
  const findExistingKey = entry => {
    if (entry.nisn && rosterMap[entry.nisn]) return entry.nisn;
    const targetName = normalizeNamaKey_(entry.nama);
    const existingKeys = Object.keys(rosterMap);

    // Prioritas 1: Nama sama persis & kelas sama (atau salah satu kelas kosong)
    const exactKelasKey = existingKeys.find(k => {
      const s = rosterMap[k];
      return normalizeNamaKey_(s.nama) === targetName &&
             (!entry.kelasBaku || !s.kelas || s.kelas === entry.kelasBaku);
    });
    if (exactKelasKey) return exactKelasKey;

    return entry.kunci;
  };

  // 2. Baca rekap_siswa_masuk (READ-ONLY)
  const masukRows = readMutasiTab_(ss, EXISTING_SHEETS.MASUK);
  const latestMasuk = {};

  masukRows.forEach(m => {
    const kCandidate = findExistingKey(m);
    const ov = overrideMap[kCandidate] || overrideMap[m.kunci] || {};
    const forcedActive = ov.aksiOperator === 'AKTIFKAN';

    // Wajib berstatus diterima (mis. SELESAI) kecuali di-override AKTIFKAN oleh Operator
    if (!forcedActive && statusMasukValid.length > 0 && statusMasukValid.indexOf(m.status) < 0) {
      return;
    }

    // Jika kolom Tahun Pelajaran diisi pada baris masuk, cocokkan dengan Tahun Pelajaran aktif
    if (!forcedActive && m.tahunPelajaran && taAktif && m.tahunPelajaran !== taAktif) {
      // Tetap izinkan pencatatan sekolahAsal jika siswa sudah ada di db_siswa
      if (!rosterMap[kCandidate]) return;
    }

    if (!latestMasuk[kCandidate] || (m.tglSurat || '') >= (latestMasuk[kCandidate].tglSurat || '')) {
      latestMasuk[kCandidate] = m;
    }
  });

  Object.keys(latestMasuk).forEach(k => {
    const m = latestMasuk[k];
    const ov = overrideMap[k] || overrideMap[m.kunci] || {};

    if (rosterMap[k]) {
      // Siswa sudah masuk db_siswa: lengkapi tanggal mutasi masuk (jika di TA berjalan) & sekolah asal
      if (m.tglSurat && m.tglSurat >= awalTa) {
        rosterMap[k].tglMasuk = m.tglSurat;
      }
      rosterMap[k].noSuratMasuk = m.noSurat;
      rosterMap[k].sekolahAsal = m.sekolahTerkait;
      return;
    }

    const kelasFinal = ov.kelasOverride || m.kelasBaku;
    const nisnFinal = ov.nisnOverride || m.nisn;
    const jkCandidate = ov.jkOverride || m.jk;
    const jkNorm = jkCandidate.startsWith('L') ? 'L' : (jkCandidate.startsWith('P') ? 'P' : '');

    if (ov.aksiOperator === 'ARSIPKAN') {
      diarsipkanList.push({
        kunci: k,
        nisn: nisnFinal,
        nama: ov.namaOverride || m.nama,
        kelas: kelasFinal,
        tglMasuk: m.tglSurat,
        sekolahAsal: m.sekolahTerkait,
        aksiOperator: 'ARSIPKAN',
        catatanOperator: ov.catatan || ''
      });
      return;
    }

    if (kelasFinal) kelasSet.add(kelasFinal);

    rosterMap[k] = {
      kunci: k,
      nisn: nisnFinal,
      nis: ov.nisSementara || '',
      nama: ov.namaOverride || m.nama,
      jk: jkNorm,
      kelas: kelasFinal,
      fase: getFaseByKelas_(kelasFinal),
      adaDiDapodik: false,
      statusRoster: 'AKTIF_NON_DAPODIK',
      badge: 'Belum Dapodik',
      peringatanDapodik: '',
      tglMasuk: m.tglSurat,
      tglKeluar: '',
      noSuratMasuk: m.noSurat,
      noSuratKeluar: '',
      sekolahAsal: m.sekolahTerkait,
      sekolahTujuan: '',
      perluCekNisn: !nisnFinal,
      perluVerifikasi: (!m.tahunPelajaran && (!m.tglSurat || m.tglSurat < awalTa)) && ov.aksiOperator !== 'AKTIFKAN',
      catatanOperator: ov.catatan || ''
    };
  });

  // 3. Baca rekap_siswa_keluar (READ-ONLY)
  const keluarRows = readMutasiTab_(ss, EXISTING_SHEETS.KELUAR);
  const latestKeluar = {};

  keluarRows.forEach(kl => {
    if (kl.status === 'BATAL' || kl.status === 'DITOLAK' || kl.status === 'DRAFT') return;
    const k = findExistingKey(kl);
    if (!latestKeluar[k] || (kl.tglSurat || '') >= (latestKeluar[k].tglSurat || '')) {
      latestKeluar[k] = kl;
    }
  });

  Object.keys(latestKeluar).forEach(k => {
    const kl = latestKeluar[k];
    if (rosterMap[k]) {
      const s = rosterMap[k];
      // Pindah keluar berlaku apabila tidak ada tglMasuk lebih baru daripada tglKeluar
      if (!s.tglMasuk || !kl.tglSurat || kl.tglSurat >= s.tglMasuk) {
        s.statusRoster = 'PINDAH_KELUAR';
        s.tglKeluar = kl.tglSurat;
        s.noSuratKeluar = kl.noSurat;
        s.sekolahTujuan = kl.sekolahTerkait;
        if (s.adaDiDapodik) {
          s.peringatanDapodik = 'Perlu Update Dapodik';
          s.badge = 'Perlu Update Dapodik';
        }
      }
    } else if (kl.tglSurat && kl.tglSurat >= awalTa && kl.kelasBaku) {
      // Siswa sudah dihapus dari db_siswa tetapi keluar di TA berjalan:
      // tetap disimpan sebagai PINDAH_KELUAR (adaDiDapodik=false) agar daftar hadir
      // pada bulan kepindahannya tetap menampilkan arsiran tanggal setelah keluar.
      const jkNorm = kl.jk.startsWith('L') ? 'L' : (kl.jk.startsWith('P') ? 'P' : '');
      kelasSet.add(kl.kelasBaku);
      rosterMap[k] = {
        kunci: k,
        nisn: kl.nisn,
        nis: '',
        nama: kl.nama,
        jk: jkNorm,
        kelas: kl.kelasBaku,
        fase: getFaseByKelas_(kl.kelasBaku),
        adaDiDapodik: false,
        statusRoster: 'PINDAH_KELUAR',
        badge: 'Pindah Keluar',
        peringatanDapodik: '',
        tglMasuk: '',
        tglKeluar: kl.tglSurat,
        noSuratMasuk: '',
        noSuratKeluar: kl.noSurat,
        sekolahAsal: '',
        sekolahTujuan: kl.sekolahTerkait,
        perluCekNisn: !kl.nisn,
        perluVerifikasi: false,
        catatanOperator: ''
      };
    }
  });

  const allStudents = Object.values(rosterMap).sort((a, b) =>
    a.nama.toLowerCase().localeCompare(b.nama.toLowerCase(), 'id')
  );

  const belumDapodik = allStudents.filter(s => s.statusRoster === 'AKTIF_NON_DAPODIK');
  const perluUpdateDapodik = allStudents.filter(s => s.statusRoster === 'PINDAH_KELUAR' && s.adaDiDapodik);

  const result = {
    kelasList: Array.from(kelasSet).sort(sortKelas_),
    siswa: allStudents,
    rekonsiliasi: {
      belumDapodik: belumDapodik,
      perluUpdateDapodik: perluUpdateDapodik,
      perluHapusDapodik: perluUpdateDapodik, // Alias kompatibilitas
      diarsipkan: diarsipkanList,
      overrides: Object.values(overrideMap)
    }
  };

  cachePutJson_(CACHE_KEYS.ROSTER, result, CACHE_TTL);
  return result;
}

/**
 * Memfilter roster kelas untuk bulan tertentu (atau roster aktif jika tanpa tahun/bulan),
 * lengkap dengan metadata arsiran mutasi tengah bulan dan rekap jenis kelamin L/P.
 */
function getRosterKelasFiltered_(kelasRaw, tahun, bulan) {
  const kelas = normalizeKelas_(kelasRaw);
  const roster = getRosterRekonsiliasi_();
  const y = Number(tahun || 0);
  const m = Number(bulan || 0);

  let list = roster.siswa.filter(s => s.kelas === kelas);

  if (y && m >= 1 && m <= 12) {
    const ym = y + '-' + String(m).padStart(2, '0');
    const lastDay = new Date(y, m, 0).getDate();
    const awalBulan = ym + '-01';
    const akhirBulan = ym + '-' + String(lastDay).padStart(2, '0');

    list = list.filter(s => {
      // Siswa baru masuk setelah akhir bulan ini -> belum muncul di bulan ini
      if (s.tglMasuk && s.tglMasuk > akhirBulan) return false;
      // Siswa pindah keluar sebelum awal bulan ini -> hilang di bulan berikutnya
      if (s.statusRoster === 'PINDAH_KELUAR') {
        if (!s.tglKeluar || s.tglKeluar < awalBulan) return false;
      }
      return true;
    }).map(s => {
      // Hitung batas arsiran tanggal mutasi tengah bulan (1..lastDay)
      let arsirSebelumHari = 0; // Tanggal < arsirSebelumHari diarsir (sebelum siswa masuk)
      let arsirSetelahHari = 0; // Tanggal > arsirSetelahHari diarsir (setelah siswa keluar)

      if (s.tglMasuk && s.tglMasuk >= awalBulan && s.tglMasuk <= akhirBulan) {
        arsirSebelumHari = parseInt(s.tglMasuk.slice(8, 10), 10);
      }
      if (s.statusRoster === 'PINDAH_KELUAR' && s.tglKeluar && s.tglKeluar >= awalBulan && s.tglKeluar <= akhirBulan) {
        arsirSetelahHari = parseInt(s.tglKeluar.slice(8, 10), 10);
      }

      return Object.assign({}, s, {
        arsirSebelumHari: arsirSebelumHari,
        arsirSetelahHari: arsirSetelahHari
      });
    });
  } else {
    // Mode aktif umum (input nilai, Rapor PTS, e-Rapor): hanya AKTIF_DAPODIK & AKTIF_NON_DAPODIK
    list = list.filter(s => s.statusRoster !== 'PINDAH_KELUAR');
  }

  let jmlL = 0;
  let jmlP = 0;
  let jmlBelumJk = 0;
  let jmlBelumDapodik = 0;

  list.forEach(s => {
    if (s.jk === 'L') jmlL++;
    else if (s.jk === 'P') jmlP++;
    else jmlBelumJk++;
    if (s.statusRoster === 'AKTIF_NON_DAPODIK') jmlBelumDapodik++;
  });

  return {
    kelas: kelas,
    fase: getFaseByKelas_(kelas),
    siswa: list,
    statistik: {
      L: jmlL,
      P: jmlP,
      belumDiisi: jmlBelumJk,
      total: list.length,
      belumDapodik: jmlBelumDapodik
    }
  };
}
