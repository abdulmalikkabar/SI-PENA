/**
 * 99_Router.gs
 * Entry point tunggal Google Apps Script Web App (doGet & doPost).
 * - Menerima request POST dengan header Content-Type: text/plain;charset=utf-8
 *   dan body JSON.stringify(...) agar bebas preflight CORS dari Vercel.
 * - Menerapkan validasi RBAC server-side pada seluruh endpoint.
 * - Membungkus seluruh aksi tulis dengan LockService (withLock_).
 */

function doGet(e) {
  return ok_({
    service: 'API Penilaian & Administrasi SDN 15 Bunga Pasang',
    npsn: '10302160',
    status: 'aktif',
    hariSekolah: 6,
    modules: [
      '01_Config_Utils',
      '02_Init_Sheets',
      '03_Readers_Roster_Gtk',
      '04_Auth_Kalender',
      '05_Absen_Jurnal',
      '06_Penilaian_Pts_Sas',
      '07_Pelengkap_Administrasi',
      '99_Router'
    ],
    serverTimeWib: nowWib_()
  });
}

function doPost(e) {
  try {
    const rawContents = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    let body = {};
    try {
      body = JSON.parse(rawContents);
    } catch (parseErr) {
      return fail_('Payload request bukan JSON yang valid.', 'INVALID_JSON');
    }

    const action = String(body.action || '').trim();
    const token = String(body.token || '').trim();
    if (!action) return fail_('Parameter "action" wajib disertakan.', 'INVALID_INPUT');

    /* ----------------------------------------------------------------------
     * 1. AUTENTIKASI & BOOTSTRAP
     * ---------------------------------------------------------------------- */
    if (action === 'sisfoBridge') return sisfoBridge_(body);

    if (action === 'login') {
      return handleLogin_(body);
    }

    if (action === 'logout') {
      if (token) CacheService.getScriptCache().remove('sess_' + token);
      return ok_(null, 'Logout berhasil');
    }

    if (action === 'getBootstrap') {
      const user = requireAuth_(token);
      const cfg = getConfig_();
      const refGtk = getReferensiGtk_();
      const roster = getRosterRekonsiliasi_();

      const visibleKelas = (user.role === 'ADMIN' || user.role === 'KEPSEK')
        ? roster.kelasList
        : roster.kelasList.filter(kls => canViewKelas_(user, kls));

      const showSchoolSummary = (user.role === 'ADMIN' || user.role === 'KEPSEK');

      return ok_({
        user: user,
        config: cfg,
        kelasList: visibleKelas,
        allKelasList: roster.kelasList,
        mapelMeta: getMapelMeta_(),
        kepsek: refGtk.kepsek,
        kalender: getKalender_(cfg.tahun_pelajaran),
        peringatanAlpa: getPeringatanAlpa_(
          cfg.tahun_pelajaran,
          cfg.semester_aktif,
          showSchoolSummary ? null : visibleKelas
        ),
        ...(showSchoolSummary ? {
          jumlahGuru: refGtk.guru.length,
          totalSiswaAktif: roster.siswa.filter(s => s.statusRoster !== 'PINDAH_KELUAR').length,
          ringkasanRekonsiliasi: {
            belumDapodik: roster.rekonsiliasi.belumDapodik.length,
            perluUpdateDapodik: roster.rekonsiliasi.perluUpdateDapodik.length,
            perluHapusDapodik: roster.rekonsiliasi.perluHapusDapodik.length,
            diarsipkan: roster.rekonsiliasi.diarsipkan.length
          }
        } : {})
      });
    }

    /* ----------------------------------------------------------------------
     * 2. ROSTER REKONSILIASI 3 TAB & WHITELIST GTK
     * ---------------------------------------------------------------------- */
    if (action === 'getRosterByKelas') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      const filtered = getRosterKelasFiltered_(kelas, body.tahun, body.bulan);
      const refGtk = getReferensiGtk_();

      return ok_({
        kelas: kelas,
        fase: filtered.fase,
        statistik: filtered.statistik,
        siswa: filtered.siswa,
        waliKelas: refGtk.waliKelas[kelas] || { nama: '.........................', nip: '-' },
        guruMapel: refGtk.guruMapelByKelas[kelas] || [],
        kepsek: refGtk.kepsek
      });
    }

    if (action === 'getDaftarGuru') {
      requireAuth_(token, ['ADMIN', 'KEPSEK']);
      return ok_(getReferensiGtk_().guru);
    }

    if (action === 'getRekonsiliasiMutasi') {
      requireAuth_(token, ['ADMIN', 'KEPSEK']);
      return ok_(getRosterRekonsiliasi_().rekonsiliasi);
    }

    if (action === 'saveOverrideNonDapodik') {
      requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(saveOverrideNonDapodik_(body.item || body), 'Override siswa non-Dapodik diperbarui')
      );
    }

    /* ----------------------------------------------------------------------
     * 3. KONFIGURASI OPERATOR & MANAJEMEN AKUN PIN (pn_config, pn_mapel_meta, pn_auth)
     * ---------------------------------------------------------------------- */
    if (action === 'saveConfigBatch') {
      requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(saveConfigBatch_(body.updates || []), 'Konfigurasi berhasil disimpan')
      );
    }

    if (action === 'saveMapelMetaBatch') {
      requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(saveMapelMetaBatch_(body.items || []), 'Metadata mata pelajaran diperbarui')
      );
    }

    if (action === 'getDaftarAkunAuth') {
      requireAuth_(token, ['ADMIN']);
      return ok_(getDaftarAkunAuth_());
    }

    if (action === 'setPinGuru') {
      requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(setPinGuru_(body.nip || body.idGtk, body.role, body.pin, body.aktif), 'PIN akun berhasil disimpan')
      );
    }

    if (action === 'toggleStatusAkunAuth') {
      requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(toggleStatusAkunAuth_(body.nip || body.idGtk, body.aktif), 'Status akun berhasil diubah')
      );
    }

    if (action === 'clearAllCache') {
      requireAuth_(token, ['ADMIN']);
      clearAllCache_();
      return ok_(null, 'Cache referensi berhasil dibersihkan');
    }

    /* ----------------------------------------------------------------------
     * 4. KALENDER PENDIDIKAN 6 HARI SEKOLAH (SENIN - SABTU)
     * ---------------------------------------------------------------------- */
    if (action === 'getKalender') {
      requireAuth_(token);
      const tp = body.tahunPelajaran || getConfig_().tahun_pelajaran;
      return ok_(getKalender_(tp, body.semester || ''));
    }

    if (action === 'hitungEfektifBulan') {
      requireAuth_(token);
      const tp = body.tahunPelajaran || getConfig_().tahun_pelajaran;
      const kal = getKalender_(tp);
      return ok_(hitungEfektifBulan_(body.tahun, body.bulan, kal, body.kelas || ''));
    }

    if (action === 'hitungEfektifSemester') {
      requireAuth_(token);
      return ok_(hitungEfektifSemester_(
        body.tahunPelajaran,
        body.semester,
        body.kelas || '',
        body.jpPerPekan || 0
      ));
    }

    if (action === 'saveKalenderBatch') {
      requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(saveKalenderBatch_(body.items || []), 'Kalender Pendidikan berhasil disimpan')
      );
    }

    if (action === 'deleteKalender') {
      requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(deleteKalender_(body.tanggal, body.berlakuKelas), 'Entri kalender berhasil dihapus')
      );
    }

    /* ----------------------------------------------------------------------
     * 5. ABSENSI SPARSE, REKAP BULANAN, BUNDEL SEMESTER & JURNAL MENGAJAR
     * ---------------------------------------------------------------------- */
    if (action === 'getAbsenBulanan') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getAbsenBulanan_(kelas, body.tahun, body.bulan, body.tahunPelajaran, body.semester));
    }

    if (action === 'getAbsenBundelSemester') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getAbsenBundelSemester_(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveAbsenHarianBatch') {
      const user = requireAuth_(token);
      assertWaliOrAdmin_(user, body.kelas);
      return withLock_(() =>
        ok_(saveAbsenHarianBatch_(body, user), 'Absensi harian berhasil disimpan')
      );
    }

    if (action === 'saveAbsenRekapBulananBatch') {
      const user = requireAuth_(token);
      assertWaliOrAdmin_(user, body.kelas);
      return withLock_(() =>
        ok_(saveAbsenRekapBulananBatch_(body), 'Rekap absensi bulanan berhasil disimpan')
      );
    }

    if (action === 'getPeringatanAlpa') {
      const user = requireAuth_(token);
      const allowedKelas = (user.role === 'ADMIN' || user.role === 'KEPSEK')
        ? (body.kelas ? [normalizeKelas_(body.kelas)] : null)
        : (user.kelasList || []);
      return ok_(getPeringatanAlpa_(body.tahunPelajaran, body.semester, allowedKelas));
    }

    if (action === 'tarikHadirJurnal') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(hitungRingkasanHadirTanggal_(kelas, body.tanggal || todayWib_()));
    }

    if (action === 'getJurnalGuru') {
      const user = requireAuth_(token);
      return ok_(getJurnalGuru_(body, user));
    }

    if (action === 'saveJurnalGuru') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveJurnalGuru_(body.item || body, user), 'Jurnal harian mengajar berhasil disimpan')
      );
    }

    if (action === 'deleteJurnalGuru') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(deleteJurnalGuru_(body.id, user), 'Jurnal harian mengajar dihapus')
      );
    }

    /* ----------------------------------------------------------------------
     * 6. PENILAIAN (FORMATIF, SUMATIF HARIAN, DUAL-MODE PTS, SAS, E-RAPOR, RAPOR PTS)
     * ---------------------------------------------------------------------- */
    if (action === 'getPeriodeSetting') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getPeriodeSetting_(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'savePeriodeSetting') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(savePeriodeSetting_(body, user), 'Pengaturan rumus periode disimpan')
      );
    }

    if (action === 'setKunciPeriodeAdmin') {
      const user = requireAuth_(token, ['ADMIN']);
      return withLock_(() =>
        ok_(setKunciPeriodeAdmin_(body, user), 'Status kunci periode berhasil diperbarui')
      );
    }

    if (action === 'getMasterTp') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getMasterTp_(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveMasterTpBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveMasterTpBatch_(body, user), 'Tujuan Pembelajaran (TP) berhasil disimpan')
      );
    }

    if (action === 'getEraporMap') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getEraporMap_(kelas, body.mapel));
    }

    if (action === 'saveEraporMapBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveEraporMapBatch_(body, user), 'Pemetaan UUID e-Rapor berhasil disimpan')
      );
    }

    if (action === 'getFormatif') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getFormatif_(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveFormatifBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveFormatifBatch_(body, user), 'Asesmen formatif berhasil disimpan')
      );
    }

    if (action === 'deleteFormatif') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(deleteFormatif_(body.id, user), 'Asesmen formatif berhasil dihapus')
      );
    }

    if (action === 'getNilaiHarianMapel') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getNilaiHarianMapel_(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveNilaiHarianHeader') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveNilaiHarianHeader_(body.item || body, user), 'Kolom sumatif harian berhasil disimpan')
      );
    }

    if (action === 'deleteNilaiHarianHeader') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(deleteNilaiHarianHeader_(body.idPenilaian, user), 'Kolom sumatif harian berhasil dihapus')
      );
    }

    if (action === 'saveNilaiHarianDetailBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveNilaiHarianDetailBatch_(body, user), 'Nilai sumatif harian berhasil disimpan')
      );
    }

    if (action === 'saveUjianPeriodeBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveUjianPeriodeBatch_(body, user), 'Nilai PTS/SAS berhasil disimpan')
      );
    }

    if (action === 'getRekapPenilaianKelasMapel') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getRekapPenilaianKelasMapel_(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'getRaporPtsKelas') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getRaporPtsKelas_(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'getProgresSetorNilai') {
      const user = requireAuth_(token);
      return ok_(getProgresSetorNilai_(body.tahunPelajaran, body.semester, user));
    }

    /* ----------------------------------------------------------------------
     * 7. PELENGKAP RAPOR & ADMINISTRASI KELAS / PEMBELAJARAN
     * ---------------------------------------------------------------------- */
    if (action === 'getKokurikuler') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getKokurikuler_(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveKokurikulerBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveKokurikulerBatch_(body, user), 'Data kokurikuler berhasil disimpan')
      );
    }

    if (action === 'getEkskulWali') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getEkskulWali_(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveEkskulWaliBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveEkskulWaliBatch_(body, user), 'Data ekskul & catatan wali berhasil disimpan')
      );
    }

    if (action === 'getPortofolio') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getPortofolio_(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'savePortofolio') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(savePortofolio_(body.item || body, user), 'Portofolio karya berhasil disimpan')
      );
    }

    if (action === 'deletePortofolio') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(deletePortofolio_(body.id, user), 'Portofolio karya berhasil dihapus')
      );
    }

    if (action === 'getDokumenPembelajaran') {
      const user = requireAuth_(token);
      return ok_(getDokumenPembelajaran_(body, user));
    }

    if (action === 'saveDokumenPembelajaran') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveDokumenPembelajaran_(body.item || body, user), 'Dokumen administrasi pembelajaran disimpan')
      );
    }

    if (action === 'deleteDokumenPembelajaran') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(deleteDokumenPembelajaran_(body.id, user), 'Dokumen administrasi pembelajaran dihapus')
      );
    }

    if (action === 'getJadwalPiket') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getJadwalPiket_(kelas, body.tahunPelajaran));
    }

    if (action === 'saveJadwalPiket') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveJadwalPiket_(body, user), 'Jadwal kelas berhasil disimpan')
      );
    }

    if (action === 'getInventarisKelas') {
      const user = requireAuth_(token);
      const kelas = assertViewKelas_(user, body.kelas);
      return ok_(getInventarisKelas_(kelas, body.tahunPelajaran));
    }

    if (action === 'saveInventarisBatch') {
      const user = requireAuth_(token);
      return withLock_(() =>
        ok_(saveInventarisBatch_(body, user), 'Inventaris kelas berhasil disimpan')
      );
    }

    return fail_('Action tidak dikenal: "' + action + '".', 'UNKNOWN_ACTION');
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    const code = msg.indexOf('UNAUTHORIZED') === 0 ? 'UNAUTHORIZED'
               : msg.indexOf('FORBIDDEN') === 0 ? 'FORBIDDEN'
               : msg.indexOf('PROTEKSI_TAB_EXISTING') === 0 ? 'FORBIDDEN_WRITE'
               : 'SERVER_ERROR';
    return fail_(msg, code);
  }
}
