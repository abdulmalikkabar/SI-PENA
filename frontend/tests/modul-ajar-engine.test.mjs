import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildModulAjarDraftFromAtp,
  extractFaseFromKelas,
  hitungEstimasiPertemuan,
  normalizeModulAjarPayload,
  parseRubrikRows
} from '../lib/modulAjarEngine.js';

test('extractFaseFromKelas memetakan kelas 1-6 ke Fase A/B/C', () => {
  assert.equal(extractFaseFromKelas('Kelas 1 A'), 'Fase A');
  assert.equal(extractFaseFromKelas('Kelas 2 B'), 'Fase A');
  assert.equal(extractFaseFromKelas('Kelas 3 A'), 'Fase B');
  assert.equal(extractFaseFromKelas('Kelas 4 A'), 'Fase B');
  assert.equal(extractFaseFromKelas('Kelas 5 A'), 'Fase C');
  assert.equal(extractFaseFromKelas('Kelas 6 A'), 'Fase C');
});

test('hitungEstimasiPertemuan menghitung menit 35 per JP dan mengikuti pola Jadwal', () => {
  const est = hitungEstimasiPertemuan(6, 4, '2+2');
  assert.equal(est.alokasiJp, 6);
  assert.equal(est.totalMenit, 210);
  assert.equal(est.jumlahPertemuan, 3);
  assert.match(est.label, /6 JP \(3 Pertemuan, 210 menit\)/);
});

test('buildModulAjarDraftFromAtp menghasilkan draf Pembelajaran Mendalam lengkap dari Data ATP', () => {
  const draft = buildModulAjarDraftFromAtp({
    atpItem: {
      id: 'atp-1',
      noAtp: '1.1',
      tp: 'Peserta didik mampu memahami kronologi sejarah kelahiran Pancasila.',
      kktp: '1. Menyebutkan tokoh perumus Pancasila.\n2. Mengurutkan peristiwa lahirnya Pancasila.',
      materi: 'Sejarah Kelahiran Pancasila',
      alokasiJp: 4,
      dimensiProfil: 'Keimanan, Penalaran Kritis, Kolaborasi'
    },
    kelas: 'Kelas 6 A',
    mapel: 'Pendidikan Pancasila',
    semester: 'I',
    acuanJadwal: { jpPerMinggu: 4, polaPertemuan: '2+2' }
  });

  assert.equal(draft.judul, 'Modul Ajar 1.1: Sejarah Kelahiran Pancasila');
  assert.equal(draft.payload.fase, 'Fase C');
  assert.equal(draft.payload.alokasiJp, 4);
  assert.equal(draft.payload.totalMenit, 140);
  assert.match(draft.payload.tahapMengaplikasi, /murid yang memerlukan dukungan/i);
  assert.equal(parseRubrikRows(draft.payload.rubrikPenilaian).length, 3);
});

test('normalizeModulAjarPayload menormalisasi array rubrik AI dan menghapus em-dash', () => {
  const norm = normalizeModulAjarPayload({
    alokasiWaktu: '4 JP — 2 Pertemuan',
    rubrikPenilaian: [
      'Pemahaman | Sangat tepat | Tepat | Cukup | Perlu bimbingan',
      { aspek: 'Kerja Sama', skor4: 'Aktif', skor3: 'Baik', skor2: 'Cukup', skor1: 'Pasif' }
    ]
  });

  assert.equal(norm.alokasiWaktu, '4 JP - 2 Pertemuan');
  const rows = parseRubrikRows(norm.rubrikPenilaian);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].aspek, 'Pemahaman');
  assert.equal(rows[1].aspek, 'Kerja Sama');
});
