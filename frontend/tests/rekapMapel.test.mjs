import test from 'node:test';
import assert from 'node:assert/strict';
import { mapelRekap } from '../lib/rekapMapel.js';

const metadata = ['TKA', 'KKA', 'BAM', 'IPAS'].map((kode, i) => ({
  id_mapel: `id${i}`, nama_cetak_pts: kode, kode_nilai_akademik: kode, urutan_pts: 4-i
}));

test('Rekap mengikuti urutan admin tanpa TKA dan membatasi KKA untuk kelas 5 dan 6', () => {
  for (const tingkat of [1,2,3,4,5,6]) {
    const codes = mapelRekap(metadata, `Kelas ${tingkat} A`).map(m => m.kode);
    assert.deepEqual(codes, tingkat < 5 ? ['IPAS','BAM'] : ['IPAS','BAM','KKA']);
  }
});

test('Perubahan kode dan mapel admin berlaku tanpa kolom bawaan', () => {
  const rows = mapelRekap([{id_mapel:'seni', nama_cetak_pts:'Seni Musik', kode_nilai_akademik:' sm ', mapel_db_gtk:'Musik'}], 'Kelas 6 A');
  assert.deepEqual(rows.map(m => [m.kode,m.mapel]), [['SM','Musik']]);
  assert.deepEqual(mapelRekap([], 'Kelas 1 A'), []);
});
