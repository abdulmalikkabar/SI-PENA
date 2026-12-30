import { assertViewKelas, hitungEfektifSemester } from './authKalender.js';
import { getConfig, getMapelMeta, getReferensiGtk } from './roster.js';
import { getJadwalAcuanMapel } from './administrasi.js';
import { getAtpList } from './atp.js';
import { getFaseByKelas, isSameMapel, normalizeTahunPelajaran } from './utils.js';
import { buildPromesViewModel, buildProtaViewModel } from '../protaPromesEngine.js';

export async function getProtaPromesData(params = {}, user) {
  const [cfg, mapelMeta, refGtk] = await Promise.all([
    getConfig(),
    getMapelMeta(),
    getReferensiGtk()
  ]);

  const tp = normalizeTahunPelajaran(params.tahunPelajaran || cfg.tahun_pelajaran || '2026/2027');
  const sem = String(params.semester || cfg.semester_aktif || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  const kelas = assertViewKelas(user, params.kelas);
  const mapel = String(params.mapel || '').trim();

  const [atpS1Res, atpS2Res, jadwalAcuan, kalS1, kalS2] = await Promise.all([
    getAtpList({ tahunPelajaran: tp, semester: 'I', kelas, mapel }, user),
    getAtpList({ tahunPelajaran: tp, semester: 'II', kelas, mapel }, user),
    getJadwalAcuanMapel(kelas, tp),
    hitungEfektifSemester(tp, 'I', kelas, 4),
    hitungEfektifSemester(tp, 'II', kelas, 4)
  ]);

  const matchedMapelAcuan = (jadwalAcuan?.mapelAcuan || []).find(m =>
    mapel && isSameMapel(m.mapel, mapel, mapelMeta)
  ) || null;

  const prota = buildProtaViewModel({
    atpSem1: atpS1Res.items || [],
    atpSem2: atpS2Res.items || [],
    jadwalMapelAcuan: matchedMapelAcuan,
    kalenderSem1: kalS1,
    kalenderSem2: kalS2
  });

  const promes = buildPromesViewModel({
    semester: sem,
    atpItems: sem === 'II' ? (atpS2Res.items || []) : (atpS1Res.items || []),
    jadwalMapelAcuan: matchedMapelAcuan,
    kalenderSemester: sem === 'II' ? kalS2 : kalS1
  });

  const waliKelas = (refGtk.waliKelas && refGtk.waliKelas[kelas]) || { nama: '.........................', nip: '-' };
  const kepsek = refGtk.kepsek || { nama: '.........................', nip: '-', jabatan: 'Kepala Sekolah' };

  return {
    tahunPelajaran: tp,
    semester: sem,
    kelas,
    fase: getFaseByKelas(kelas),
    mapel,
    prota,
    promes,
    waliKelas,
    kepsek,
    sekolah: {
      nama: cfg.nama_sekolah || 'SDN 15 BUNGA PASANG',
      alamat: cfg.alamat_sekolah || '',
      npsn: cfg.npsn || ''
    }
  };
}
