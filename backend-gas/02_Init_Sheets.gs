/**
 * 02_Init_Sheets.gs
 * Inisialisasi idempoten 21 tab pn_*, helper setup SS_ID, dan uji asap read-only.
 *
 * ATURAN NON-DESTRUKTIF:
 * - Tidak pernah mengubah struktur/data tab existing.
 * - Satu-satunya pengecualian yang diizinkan spesifikasi: mengisi baris header
 *   pada tab existing "rekap_siswa_keluar" HANYA JIKA tab tersebut sudah ada
 *   dan benar-benar kosong (getLastRow() === 0 && getLastColumn() === 0).
 */

function initPenilaianSheets() {
  return withLock_(() => {
    const ss = getSpreadsheet_();
    const created = [];
    const headerRepaired = [];

    Object.keys(PN_SCHEMAS).forEach(name => {
      let sh = ss.getSheetByName(name);
      const headers = PN_SCHEMAS[name];
      if (!sh) {
        sh = ss.insertSheet(name);
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
        sh.getRange(1, 1, 1, headers.length)
          .setFontWeight('bold')
          .setBackground('#dbe5f1');
        sh.setFrozenRows(1);
        created.push(name);
      } else if (sh.getLastRow() === 0) {
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
        sh.getRange(1, 1, 1, headers.length)
          .setFontWeight('bold')
          .setBackground('#dbe5f1');
        sh.setFrozenRows(1);
        headerRepaired.push(name);
      }
    });

    // 1. Seed default pn_config hanya jika belum memiliki baris data
    const shCfg = getWritablePnSheet_(ss, 'pn_config');
    if (shCfg.getLastRow() < 2) {
      const defaults = [
        ['nama_sekolah', 'SDN 15 BUNGA PASANG', 'Nama resmi sekolah tanpa awalan UPT'],
        ['alamat_sekolah', 'JL. BUNGA PASANG I', 'Alamat sekolah pada kop/header dokumen'],
        ['npsn', '10302160', 'NPSN resmi sekolah'],
        ['tahun_pelajaran', '2026/2027', 'Tahun pelajaran aktif'],
        ['semester_aktif', 'I', 'Semester aktif (I atau II)'],
        ['hari_sekolah', '6', 'Skema 6 hari sekolah (Senin-Sabtu, Minggu libur)'],
        ['status_masuk_diterima', 'SELESAI', 'Daftar status valid di rekap_siswa_masuk kol. L (pisah koma)'],
        ['kertas_absen_default', 'A4_LANDSCAPE', 'Ukuran kertas default cetak daftar hadir'],
        ['tampilkan_rekap_absen', 'YA', 'Tampilkan kolom S|I|A|Jml pada cetak daftar hadir'],
        ['tempat_tanggal_pts', 'Bunga Pasang, 10 Oktober 2026', 'Tempat & tanggal tanda tangan Rapor PTS'],
        ['opsi_rapor_fase_a', 'DENGAN_ANGKA', 'Opsi cetak Rapor PTS Fase A (DENGAN_ANGKA / TANPA_ANGKA)'],
        ['ambang_alpa_peringatan', '3', 'Ambang jumlah alpa untuk peringatan dini di dashboard'],
        ['drive_folder_portofolio_id', '', 'Opsional: Folder ID Google Drive untuk unggah portofolio karya']
      ];
      shCfg.getRange(2, 1, defaults.length, 3).setValues(defaults);
    }

    // 2. Seed default pn_mapel_meta (8 Muatan Pelajaran Wajib + 2 Muatan Lokal)
    const shMeta = getWritablePnSheet_(ss, 'pn_mapel_meta');
    if (shMeta.getLastRow() < 2) {
      const metaDefaults = [
        ['M01', 'Pendidikan Agama dan Budi Pekerti', 'Pendidikan Agama dan Budi Pekerti', 'AGAMA', 'WAJIB', 1, '', 'RATA_RATA', 70],
        ['M02', 'Pendidikan Pancasila', 'Pendidikan Pancasila', 'PKN', 'WAJIB', 2, '200010000', 'RATA_RATA', 70],
        ['M03', 'Bahasa Indonesia', 'Bahasa Indonesia', 'B_INDO', 'WAJIB', 3, '', 'RATA_RATA', 70],
        ['M04', 'Matematika', 'Matematika', 'MM', 'WAJIB', 4, '', 'RATA_RATA', 70],
        ['M05', 'Ilmu Pengetahuan Alam dan Sosial', 'Ilmu Pengetahuan Alam dan Sosial', 'IPAS', 'WAJIB', 5, '', 'RATA_RATA', 70],
        ['M06', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'PJOK', 'WAJIB', 6, '', 'RATA_RATA', 70],
        ['M07', 'Seni dan Budaya', 'Seni dan Budaya', 'SBDP', 'WAJIB', 7, '', 'RATA_RATA', 70],
        ['M08', 'Bahasa Inggris', 'Bahasa Inggris', 'B_INGG', 'WAJIB', 8, '', 'RATA_RATA', 70],
        ['M09', 'Budaya Alam Minangkabau', 'Budaya Alam Minangkabau', 'BAM', 'MULOK', 1, '', 'RATA_RATA', 70],
        ['M10', "Pendidikan Al-Qur'an", "Pendidikan Al-Qur'an", 'PQ', 'MULOK', 2, '', 'RATA_RATA', 70]
      ];
      shMeta.getRange(2, 1, metaDefaults.length, metaDefaults[0].length).setValues(metaDefaults);
    }

    // 3. Pengecualian tunggal tab existing: tulis header rekap_siswa_keluar HANYA jika tab benar-benar kosong
    let keluarHeaderInitialized = false;
    const shKeluar = ss.getSheetByName(EXISTING_SHEETS.KELUAR);
    if (shKeluar && shKeluar.getLastRow() === 0 && shKeluar.getLastColumn() === 0) {
      shKeluar.getRange(1, 1, 1, 16).setValues([[
        'No', 'Tgl Surat', 'No Surat', 'Nama Siswa', 'NISN', 'Sekolah Tujuan',
        'Alamat Tujuan', 'Kelas', 'Link PDF', '', '', 'Status',
        'Tempat, Tanggal Lahir', 'Jenis Kelamin', 'Nama Ibu', 'Tahun Pelajaran'
      ]]);
      shKeluar.getRange(1, 1, 1, 16).setFontWeight('bold');
      keluarHeaderInitialized = true;
    }

    clearAllCache_();
    const result = {
      created: created,
      headerRepaired: headerRepaired,
      keluarHeaderInitialized: keluarHeaderInitialized,
      totalSchema: Object.keys(PN_SCHEMAS).length
    };
    Logger.log('initPenilaianSheets selesai: ' + JSON.stringify(result));
    return result;
  });
}

/**
 * Helper opsional untuk menyimpan Script Property SS_ID via Apps Script / clasp run
 * tanpa pernah menaruh ID spreadsheet di source code.
 */
function setScriptSpreadsheetId(ssId) {
  const clean = String(ssId || '').trim();
  if (!clean || clean.length < 15) {
    throw new Error('Masukkan Spreadsheet ID yang valid.');
  }
  PropertiesService.getScriptProperties().setProperty('SS_ID', clean);
  clearAllCache_();
  const ss = getSpreadsheet_();
  Logger.log('SS_ID berhasil terhubung ke spreadsheet: ' + ss.getName());
  return { ok: true, spreadsheetName: ss.getName() };
}

/**
 * Uji asap read-only untuk memverifikasi koneksi, whitelist db_gtk, dan rekonsiliasi 3 tab siswa.
 * Dijamin tidak menampilkan NIK, nomor rekening, NOP/PPB2, atau password/PIN ke Execution Log.
 */
function testTahap1Smoke() {
  clearAllCache_();
  const cfg = getConfig_();
  const gtk = getReferensiGtk_();
  const roster = getRosterRekonsiliasi_();

  const now = new Date();
  const kal = getKalender_(cfg.tahun_pelajaran);
  const efektifBulanIni = hitungEfektifBulan_(
    now.getFullYear(),
    now.getMonth() + 1,
    kal,
    ''
  );

  const summary = {
    sekolah: cfg.nama_sekolah,
    npsn: cfg.npsn,
    tahunPelajaran: cfg.tahun_pelajaran,
    semester: cfg.semester_aktif,
    hariSekolah: Number(cfg.hari_sekolah || 6),
    jumlahGuruAktif: gtk.guru.length,
    mapelUnikGtk: gtk.mapelUnik,
    kepsekTerdeteksi: gtk.kepsek
      ? (gtk.kepsek.jabatan + ' - ' + gtk.kepsek.nama)
      : 'BELUM TERDETEKSI',
    jumlahWaliKelasTerdeteksi: Object.keys(gtk.waliKelas).length,
    kelasList: roster.kelasList,
    totalRosterTerdaftar: roster.siswa.length,
    aktifDapodik: roster.siswa.filter(s => s.statusRoster === 'AKTIF_DAPODIK').length,
    aktifNonDapodik: roster.rekonsiliasi.belumDapodik.length,
    perluUpdateDapodik: roster.rekonsiliasi.perluUpdateDapodik.length,
    hariEfektifBulanIni: efektifBulanIni.hariEfektif
  };

  Logger.log(JSON.stringify(summary, null, 2));
  return summary;
}

/**
 * Diagnostik aman untuk memeriksa struktur kolom tab "User" tanpa menampilkan password asli.
 * Jalankan dari Editor Apps Script jika login Operator gagal untuk melihat kolom yang terdeteksi.
 */
function diagnosaTabUser() {
  const ss = getSpreadsheet_();
  const shUser = findUserAdminSheet_(ss);
  const shAuth = ss.getSheetByName('pn_auth');

  const info = {
    spreadsheetName: ss.getName(),
    tabUserDitemukan: Boolean(shUser),
    namaTabUser: shUser ? shUser.getName() : null,
    jumlahBarisTabUser: shUser ? shUser.getLastRow() : 0,
    headerBaris1: shUser && shUser.getLastRow() >= 1 ? shUser.getRange(1, 1, 1, shUser.getLastColumn()).getDisplayValues()[0] : [],
    headerBaris2: shUser && shUser.getLastRow() >= 2 ? shUser.getRange(2, 1, 1, shUser.getLastColumn()).getDisplayValues()[0].map((v, i) => 'Kol_' + (i + 1) + '_len=' + String(v || '').length) : [],
    jumlahAkunPnAuth: shAuth && shAuth.getLastRow() >= 2 ? shAuth.getLastRow() - 1 : 0
  };
  Logger.log(JSON.stringify(info, null, 2));
  return info;
}

/**
 * Opsional: Jalankan sekali dari Editor Apps Script jika ingin membuat akun Operator
 * cadangan di tab pn_auth (Username: admin, PIN: 123456) tanpa mengubah tab User lama.
 */
function buatAkunAdminCadangan() {
  return withLock_(() => {
    const res = setPinGuru_('admin', 'ADMIN', '123456', 'YA');
    Logger.log('Akun ADMIN cadangan siap di pn_auth: ' + JSON.stringify(res));
    return res;
  });
}


