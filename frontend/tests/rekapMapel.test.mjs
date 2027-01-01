import test from 'node:test';
import assert from 'node:assert/strict';
import { mapelRekap } from '../lib/rekapMapel.js';

const metadata = ['TKA', 'KKA', 'BAM', 'IPAS'].map((kode, i) => ({
  id_mapel: `id${i}`, nama_cetak_pts: kode, kode_nilai_akademik: kode, urutan_pts: 4-i
}));

test('Rekap mengikuti urutan admin tanpa TKA dan membatasi IPAS (3-6) serta KKA (5-6) secara bawaan', () => {
  for (const tingkat of [1,2,3,4,5,6]) {
    const codes = mapelRekap(metadata, `Kelas ${tingkat} A`).map(m => m.kode);
    const expected = tingkat < 3 ? ['BAM'] : (tingkat < 5 ? ['IPAS','BAM'] : ['IPAS','BAM','KKA']);
    assert.deepEqual(codes, expected);
  }
});

test('Pengaturan tingkat_berlaku kustom dari Admin menimpa bawaan per mapel', () => {
  const customMeta = [
    { id_mapel: 'bam', nama_cetak_pts: 'BAM', kode_nilai_akademik: 'BAM', urutan_pts: 1, tingkat_berlaku: [3, 4, 5, 6] },
    { id_mapel: 'ipas', nama_cetak_pts: 'IPAS', kode_nilai_akademik: 'IPAS', urutan_pts: 2, tingkat_berlaku: [3, 4, 5, 6] },
    { id_mapel: 'pkn', nama_cetak_pts: 'Pendidikan Pancasila', kode_nilai_akademik: 'PKN', urutan_pts: 3, tingkat_berlaku: [1, 2, 3, 4, 5, 6] }
  ];
  assert.deepEqual(mapelRekap(customMeta, 'Kelas 1 A').map(m => m.kode), ['PKN']);
  assert.deepEqual(mapelRekap(customMeta, 'Kelas 2 B').map(m => m.kode), ['PKN']);
  assert.deepEqual(mapelRekap(customMeta, 'Kelas 3 A').map(m => m.kode), ['BAM', 'IPAS', 'PKN']);
});

test('Perubahan kode dan mapel admin berlaku tanpa kolom bawaan', () => {
  const rows = mapelRekap([{id_mapel:'seni', nama_cetak_pts:'Seni Musik', kode_nilai_akademik:' sm ', mapel_db_gtk:'Musik'}], 'Kelas 6 A');
  assert.deepEqual(rows.map(m => [m.kode,m.mapel]), [['SM','Musik']]);
  assert.deepEqual(mapelRekap([], 'Kelas 1 A'), []);
});

import { hitungPeringkatSemester, halamanRekap } from '../lib/rekapMapel.js';

test('Peringkat kelas mengabaikan nilai kosong, mempertahankan nol dan menangani seri', () => {
  const rows = [[90,80],[100,''],[80,90],[100,100],[null,undefined],[0,0],[80,79]].map(([A,B]) => ({scores:{A,B}}));
  const hasil = hitungPeringkatSemester(rows,['A','B']);
  assert.deepEqual(hasil.map(r=>r.peringkat),[2,null,2,1,null,5,4]);
  assert.deepEqual(hasil.map(r=>r.total),[170,100,170,200,null,0,159]);
  assert.deepEqual(hasil.map(r=>r.rata),[85,100,85,100,null,0,79.5]);
});

test('Cetak 20 siswa satu lembar, kelas besar dibagi seimbang tanpa mengulang peringkat', () => {
  const rows = Array.from({length:41}, (_,i) => ({scores:{A:100-i}}));
  const hasil = hitungPeringkatSemester(rows,['A']);
  for (const [n, sizes] of [[20,[20]],[21,[11,10]],[32,[16,16]],[41,[14,14,13]]]) {
    const pages = halamanRekap(hasil.slice(0,n));
    assert.deepEqual(pages.map(p => p.siswa.length), sizes);
    assert.equal(pages.at(-1).siswa.at(-1).peringkat,n);
  }
});
