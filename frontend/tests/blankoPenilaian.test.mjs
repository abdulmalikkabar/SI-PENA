import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBlankoTpList } from '../lib/blankoPenilaian.js';
import { buildBlankoPenilaianHtml } from '../src/print/blankoPenilaianPrint.js';

const SISWA = Array.from({ length: 22 }, (_, i) => ({
  nisn: `31488000${String(i + 1).padStart(2, '0')}`,
  nama: `Siswa Uji ${i + 1}`
}));

test('resolveBlankoTpList memakai Master TP dulu, lalu ATP, lalu 5 kolom kosong', () => {
  const fromMaster = resolveBlankoTpList(
    [{ kodeTp: 'TP 1', deskripsiTp: 'Memahami gerak lokomotor', bobotPersen: 50, masukPts: true }],
    [{ noAtp: '1.1', tp: 'Dari ATP' }]
  );
  assert.equal(fromMaster.source, 'MASTER_TP');
  assert.equal(fromMaster.items.length, 1);
  assert.equal(fromMaster.items[0].kodeTp, 'TP 1');

  const fromAtp = resolveBlankoTpList([], [
    { noAtp: '1.1', tp: 'Mempraktikkan gerak dasar jalan dan lari' },
    { noAtp: 'TP 1.2', tp: 'Mempraktikkan gerak dasar lempar tangkap' }
  ]);
  assert.equal(fromAtp.source, 'ATP');
  assert.deepEqual(fromAtp.items.map(i => i.kodeTp), ['TP 1.1', 'TP 1.2']);
  assert.equal(fromAtp.items[0].deskripsiTp, 'Mempraktikkan gerak dasar jalan dan lari');

  const fallback = resolveBlankoTpList([], [], 5);
  assert.equal(fallback.source, 'KOSONG');
  assert.equal(fallback.items.length, 5);
  assert.deepEqual(fallback.items.map(i => i.kodeTp), ['TP 1', 'TP 2', 'TP 3', 'TP 4', 'TP 5']);
});

test('Blanko Sumatif Harian memuat baris Tgl kosong, tanpa kop, dan membagi halaman >20 siswa', () => {
  const html = buildBlankoPenilaianHtml({
    jenis: 'sumatif',
    siswaList: SISWA,
    masterTp: [],
    atpItems: [
      { noAtp: '1.1', tp: 'Mempraktikkan gerak lokomotor' },
      { noAtp: '1.2', tp: 'Mempraktikkan gerak nonlokomotor' }
    ],
    kelas: 'Kelas 6 A',
    mapel: 'PJOK',
    kktpMin: 75,
    tahunPelajaran: '2026/2027',
    semester: 'I'
  });

  assert.match(html, /size:\s*A4 landscape/);
  assert.match(html, /table-layout:\s*auto/);
  assert.doesNotMatch(html, /sipena-kop-banner|kop-wrap|PEMERINTAH KABUPATEN/);
  assert.match(html, /BLANKO NILAI SUMATIF HARIAN/);
  assert.match(html, /Teknik Asesmen:/);
  assert.match(html, /Tes Tulis \(TT\)/);
  assert.match(html, /Praktik \/ Kinerja \(PK\)/);
  assert.match(html, /Tgl: \.\.\.\.\/\.\.\.\./);
  assert.match(html, /Teknik: \.\.\.\.\.\./);
  assert.doesNotMatch(html, /\(Master TP\)|\(Data ATP\)|\(Kolom Kosong\)|Sumber TP:|SI-PENA/);
  assert.match(html, /TP 1\.1/);
  assert.match(html, /Mempraktikkan gerak lokomotor/);
  assert.match(html, /Halaman 1 dari 2/);
  assert.match(html, /Halaman 2 dari 2/);
  assert.equal(html.includes('\u2014'), false);
});

test('Cetak Blanko Penilaian (bundel) memuat Cover dan 5 blanko (TP, Formatif, Sumatif, PTS, SAS) dengan kolom Nama terukur', () => {
  const html = buildBlankoPenilaianHtml({
    jenis: 'bundel',
    siswaList: SISWA.slice(0, 10),
    masterTp: [{ kodeTp: 'TP 1', deskripsiTp: 'Menjelaskan aturan permainan', masukPts: true }],
    kelas: 'Kelas 5 A',
    mapel: 'PJOK',
    tahunPelajaran: '2026/2027',
    semester: 'I'
  });

  assert.match(html, /blanko-cover-sheet/);
  assert.match(html, /BLANKO PENILAIAN/);
  assert.match(html, /Daftar Isi Blanko Penilaian/);
  assert.match(html, /col-nama/);
  assert.match(html, /BLANKO DAFTAR TUJUAN PEMBELAJARAN/);
  assert.match(html, /BLANKO ASESMEN FORMATIF/);
  assert.match(html, /BLANKO NILAI SUMATIF HARIAN/);
  assert.match(html, /BLANKO NILAI PENILAIAN TENGAH SEMESTER/);
  assert.match(html, /BLANKO NILAI SUMATIF AKHIR SEMESTER/);
  assert.equal(html.includes('\u2014'), false);
});
