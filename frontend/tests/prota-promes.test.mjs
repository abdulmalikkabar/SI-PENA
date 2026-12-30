import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPromesViewModel, buildProtaViewModel } from '../lib/protaPromesEngine.js';

test('buildProtaViewModel menghitung total JP S1/S2/Tahun dan selisih terhadap Jadwal Pelajaran', () => {
  const prota = buildProtaViewModel({
    atpSem1: [
      { noAtp: '1.2', tp: 'TP 2', materi: 'M2', alokasiJp: 16 },
      { noAtp: '1.1', tp: 'TP 1', materi: 'M1', alokasiJp: 12 }
    ],
    atpSem2: [
      { noAtp: '2.1', tp: 'TP 3', materi: 'M3', alokasiJp: 20 }
    ],
    jadwalMapelAcuan: {
      jpPerMinggu: 4,
      polaPertemuan: [2, 2],
      totalJpEfektifS1: 28,
      totalJpEfektifS2: 24
    },
    kalenderSem1: { pekanEfektifBulat: 18 },
    kalenderSem2: { pekanEfektifBulat: 16 }
  });

  assert.equal(prota.rowsSem1[0].noAtp, '1.1');
  assert.equal(prota.totalJpS1, 28);
  assert.equal(prota.totalJpS2, 20);
  assert.equal(prota.totalJpTahun, 48);
  assert.equal(prota.selisihS1, 0);
  assert.equal(prota.selisihS2, -4);
  assert.equal(prota.jpPerMinggu, 4);
});

test('buildPromesViewModel mendistribusikan JP ke minggu efektif dan melewati minggu libur/asesmen', () => {
  const promes = buildPromesViewModel({
    semester: 'I',
    atpItems: [
      { noAtp: '1.1', tp: 'TP 1', materi: 'Bab 1', alokasiJp: 6 },
      { noAtp: '1.2', tp: 'TP 2', materi: 'Bab 2', alokasiJp: 6 }
    ],
    jadwalMapelAcuan: {
      jpPerMinggu: 4,
      polaPertemuan: [2, 2],
      totalJpEfektifS1: 12
    },
    kalenderSemester: {
      rincianMingguan: [
        { mingguKe: 1, mulai: '2026-07-06', selesai: '2026-07-11', namaBulan: 'Juli', hariEfektifReguler: 0, hariAsesmen: 0, hariLibur: 6, statusMinggu: 'LIBUR', kegiatanPenting: 'Libur Awal' },
        { mingguKe: 2, mulai: '2026-07-13', selesai: '2026-07-18', namaBulan: 'Juli', hariEfektifReguler: 6, hariAsesmen: 0, hariLibur: 0, statusMinggu: 'EFEKTIF', kegiatanPenting: '' },
        { mingguKe: 3, mulai: '2026-07-20', selesai: '2026-07-25', namaBulan: 'Juli', hariEfektifReguler: 6, hariAsesmen: 0, hariLibur: 0, statusMinggu: 'EFEKTIF', kegiatanPenting: '' },
        { mingguKe: 4, mulai: '2026-07-27', selesai: '2026-08-01', namaBulan: 'Juli', hariEfektifReguler: 0, hariAsesmen: 6, hariLibur: 0, statusMinggu: 'ASESMEN', kegiatanPenting: 'PTS' },
        { mingguKe: 5, mulai: '2026-08-03', selesai: '2026-08-08', namaBulan: 'Agustus', hariEfektifReguler: 6, hariAsesmen: 0, hariLibur: 0, statusMinggu: 'EFEKTIF', kegiatanPenting: '' }
      ]
    }
  });

  assert.equal(promes.totalMingguEfektif, 3);
  assert.equal(promes.kapasitasJp, 12);
  assert.equal(promes.terjadwalJp, 12);
  assert.equal(promes.belumTerjadwalJp, 0);
  // TP 1 (6 JP) memakai Juli M2 (4 JP) + Juli M3 (2 JP), melewati Juli M1 (LIBUR)
  assert.equal(promes.rows[0].alokasiMingguan['juli|1'] || 0, 0);
  assert.equal(promes.rows[0].alokasiMingguan['juli|2'], 4);
  assert.equal(promes.rows[0].alokasiMingguan['juli|3'], 2);
  // TP 2 (6 JP) memakai sisa Juli M3 (2 JP) + Agustus M1 (4 JP), melewati Juli M4 (ASESMEN)
  assert.equal(promes.rows[1].alokasiMingguan['juli|3'], 2);
  assert.equal(promes.rows[1].alokasiMingguan['juli|4'] || 0, 0);
  assert.equal(promes.rows[1].alokasiMingguan['agustus|1'], 4);
});
