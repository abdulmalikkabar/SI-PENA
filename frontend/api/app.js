import { ApiError } from '../lib/hybrid/db.js';
import { normalizeKelas, todayWib } from '../lib/hybrid/utils.js';
import {
  getAvailableTahunPelajaran,
  getConfig,
  saveConfigBatch,
  getMapelMeta,
  saveMapelMetaBatch,
  getReferensiGtk,
  getRosterRekonsiliasi,
  getRosterKelasFiltered,
  saveOverrideNonDapodik
} from '../lib/hybrid/roster.js';
import {
  handleLogin,
  handleLogout,
  requireAuth,
  canViewKelas,
  assertViewKelas,
  assertWaliOrAdmin,
  getDaftarAkunAuth,
  setPinGuru,
  setPinGuruMassal,
  toggleStatusAkunAuth,
  getKalender,
  hitungEfektifBulan,
  hitungEfektifSemester,
  saveKalenderBatch,
  deleteKalender
} from '../lib/hybrid/authKalender.js';
import {
  getAbsenBulanan,
  getAbsenBundelSemester,
  saveAbsenHarianBatch,
  saveAbsenRekapBulananBatch,
  getPeringatanAlpa,
  hitungRingkasanHadirTanggal,
  getJurnalGuru,
  saveJurnalGuru,
  deleteJurnalGuru
} from '../lib/hybrid/absenJurnal.js';
import {
  getPeriodeSetting,
  savePeriodeSetting,
  setKunciPeriodeAdmin,
  getMasterTp,
  saveMasterTpBatch,
  getEraporMap,
  saveEraporMapBatch,
  getFormatif,
  saveFormatifBatch,
  deleteFormatif,
  getNilaiHarianMapel,
  saveNilaiHarianHeader,
  deleteNilaiHarianHeader,
  saveNilaiHarianDetailBatch,
  saveUjianPeriodeBatch,
  getRekapPenilaianKelasMapel,
  getRaporPtsKelas,
  getProgresSetorNilai
} from '../lib/hybrid/penilaian.js';
import {
  getKokurikuler,
  saveKokurikulerBatch,
  getEkskulWali,
  saveEkskulWaliBatch,
  getPortofolio,
  savePortofolio,
  deletePortofolio,
  getDokumenPembelajaran,
  saveDokumenPembelajaran,
  copyDokumenFromParallelClass,
  deleteDokumenPembelajaran,
  getJadwalPiket,
  saveJadwalPiket,
  getJadwalAcuanMapel,
  getInventarisKelas,
  saveInventarisBatch
} from '../lib/hybrid/administrasi.js';
import {
  getAtpList,
  saveAtpBatch,
  deleteAtpItem,
  rebalanceAtpJpFromJadwal,
  copyAtpFromParallelClass,
  syncAtpToMasterTp
} from '../lib/hybrid/atp.js';
import { getAiKeyStatus, saveAiKey } from '../lib/hybrid/aiKeyStore.js';
import { getProtaPromesData } from '../lib/hybrid/protaPromes.js';

export default async function appHandler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const ok = (data, message = 'OK') => res.status(200).json({ ok: true, message, data });
  const fail = (status, code, error) => res.status(status).json({ ok: false, code, error });

  if (req.method !== 'POST') return fail(405, 'METHOD', 'Gunakan POST.');

  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const action = String(body.action || '').trim();
  const token = String(body.token || '').trim();
  if (!action) return fail(400, 'INVALID_INPUT', 'Parameter "action" wajib disertakan.');

  try {
    /* 1. AUTENTIKASI & BOOTSTRAP */
    if (action === 'login') {
      const data = await handleLogin(body);
      return ok(data, 'Login berhasil');
    }

    if (action === 'logout') {
      await handleLogout(token);
      return ok(null, 'Logout berhasil');
    }

    if (action === 'getBootstrap') {
      const user = await requireAuth(token);
      const cfg = await getConfig();
      const [refGtk, roster, mapelMeta, tahunPelajaranList] = await Promise.all([
        getReferensiGtk(),
        getRosterRekonsiliasi(cfg.tahun_pelajaran),
        getMapelMeta(),
        getAvailableTahunPelajaran(cfg.tahun_pelajaran)
      ]);

      const visibleKelas = (user.role === 'ADMIN' || user.role === 'KEPSEK')
        ? roster.kelasList
        : roster.kelasList.filter(kls => canViewKelas(user, kls));
      const showSchoolSummary = (user.role === 'ADMIN' || user.role === 'KEPSEK');

      const [kalender, peringatanAlpa] = await Promise.all([
        getKalender(cfg.tahun_pelajaran),
        getPeringatanAlpa(cfg.tahun_pelajaran, cfg.semester_aktif, showSchoolSummary ? null : visibleKelas)
      ]);

      return ok({
        user,
        config: cfg,
        kelasList: visibleKelas,
        allKelasList: roster.kelasList,
        tahunPelajaranList,
        mapelMeta,
        guruMapelByKelas: refGtk.guruMapelByKelas || {},
        kepsek: refGtk.kepsek,
        kalender,
        peringatanAlpa,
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

    /* 2. ROSTER REKONSILIASI & WHITELIST GTK */
    if (action === 'getRosterByKelas') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      const [filtered, refGtk] = await Promise.all([
        getRosterKelasFiltered(kelas, body.tahun, body.bulan, body.tahunPelajaran || ''),
        getReferensiGtk()
      ]);
      return ok({
        kelas,
        fase: filtered.fase,
        statistik: filtered.statistik,
        siswa: filtered.siswa,
        waliKelas: refGtk.waliKelas[kelas] || { nama: '.........................', nip: '-' },
        guruMapel: refGtk.guruMapelByKelas[kelas] || [],
        kepsek: refGtk.kepsek
      });
    }

    if (action === 'getDaftarGuru') {
      await requireAuth(token, ['ADMIN', 'KEPSEK']);
      return ok((await getReferensiGtk()).guru);
    }

    if (action === 'getRekonsiliasiMutasi') {
      await requireAuth(token, ['ADMIN', 'KEPSEK']);
      return ok((await getRosterRekonsiliasi(body.tahunPelajaran || '')).rekonsiliasi);
    }

    if (action === 'saveOverrideNonDapodik') {
      await requireAuth(token, ['ADMIN']);
      return ok(await saveOverrideNonDapodik(body.item || body), 'Override siswa non-Dapodik diperbarui');
    }

    /* 3. KONFIGURASI OPERATOR & AKUN PIN */
    if (action === 'saveConfigBatch') {
      await requireAuth(token, ['ADMIN']);
      return ok(await saveConfigBatch(body.updates || []), 'Konfigurasi berhasil disimpan');
    }

    if (action === 'saveMapelMetaBatch') {
      await requireAuth(token, ['ADMIN']);
      return ok(await saveMapelMetaBatch(body.items || []), 'Metadata mata pelajaran diperbarui');
    }

    if (action === 'getDaftarAkunAuth') {
      await requireAuth(token, ['ADMIN']);
      return ok(await getDaftarAkunAuth());
    }

    if (action === 'setPinGuru') {
      await requireAuth(token, ['ADMIN']);
      return ok(await setPinGuru(body.nip || body.idGtk, body.role, body.pin, body.aktif), 'PIN akun berhasil disimpan');
    }

    if (action === 'setPinGuruMassal') {
      await requireAuth(token, ['ADMIN']);
      const resBulk = await setPinGuruMassal(body);
      return ok(resBulk, `PIN massal berhasil dibuat untuk ${resBulk.updatedCount} akun.`);
    }

    if (action === 'toggleStatusAkunAuth') {
      await requireAuth(token, ['ADMIN']);
      return ok(await toggleStatusAkunAuth(body.nip || body.idGtk, body.aktif), 'Status akun berhasil diubah');
    }

    if (action === 'clearAllCache') {
      await requireAuth(token, ['ADMIN']);
      return ok(null, 'Data selalu langsung terbaru dari Supabase PostgreSQL');
    }

    /* 4. KALENDER PENDIDIKAN */
    if (action === 'getKalender') {
      await requireAuth(token);
      const tp = body.tahunPelajaran || (await getConfig()).tahun_pelajaran;
      return ok(await getKalender(tp, body.semester || ''));
    }

    if (action === 'hitungEfektifBulan') {
      await requireAuth(token);
      const tp = body.tahunPelajaran || (await getConfig()).tahun_pelajaran;
      const kal = await getKalender(tp);
      return ok(hitungEfektifBulan(body.tahun, body.bulan, kal, body.kelas || ''));
    }

    if (action === 'hitungEfektifSemester') {
      await requireAuth(token);
      return ok(await hitungEfektifSemester(body.tahunPelajaran, body.semester, body.kelas || '', body.jpPerPekan || 0));
    }

    if (action === 'saveKalenderBatch') {
      await requireAuth(token, ['ADMIN']);
      return ok(await saveKalenderBatch(body.items || []), 'Kalender Pendidikan berhasil disimpan');
    }

    if (action === 'deleteKalender') {
      await requireAuth(token, ['ADMIN']);
      return ok(await deleteKalender(body.tanggal, body.berlakuKelas), 'Entri kalender berhasil dihapus');
    }

    /* 5. ABSENSI & JURNAL */
    if (action === 'getAbsenBulanan') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getAbsenBulanan(kelas, body.tahun, body.bulan, body.tahunPelajaran, body.semester));
    }

    if (action === 'getAbsenBundelSemester') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getAbsenBundelSemester(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveAbsenHarianBatch') {
      const user = await requireAuth(token);
      assertWaliOrAdmin(user, body.kelas);
      return ok(await saveAbsenHarianBatch(body, user), 'Absensi harian berhasil disimpan');
    }

    if (action === 'saveAbsenRekapBulananBatch') {
      const user = await requireAuth(token);
      assertWaliOrAdmin(user, body.kelas);
      return ok(await saveAbsenRekapBulananBatch(body), 'Rekap absensi bulanan berhasil disimpan');
    }

    if (action === 'getPeringatanAlpa') {
      const user = await requireAuth(token);
      const allowedKelas = (user.role === 'ADMIN' || user.role === 'KEPSEK')
        ? (body.kelas ? [normalizeKelas(body.kelas)] : null)
        : (user.kelasList || []);
      return ok(await getPeringatanAlpa(body.tahunPelajaran, body.semester, allowedKelas));
    }

    if (action === 'tarikHadirJurnal') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await hitungRingkasanHadirTanggal(kelas, body.tanggal || todayWib()));
    }

    if (action === 'getJurnalGuru') {
      const user = await requireAuth(token);
      return ok(await getJurnalGuru(body, user));
    }

    if (action === 'saveJurnalGuru') {
      const user = await requireAuth(token);
      return ok(await saveJurnalGuru(body.item || body, user), 'Jurnal harian mengajar berhasil disimpan');
    }

    if (action === 'deleteJurnalGuru') {
      const user = await requireAuth(token);
      return ok(await deleteJurnalGuru(body.id, user), 'Jurnal harian mengajar dihapus');
    }

    /* 6. PENILAIAN, PTS, SAS, E-RAPOR, RAPOR PTS */
    if (action === 'getPeriodeSetting') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getPeriodeSetting(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'savePeriodeSetting') {
      const user = await requireAuth(token);
      return ok(await savePeriodeSetting(body, user), 'Pengaturan rumus periode disimpan');
    }

    if (action === 'setKunciPeriodeAdmin') {
      const user = await requireAuth(token, ['ADMIN']);
      return ok(await setKunciPeriodeAdmin(body, user), 'Status kunci periode berhasil diperbarui');
    }

    if (action === 'getMasterTp') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getMasterTp(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveMasterTpBatch') {
      const user = await requireAuth(token);
      return ok(await saveMasterTpBatch(body, user), 'Tujuan Pembelajaran (TP) berhasil disimpan');
    }

    if (action === 'getEraporMap') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getEraporMap(kelas, body.mapel));
    }

    if (action === 'saveEraporMapBatch') {
      const user = await requireAuth(token);
      return ok(await saveEraporMapBatch(body, user), 'Pemetaan UUID e-Rapor berhasil disimpan');
    }

    if (action === 'getFormatif') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getFormatif(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveFormatifBatch') {
      const user = await requireAuth(token);
      return ok(await saveFormatifBatch(body, user), 'Asesmen formatif berhasil disimpan');
    }

    if (action === 'deleteFormatif') {
      const user = await requireAuth(token);
      return ok(await deleteFormatif(body.id, user), 'Asesmen formatif berhasil dihapus');
    }

    if (action === 'getNilaiHarianMapel') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getNilaiHarianMapel(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveNilaiHarianHeader') {
      const user = await requireAuth(token);
      return ok(await saveNilaiHarianHeader(body.item || body, user), 'Kolom sumatif harian berhasil disimpan');
    }

    if (action === 'deleteNilaiHarianHeader') {
      const user = await requireAuth(token);
      return ok(await deleteNilaiHarianHeader(body.idPenilaian, user), 'Kolom sumatif harian berhasil dihapus');
    }

    if (action === 'saveNilaiHarianDetailBatch') {
      const user = await requireAuth(token);
      return ok(await saveNilaiHarianDetailBatch(body, user), 'Nilai sumatif harian berhasil disimpan');
    }

    if (action === 'saveUjianPeriodeBatch') {
      const user = await requireAuth(token);
      return ok(await saveUjianPeriodeBatch(body, user), 'Nilai PTS/SAS berhasil disimpan');
    }

    if (action === 'getRekapPenilaianKelasMapel') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getRekapPenilaianKelasMapel(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'getRaporPtsKelas') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getRaporPtsKelas(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'getProgresSetorNilai') {
      const user = await requireAuth(token);
      return ok(await getProgresSetorNilai(body.tahunPelajaran, body.semester, user));
    }

    /* 7. PELENGKAP RAPOR & ADMINISTRASI */
    if (action === 'getKokurikuler') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getKokurikuler(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveKokurikulerBatch') {
      const user = await requireAuth(token);
      return ok(await saveKokurikulerBatch(body, user), 'Data kokurikuler berhasil disimpan');
    }

    if (action === 'getEkskulWali') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getEkskulWali(kelas, body.tahunPelajaran, body.semester));
    }

    if (action === 'saveEkskulWaliBatch') {
      const user = await requireAuth(token);
      return ok(await saveEkskulWaliBatch(body, user), 'Data ekskul & catatan wali berhasil disimpan');
    }

    if (action === 'getPortofolio') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getPortofolio(kelas, body.mapel, body.tahunPelajaran, body.semester));
    }

    if (action === 'savePortofolio') {
      const user = await requireAuth(token);
      return ok(await savePortofolio(body.item || body, user), 'Portofolio karya berhasil disimpan');
    }

    if (action === 'deletePortofolio') {
      const user = await requireAuth(token);
      return ok(await deletePortofolio(body.id, user), 'Portofolio karya berhasil dihapus');
    }

    if (action === 'getDokumenPembelajaran') {
      const user = await requireAuth(token);
      return ok(await getDokumenPembelajaran(body, user));
    }

    if (action === 'saveDokumenPembelajaran') {
      const user = await requireAuth(token);
      return ok(await saveDokumenPembelajaran(body.item || body, user), 'Dokumen administrasi pembelajaran disimpan');
    }

    if (action === 'copyDokumenFromParallelClass') {
      const user = await requireAuth(token);
      return ok(await copyDokumenFromParallelClass(body, user), 'Perangkat ajar berhasil disalin dari kelas paralel');
    }

    if (action === 'deleteDokumenPembelajaran') {
      const user = await requireAuth(token);
      return ok(await deleteDokumenPembelajaran(body.id, user), 'Dokumen administrasi pembelajaran dihapus');
    }

    if (action === 'getJadwalPiket') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getJadwalPiket(kelas, body.tahunPelajaran));
    }

    if (action === 'saveJadwalPiket') {
      const user = await requireAuth(token);
      return ok(await saveJadwalPiket(body, user), 'Jadwal kelas berhasil disimpan');
    }

    if (action === 'getJadwalAcuanMapel') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getJadwalAcuanMapel(kelas, body.tahunPelajaran));
    }

    /* 8. MASTER ATP (ADAPTASI ATS TERHUBUNG JADWAL & MASTER TP PENILAIAN) */
    if (action === 'getAtpList') {
      const user = await requireAuth(token);
      return ok(await getAtpList(body, user));
    }

    if (action === 'saveAtpBatch') {
      const user = await requireAuth(token);
      return ok(await saveAtpBatch(body, user), 'Data ATP berhasil disimpan');
    }

    if (action === 'deleteAtpItem') {
      const user = await requireAuth(token);
      return ok(await deleteAtpItem(body.id, user), 'Data ATP berhasil dihapus');
    }

    if (action === 'rebalanceAtpJpFromJadwal') {
      const user = await requireAuth(token);
      return ok(await rebalanceAtpJpFromJadwal(body, user), 'Alokasi JP ATP berhasil disesuaikan dengan Jadwal Pelajaran');
    }

    if (action === 'copyAtpFromParallelClass') {
      const user = await requireAuth(token);
      return ok(await copyAtpFromParallelClass(body, user), 'Data ATP berhasil disalin dari kelas paralel');
    }

    if (action === 'syncAtpToMasterTp') {
      const user = await requireAuth(token);
      return ok(await syncAtpToMasterTp(body, user), 'Master ATP berhasil disinkronkan ke Master TP Penilaian');
    }

    /* 9. PENGATURAN GEMINI API KEY (SISI GURU & SISI ADMIN) */
    if (action === 'getAiKeyStatus') {
      const user = await requireAuth(token);
      return ok(await getAiKeyStatus(user));
    }

    if (action === 'saveAiKey') {
      const user = await requireAuth(token);
      return ok(await saveAiKey(body, user), 'Pengaturan Gemini API Key berhasil diperbarui');
    }

    if (action === 'getProtaPromesData') {
      const user = await requireAuth(token);
      return ok(await getProtaPromesData(body, user));
    }

    if (action === 'getInventarisKelas') {
      const user = await requireAuth(token);
      const kelas = assertViewKelas(user, body.kelas);
      return ok(await getInventarisKelas(kelas, body.tahunPelajaran));
    }

    if (action === 'saveInventarisBatch') {
      const user = await requireAuth(token);
      return ok(await saveInventarisBatch(body, user), 'Inventaris kelas berhasil disimpan');
    }

    return fail(400, 'UNKNOWN_ACTION', `Action tidak dikenal: "${action}".`);
  } catch (err) {
    if (err instanceof ApiError) {
      return fail(err.status, err.code, err.message);
    }
    const msg = String(err && err.message ? err.message : 'Terjadi kesalahan pada server.');
    const code = msg.startsWith('UNAUTHORIZED') ? 'UNAUTHORIZED'
      : msg.startsWith('FORBIDDEN') ? 'FORBIDDEN'
      : 'SERVER_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'FORBIDDEN' ? 403 : 500;
    return fail(status, code, msg);
  }
}
